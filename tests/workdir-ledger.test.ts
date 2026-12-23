import test from 'node:test'
import assert from 'node:assert/strict'
import {
  LEDGER_SCHEMA_VERSION,
  MemoryLedgerStore,
  UsageLedger,
  hourBucketKey,
} from '../src/host/ledger.ts'
import {
  UsageIndexer,
  type HistorySource,
  type SessionEventLike,
} from '../src/host/indexer.ts'
import { ModelMatcher } from '../src/host/matcher.ts'
import { queryUsage } from '../src/host/query.ts'
import type { HourBucket, SessionCursor } from '../src/shared/types.ts'

const HOUR_10 = Date.UTC(2025, 0, 1, 10, 0, 0)
const HOUR_11 = Date.UTC(2025, 0, 1, 11, 0, 0)

function usage(inputTokens: number) {
  return { inputTokens, outputTokens: 1 }
}

function usageEvent(seq: number, inputTokens: number, hour = HOUR_10): SessionEventLike {
  return {
    type: 'assistant/message',
    seq,
    time: hour + seq * 60_000,
    data: {
      message: { source: { provider: 'openai', model: 'gpt-4o' } },
      usage: usage(inputTokens),
      stream: [],
    },
  }
}

interface FakeRecord {
  header: { id: string; cwd?: string }
  live: boolean
  persisted: boolean
}

function record(id: string, cwd?: string, live = false, persisted = true): FakeRecord {
  return { header: { id, ...(cwd === undefined ? {} : { cwd }) }, live, persisted }
}

class FakeHistorySource {
  readonly readCalls: string[] = []
  readonly failRead = new Set<string>()
  records: FakeRecord[]
  sessions: Map<string, SessionEventLike[]>

  constructor(records: FakeRecord[], sessions: Map<string, SessionEventLike[]>) {
    this.records = records
    this.sessions = sessions
  }

  async listSessions(): Promise<unknown> {
    return this.records.map(item => ({
      header: { ...item.header },
      live: item.live,
      persisted: item.persisted,
    }))
  }

  async readSession(sessionId: string): Promise<unknown> {
    this.readCalls.push(sessionId)
    if (this.failRead.has(sessionId)) throw new Error(`read failed: ${sessionId}`)
    const item = this.records.find(candidate => candidate.header.id === sessionId)
    return {
      session: { id: sessionId, ...(item?.header.cwd === undefined ? {} : { cwd: item.header.cwd }) },
      inheritedEventCount: 0,
      events: [...(this.sessions.get(sessionId) ?? [])],
    }
  }

  asSource(): HistorySource {
    return this as unknown as HistorySource
  }
}

function oldBucket(overrides: Partial<HourBucket> = {}): HourBucket {
  return {
    hourEpochMs: HOUR_10,
    provider: 'openai',
    model: 'gpt-4o',
    inputTokens: 30,
    outputTokens: 3,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 3,
    updatedAt: 100,
    ...overrides,
  }
}

test('hourBucketKey keeps legacy uncategorized keys and adds a workdir dimension', () => {
  const legacy = hourBucketKey(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(legacy, `${HOUR_10}|openai|gpt-4o`)
  assert.equal(hourBucketKey(HOUR_10, 'openai', 'gpt-4o', ''), legacy)
  assert.equal(hourBucketKey(HOUR_10, 'openai', 'gpt-4o', '   '), legacy)
  const scoped = hourBucketKey(HOUR_10, 'openai', 'gpt-4o', '/repo')
  assert.notEqual(scoped, legacy)
  assert.equal(
    hourBucketKey(HOUR_10, 'openai', 'gpt-4o', '/repo/.agents/worktrees/feat'),
    scoped,
    'worktree paths key the main repository bucket',
  )
})

test('ledger buckets separate workdirs and fold worktree paths into main repos', async () => {
  const ledger = await UsageLedger.create(new MemoryLedgerStore(), { now: () => 1_000 })
  await ledger.recordEvent({
    sessionId: 's1',
    seq: 1,
    time: HOUR_10,
    provider: 'openai',
    model: 'gpt-4o',
    workdir: '/repo/.agents/worktrees/feat',
    usage: usage(10),
  })
  await ledger.recordEvent({
    sessionId: 's2',
    seq: 1,
    time: HOUR_10,
    provider: 'openai',
    model: 'gpt-4o',
    workdir: '/repo/',
    usage: usage(5),
  })
  await ledger.recordEvent({
    sessionId: 's3',
    seq: 1,
    time: HOUR_10,
    provider: 'openai',
    model: 'gpt-4o',
    usage: usage(7),
  })
  await ledger.recordEvent({
    sessionId: 's4',
    seq: 1,
    time: HOUR_10,
    provider: 'openai',
    model: 'gpt-4o',
    workdir: '/other',
    usage: usage(11),
  })
  assert.equal(ledger.bucketCount, 3)
  assert.deepEqual(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o', '/repo'), {
    hourEpochMs: HOUR_10,
    provider: 'openai',
    model: 'gpt-4o',
    workdir: '/repo',
    inputTokens: 15,
    outputTokens: 2,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 2,
    updatedAt: 1_000,
  })
  // Uncategorized buckets keep the legacy bucket shape (no workdir field).
  const uncategorized = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(uncategorized?.inputTokens, 7)
  assert.equal('workdir' in (uncategorized ?? {}), false)
  assert.equal(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o', '/other')?.inputTokens, 11)
  await ledger.flush()
})

test('legacy ledger backfill rebuilds existing sessions and keeps deleted history uncategorized', async () => {
  const store = new MemoryLedgerStore(1)
  // Historical aggregate: s1 (10, 1 req) + s2 (20, 1 req) + deleted s3 (70, 1 req),
  // plus a second hour that only a deleted session contributed to.
  await store.putBucket(oldBucket({
    inputTokens: 100,
    outputTokens: 10,
    requests: 3,
    updatedAt: 500,
  }))
  await store.putBucket(oldBucket({
    hourEpochMs: HOUR_11,
    inputTokens: 7,
    outputTokens: 1,
    requests: 1,
    updatedAt: 600,
  }))
  await store.putCursor({
    sessionId: 's1',
    lastSeq: 1,
    lastProvider: 'openai',
    lastModel: 'gpt-4o',
    updatedAt: 100,
  })
  await store.putCursor({
    sessionId: 's2',
    lastSeq: 1,
    lastProvider: 'openai',
    lastModel: 'gpt-4o',
    updatedAt: 100,
  })

  const ledger = await UsageLedger.create(store)
  assert.equal(ledger.needsWorkdirBackfill, true)
  assert.equal(ledger.bucketCount, 2)

  const source = new FakeHistorySource(
    [
      record('s1', '/repo/.agents/worktrees/feat'),
      record('s2', '/other'),
    ],
    new Map([
      ['s1', [usageEvent(1, 10)]],
      ['s2', [usageEvent(1, 20)]],
    ]),
  )
  const indexer = new UsageIndexer({ ledger })
  await indexer.scanHistory(source.asSource())
  await ledger.flush()

  assert.equal(ledger.needsWorkdirBackfill, false)
  assert.equal(store.getSchemaVersion(), LEDGER_SCHEMA_VERSION)
  assert.equal(indexer.status.ready, true)

  // Existing sessions are attributed to their main-repo workdir.
  assert.equal(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o', '/repo')?.inputTokens, 10)
  assert.equal(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o', '/repo')?.requests, 1)
  assert.equal(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o', '/other')?.inputTokens, 20)
  // The deleted session's share survives as the uncategorized residual.
  const residual = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(residual?.inputTokens, 70)
  assert.equal(residual?.outputTokens, 8)
  assert.equal(residual?.requests, 1)
  assert.equal(residual?.updatedAt, 500)
  // A bucket only a deleted session ever touched stays historical and uncategorized.
  assert.equal(ledger.getBucket(HOUR_11, 'openai', 'gpt-4o')?.inputTokens, 7)
  assert.equal(ledger.getBucket(HOUR_11, 'openai', 'gpt-4o', '/repo'), undefined)

  // No double counting: the rebuilt buckets sum to the legacy totals.
  const buckets = ledger.listBuckets()
  const hour10 = buckets.filter(bucket => bucket.hourEpochMs === HOUR_10)
  assert.equal(hour10.reduce((sum, bucket) => sum + bucket.inputTokens, 0), 100)
  assert.equal(hour10.reduce((sum, bucket) => sum + bucket.requests, 0), 3)
  assert.equal(buckets.length, 4)

  // A later restart sees the marker and does not run the backfill again.
  const reloaded = await UsageLedger.create(store)
  assert.equal(reloaded.needsWorkdirBackfill, false)
  const before = reloaded.listBuckets().sort((left, right) => hourBucketKey(
    left.hourEpochMs,
    left.provider,
    left.model,
    left.workdir,
  ).localeCompare(hourBucketKey(right.hourEpochMs, right.provider, right.model, right.workdir)))
  const rescan = new UsageIndexer({ ledger: reloaded })
  const secondSource = new FakeHistorySource(
    [record('s1', '/repo/.agents/worktrees/feat'), record('s2', '/other')],
    new Map([
      ['s1', [usageEvent(1, 10)]],
      ['s2', [usageEvent(1, 20)]],
    ]),
  )
  await rescan.scanHistory(secondSource.asSource())
  const after = reloaded.listBuckets().sort((left, right) => hourBucketKey(
    left.hourEpochMs,
    left.provider,
    left.model,
    left.workdir,
  ).localeCompare(hourBucketKey(right.hourEpochMs, right.provider, right.model, right.workdir)))
  assert.deepEqual(after, before)
})

test('an old ledger with no existing sessions preserves everything as uncategorized', async () => {
  const store = new MemoryLedgerStore(1)
  await store.putBucket(oldBucket({ inputTokens: 12, requests: 1 }))
  const ledger = await UsageLedger.create(store)
  const source = new FakeHistorySource([], new Map())
  await new UsageIndexer({ ledger }).scanHistory(source.asSource())
  assert.equal(store.getSchemaVersion(), LEDGER_SCHEMA_VERSION)
  const bucket = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(bucket?.inputTokens, 12)
  assert.equal(bucket?.requests, 1)
  assert.equal(ledger.bucketCount, 1)
})

test('a failed backfill scan keeps the old baseline and retries without double counting', async () => {
  const store = new MemoryLedgerStore(1)
  await store.putBucket(oldBucket({ inputTokens: 10, outputTokens: 1, requests: 1 }))
  await store.putCursor({
    sessionId: 's1',
    lastSeq: 1,
    lastProvider: 'openai',
    lastModel: 'gpt-4o',
    updatedAt: 1,
  })
  const ledger = await UsageLedger.create(store)
  const indexer = new UsageIndexer({ ledger })
  const source = new FakeHistorySource(
    [record('s1', '/repo')],
    new Map([['s1', [usageEvent(1, 10)]]]),
  )
  source.failRead.add('s1')
  await indexer.scanHistory(source.asSource())
  assert.equal(indexer.status.ready, false)
  assert.equal(ledger.needsWorkdirBackfill, true)
  assert.equal(store.getSchemaVersion(), 1)
  // The old aggregate is still intact and not attributed to a guessed workdir.
  assert.equal(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')?.inputTokens, 10)
  assert.equal(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o', '/repo'), undefined)

  source.failRead.delete('s1')
  await indexer.scanHistory(source.asSource())
  assert.equal(indexer.status.ready, true)
  assert.equal(store.getSchemaVersion(), LEDGER_SCHEMA_VERSION)
  assert.equal(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o', '/repo')?.inputTokens, 10)
  assert.equal(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o'), undefined)
  assert.equal(ledger.bucketCount, 1)
})

test('an interrupted commit batch is recovered before the retried backfill is committed', async () => {
  // Simulate a crash after the final-state batch log was written and its rows
  // partially applied, before the version marker: recovery completes the batch
  // (new row + stale-key deletion), then the retried rebuild is idempotent.
  const store = new MemoryLedgerStore(1)
  await store.putBucket(oldBucket({ inputTokens: 10, outputTokens: 1, requests: 1 }))
  await store.putPendingBatch({
    buckets: [oldBucket({ inputTokens: 10, outputTokens: 1, requests: 1, workdir: '/repo' })],
    cursors: [{
      sessionId: 's1',
      lastSeq: 1,
      lastProvider: 'openai',
      lastModel: 'gpt-4o',
      updatedAt: 1,
    }],
    deletedBucketKeys: [hourBucketKey(HOUR_10, 'openai', 'gpt-4o')],
  })
  const ledger = await UsageLedger.create(store)
  assert.equal(ledger.needsWorkdirBackfill, true)
  const source = new FakeHistorySource(
    [record('s1', '/repo')],
    new Map([['s1', [usageEvent(1, 10)]]]),
  )
  await new UsageIndexer({ ledger }).scanHistory(source.asSource())
  assert.equal(store.getSchemaVersion(), LEDGER_SCHEMA_VERSION)
  assert.equal(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o', '/repo')?.inputTokens, 10)
  const total = ledger.listBuckets().reduce((sum, bucket) => sum + bucket.inputTokens, 0)
  assert.equal(total, 10, 'recovery plus the retried rebuild never double counts')
  assert.equal(ledger.bucketCount, 1)
})

test('live events use the session header cwd and cached session workdir', async () => {
  const ledger = await UsageLedger.create(new MemoryLedgerStore())
  const indexer = new UsageIndexer({ ledger, resolveWorkdir: raw => raw === '/wt' ? '/main' : (raw ?? '') })
  // Header cwd is resolved through the injected resolver.
  indexer.onSessionEvent({ id: 's1', header: { cwd: '/wt' } }, usageEvent(1, 10))
  // A later event without a header reuses the cached session workdir.
  indexer.onSessionEvent({ id: 's1' }, usageEvent(2, 5))
  await ledger.flush()
  const bucket = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o', '/main')
  assert.equal(bucket?.requests, 2)
  assert.equal(bucket?.inputTokens, 15)
  assert.equal(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o'), undefined)
})

test('pending batch recovery deletes stale bucket keys before clearing the log', async () => {
  const store = new MemoryLedgerStore()
  const staleKey = hourBucketKey(HOUR_10, 'openai', 'gpt-4o', '/old')
  await store.putBucket(oldBucket({ inputTokens: 99, workdir: '/old' }))
  await store.putPendingBatch({
    buckets: [oldBucket({ inputTokens: 5, workdir: '/new' })],
    cursors: [],
    deletedBucketKeys: [staleKey],
  })
  const ledger = await UsageLedger.create(store)
  assert.equal(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o', '/old'), undefined)
  assert.equal(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o', '/new')?.inputTokens, 5)
  assert.equal(store.readPendingBatch(), undefined)
})

test('backfill cursors keep their scan progress and a deleted session cursor is not required', async () => {
  const store = new MemoryLedgerStore(1)
  await store.putBucket(oldBucket({ inputTokens: 10, outputTokens: 1, requests: 1 }))
  const oldCursor: SessionCursor = {
    sessionId: 's1',
    lastSeq: 5,
    lastProvider: 'openai',
    lastModel: 'gpt-4o',
    updatedAt: 1,
  }
  await store.putCursor(oldCursor)
  const ledger = await UsageLedger.create(store)
  const source = new FakeHistorySource(
    [record('s1', '/repo')],
    new Map([['s1', [usageEvent(1, 10)]]]),
  )
  await new UsageIndexer({ ledger }).scanHistory(source.asSource())
  // The full rebuild resets the cursor and accounts the historical event again
  // on the new dimension exactly once.
  assert.equal(ledger.getCursor('s1')?.lastSeq, 1)
  assert.equal(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o', '/repo')?.inputTokens, 10)
})

test('new events added during the upgrade stay out of the baseline deduction', async () => {
  // Old ledger: deleted session 60 (1 req) + live session seq1 40 (1 req).
  // The live session then appends seq2 30 before the upgrade scan runs.
  const store = new MemoryLedgerStore(1)
  await store.putBucket(oldBucket({
    inputTokens: 100,
    outputTokens: 0,
    requests: 2,
    updatedAt: 500,
  }))
  await store.putCursor({
    sessionId: 'live',
    lastSeq: 1,
    lastProvider: 'openai',
    lastModel: 'gpt-4o',
    updatedAt: 100,
  })
  const ledger = await UsageLedger.create(store)
  const source = new FakeHistorySource(
    [record('live', '/repo/.agents/worktrees/feat')],
    new Map([['live', [usageEvent(1, 40), usageEvent(2, 30)]]]),
  )
  await new UsageIndexer({ ledger }).scanHistory(source.asSource())

  const rebuilt = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o', '/repo')
  assert.equal(rebuilt?.inputTokens, 70, 'both the old seq1 and new seq2 are rebuilt')
  assert.equal(rebuilt?.requests, 2)
  const residual = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(residual?.inputTokens, 60, 'only the deleted session remains uncategorized')
  assert.equal(residual?.requests, 1)
  const all = ledger.listBuckets()
  assert.equal(all.reduce((sum, bucket) => sum + bucket.inputTokens, 0), 130)
  assert.equal(all.reduce((sum, bucket) => sum + bucket.requests, 0), 3)
})

test('a session without an old cursor adds its events without deducting the baseline', async () => {
  // The old aggregate belongs to a deleted session; the current session had
  // no cursor yet, so even its seq 0 event was never accounted before.
  const store = new MemoryLedgerStore(1)
  await store.putBucket(oldBucket({ inputTokens: 60, outputTokens: 0, requests: 1 }))
  const ledger = await UsageLedger.create(store)
  const source = new FakeHistorySource(
    [record('fresh', '/repo')],
    new Map([['fresh', [usageEvent(0, 40)]]]),
  )
  await new UsageIndexer({ ledger }).scanHistory(source.asSource())
  assert.equal(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o', '/repo')?.inputTokens, 40)
  assert.equal(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o', '/repo')?.requests, 1)
  const residual = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(residual?.inputTokens, 60)
  assert.equal(residual?.requests, 1)
  const all = ledger.listBuckets()
  assert.equal(all.reduce((sum, bucket) => sum + bucket.inputTokens, 0), 100)
  assert.equal(all.reduce((sum, bucket) => sum + bucket.requests, 0), 2)
})

test('a failed backfill keeps live events out of the old ledger until the retry commits', async () => {
  const store = new MemoryLedgerStore(1)
  // Old ledger only holds the deleted session's residual: 10 input tokens, 1 request.
  await store.putBucket(oldBucket({ inputTokens: 10, outputTokens: 0, requests: 1, updatedAt: 500 }))
  const ledger = await UsageLedger.create(store)
  const errors: unknown[] = []
  const indexer = new UsageIndexer({ ledger, onError: error => errors.push(error) })
  const source = new FakeHistorySource(
    [record('S', '/repo'), record('B', '/repo')],
    new Map([['S', [usageEvent(1, 1)]], ['B', []]]),
  )
  source.failRead.add('B')
  const firstScan = indexer.scanHistory(source.asSource())
  // S receives live seq 2 (2 tokens) while the backfill scan is running.
  indexer.onSessionEvent({ id: 'S', header: { cwd: '/repo' } }, usageEvent(2, 2))
  await firstScan

  assert.equal(errors.length, 1)
  assert.equal(indexer.status.ready, false)
  assert.equal(ledger.needsWorkdirBackfill, true)
  // The old ledger is untouched: no rebuilt /repo bucket and no cursor for S.
  assert.equal(ledger.getCursor('S'), undefined)
  assert.equal(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o', '/repo'), undefined)
  assert.equal(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')?.inputTokens, 10)

  // A live event arriving between the failed scan and the retry must also
  // stay out of the old ledger.
  indexer.onSessionEvent({ id: 'S' }, usageEvent(2, 2))
  assert.equal(ledger.getCursor('S'), undefined)
  assert.equal(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o', '/repo'), undefined)

  source.failRead.delete('B')
  source.sessions.set('S', [usageEvent(1, 1), usageEvent(2, 2)])
  await indexer.scanHistory(source.asSource())
  await ledger.flush()

  assert.equal(indexer.status.ready, true)
  assert.equal(ledger.needsWorkdirBackfill, false)
  const sBucket = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o', '/repo')
  assert.equal(sBucket?.inputTokens, 3, 'S keeps history seq 1 plus live seq 2 exactly once')
  assert.equal(sBucket?.requests, 2)
  const residual = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(residual?.inputTokens, 10, 'the deleted session residual stays whole')
  assert.equal(residual?.requests, 1)
  const totalInput = ledger.listBuckets().reduce((sum, bucket) => sum + bucket.inputTokens, 0)
  assert.equal(totalInput, 13)
})

test('backfill builds in a staging ledger and keeps old buckets readable until commit', async () => {
  const store = new MemoryLedgerStore(1)
  await store.putBucket(oldBucket({ inputTokens: 10, outputTokens: 1, requests: 1, updatedAt: 500 }))
  await store.putCursor({
    sessionId: 's1',
    lastSeq: 1,
    lastProvider: 'openai',
    lastModel: 'gpt-4o',
    updatedAt: 100,
  })
  const ledger = await UsageLedger.create(store)
  const before = ledger.listBuckets()
  const queryParams = {
    startMs: HOUR_10,
    endMs: HOUR_10 + 3_600_000 - 1,
    granularity: 'hour' as const,
    tzOffsetMinutes: 0,
  }
  await ledger.startWorkdirBackfill()
  assert.equal(ledger.isBackfilling, true)
  await ledger.recordEvent({
    sessionId: 's1',
    seq: 1,
    time: HOUR_10,
    provider: 'openai',
    model: 'gpt-4o',
    workdir: '/repo',
    usage: usage(10),
  })

  // Rebuilt rows stay staged: reads and queries still see the whole old ledger.
  assert.deepEqual(ledger.listBuckets(), before)
  assert.equal(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')?.inputTokens, 10)
  assert.equal(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o', '/repo'), undefined)
  assert.equal(ledger.getCursor('s1')?.lastSeq, 1)
  const during = queryUsage(
    ledger.listBuckets(),
    new ModelMatcher([]),
    { fetchedAt: 0, modelCount: 0 },
    queryParams,
  )
  assert.equal(during.summary.inputTokens, 10, 'query does not observe an empty or partial rebuild')

  // An aborted backfill discards the staging ledger without touching the formal one.
  await ledger.abortWorkdirBackfill()
  assert.equal(ledger.isBackfilling, false)
  assert.deepEqual(ledger.listBuckets(), before)
  assert.equal(ledger.getCursor('s1')?.lastSeq, 1)

  // A successful backfill commits and atomically swaps in the rebuilt rows.
  await ledger.startWorkdirBackfill()
  await ledger.recordEvent({
    sessionId: 's1',
    seq: 1,
    time: HOUR_10,
    provider: 'openai',
    model: 'gpt-4o',
    workdir: '/repo',
    usage: usage(10),
  })
  await ledger.commitWorkdirBackfill()
  assert.equal(ledger.isBackfilling, false)
  assert.equal(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o', '/repo')?.inputTokens, 10)
  assert.equal(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o'), undefined)
  assert.equal(ledger.getCursor('s1')?.lastSeq, 1)
})
