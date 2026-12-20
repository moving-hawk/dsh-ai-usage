import test from 'node:test'
import assert from 'node:assert/strict'
import { MemoryLedgerStore, UsageLedger } from '../src/host/ledger.ts'
import {
  UsageIndexer,
  type HistorySource,
  type SessionEventLike,
  type SessionPersistenceSource,
} from '../src/host/indexer.ts'

const HOUR_10 = Date.UTC(2025, 0, 1, 10, 0, 0)

function usageEvent(seq: number, inputTokens: number, provider = 'openai', model = 'gpt-4o'): SessionEventLike {
  return {
    type: 'assistant/message',
    seq,
    time: HOUR_10 + seq * 60_000,
    data: {
      message: { source: { provider, model } },
      usage: { inputTokens, outputTokens: 1 },
      stream: [],
    },
  }
}

function routeOnlyEvent(seq: number, provider = 'openai', model = 'gpt-4o'): SessionEventLike {
  return {
    type: 'assistant/message',
    seq,
    time: HOUR_10 + seq * 60_000,
    data: {
      message: { source: { provider, model } },
      stream: [],
    },
  }
}

interface FakeRecord {
  header: { id: string }
  live: boolean
  persisted: boolean
}

function record(id: string, live = false, persisted = true): FakeRecord {
  return { header: { id }, live, persisted }
}

class FakeHistorySource {
  readonly readCalls: string[] = []
  readonly failRead = new Set<string>()
  failList = false
  listGate: Promise<void> | undefined
  records: FakeRecord[]
  sessions: Map<string, SessionEventLike[]>

  constructor(records: FakeRecord[], sessions: Map<string, SessionEventLike[]>) {
    this.records = records
    this.sessions = sessions
  }

  async listSessions(_signal?: AbortSignal): Promise<unknown> {
    if (this.listGate !== undefined) await this.listGate
    if (this.failList) throw new Error('list failed')
    return this.records.map(item => ({
      header: { ...item.header },
      live: item.live,
      persisted: item.persisted,
    }))
  }

  async readSession(sessionId: string): Promise<unknown> {
    this.readCalls.push(sessionId)
    if (this.failRead.has(sessionId)) throw new Error(`read failed: ${sessionId}`)
    const events = this.sessions.get(sessionId) ?? []
    return {
      session: { id: sessionId },
      inheritedEventCount: 0,
      events: events.map(event => ({ ...event })),
    }
  }

  asSource(): HistorySource {
    return this as unknown as HistorySource
  }
}

interface FakeSnapshot {
  id: string
  eventCount?: number
  sizeBytes?: number
}

class FakePersistence {
  listCalls = 0
  readonly statCalls: string[] = []
  fail = false
  statFail = false
  snapshots: FakeSnapshot[]
  private readonly statHolds: Array<{ gate: Promise<void>; markStarted: () => void }> = []

  constructor(snapshots: FakeSnapshot[] = []) {
    this.snapshots = snapshots
  }

  async list(_options?: { signal?: AbortSignal }): Promise<unknown> {
    this.listCalls += 1
    if (this.fail) throw new Error('persistence list failed')
    return this.snapshots.map(snapshot => ({
      header: { id: snapshot.id },
      revision: 1,
      ...(snapshot.eventCount === undefined ? {} : { eventCount: snapshot.eventCount }),
      ...(snapshot.sizeBytes === undefined ? {} : { sizeBytes: snapshot.sizeBytes }),
    }))
  }

  /**
   * Hold the next `stat` call until the returned release callback runs.
   * Snapshot metadata is captured when `stat` is invoked.
   */
  holdStat(): { started: Promise<void>; release: () => void } {
    let markStarted: (() => void) | undefined
    const started = new Promise<void>((resolve) => {
      markStarted = resolve
    })
    let release: (() => void) | undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    this.statHolds.push({ gate, markStarted: () => markStarted?.() })
    return {
      started,
      release: () => release?.(),
    }
  }

  async stat(id: string, _options?: { signal?: AbortSignal }): Promise<unknown> {
    this.statCalls.push(id)
    const snapshot = this.snapshots.find(item => item.id === id)
    const result = snapshot === undefined
      ? undefined
      : {
          header: { id: snapshot.id },
          revision: 1,
          ...(snapshot.eventCount === undefined ? {} : { eventCount: snapshot.eventCount }),
          ...(snapshot.sizeBytes === undefined ? {} : { sizeBytes: snapshot.sizeBytes }),
        }
    const held = this.statHolds.shift()
    if (held !== undefined) {
      held.markStarted()
      await held.gate
    }
    if (this.statFail) throw new Error('persistence stat failed')
    return result
  }

  asSource(): SessionPersistenceSource {
    return this as unknown as SessionPersistenceSource
  }
}

async function waitForCondition(predicate: () => boolean, timeoutMs = 1_000): Promise<void> {
  const startedAt = Date.now()
  while (!predicate()) {
    if (Date.now() - startedAt > timeoutMs) throw new Error('condition was not met in time')
    await new Promise<void>(resolve => setTimeout(resolve, 5))
  }
}

function sessionsOf(entries: Record<string, SessionEventLike[]>): Map<string, SessionEventLike[]> {
  return new Map(Object.entries(entries))
}

test('restart skips unchanged non-live persisted session when eventCount matches', async () => {
  const store = new MemoryLedgerStore()
  const first = await UsageLedger.create(store)
  const source1 = new FakeHistorySource([record('s1')], sessionsOf({ s1: [usageEvent(1, 10)] }))
  const persistence1 = new FakePersistence([{ id: 's1', eventCount: 1 }])
  await new UsageIndexer({ ledger: first }).scanHistory(source1.asSource(), persistence1.asSource())
  await first.flush()
  assert.deepEqual(source1.readCalls, ['s1'])
  assert.equal(first.getCursor('s1')?.scannedEventCount, 1)
  assert.equal(first.getBucket(HOUR_10, 'openai', 'gpt-4o')?.inputTokens, 10)

  const second = await UsageLedger.create(store)
  const source2 = new FakeHistorySource([record('s1')], sessionsOf({ s1: [usageEvent(1, 10)] }))
  const persistence2 = new FakePersistence([{ id: 's1', eventCount: 1 }])
  const indexer2 = new UsageIndexer({ ledger: second })
  await indexer2.scanHistory(source2.asSource(), persistence2.asSource())
  await second.flush()

  assert.deepEqual(source2.readCalls, [])
  assert.equal(persistence2.listCalls, 1)
  assert.equal(indexer2.status.ready, true)
  assert.equal(second.getBucket(HOUR_10, 'openai', 'gpt-4o')?.requests, 1)
  assert.equal(second.getBucket(HOUR_10, 'openai', 'gpt-4o')?.inputTokens, 10)
  assert.equal(second.getCursor('s1')?.scannedEventCount, 1)
  await second.dispose()
  await first.dispose()
})

test('restart skips unchanged non-live persisted session when sizeBytes matches', async () => {
  const store = new MemoryLedgerStore()
  const first = await UsageLedger.create(store)
  const source1 = new FakeHistorySource([record('s1')], sessionsOf({ s1: [usageEvent(1, 10)] }))
  const persistence1 = new FakePersistence([{ id: 's1', sizeBytes: 512 }])
  await new UsageIndexer({ ledger: first }).scanHistory(source1.asSource(), persistence1.asSource())
  await first.flush()
  assert.equal(first.getCursor('s1')?.scannedSizeBytes, 512)

  const second = await UsageLedger.create(store)
  const source2 = new FakeHistorySource([record('s1')], sessionsOf({ s1: [usageEvent(1, 10)] }))
  const persistence2 = new FakePersistence([{ id: 's1', sizeBytes: 512 }])
  await new UsageIndexer({ ledger: second }).scanHistory(source2.asSource(), persistence2.asSource())
  await second.flush()

  assert.deepEqual(source2.readCalls, [])
  assert.equal(second.getBucket(HOUR_10, 'openai', 'gpt-4o')?.requests, 1)
  await second.dispose()
  await first.dispose()
})

test('eventCount growth rescans and accounts only the new events incrementally', async () => {
  const store = new MemoryLedgerStore()
  const first = await UsageLedger.create(store)
  const source1 = new FakeHistorySource([record('s1')], sessionsOf({ s1: [usageEvent(1, 10)] }))
  const persistence1 = new FakePersistence([{ id: 's1', eventCount: 1 }])
  await new UsageIndexer({ ledger: first }).scanHistory(source1.asSource(), persistence1.asSource())
  await first.flush()

  const second = await UsageLedger.create(store)
  const source2 = new FakeHistorySource(
    [record('s1')],
    sessionsOf({ s1: [usageEvent(1, 10), usageEvent(2, 20)] }),
  )
  const persistence2 = new FakePersistence([{ id: 's1', eventCount: 2 }])
  await new UsageIndexer({ ledger: second }).scanHistory(source2.asSource(), persistence2.asSource())
  await second.flush()

  assert.deepEqual(source2.readCalls, ['s1'])
  const bucket = second.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(bucket?.requests, 2)
  assert.equal(bucket?.inputTokens, 30)
  assert.equal(second.getCursor('s1')?.lastSeq, 2)
  assert.equal(second.getCursor('s1')?.scannedEventCount, 2)
  await second.dispose()
  await first.dispose()
})

test('sizeBytes growth rescans and accounts only the new events incrementally', async () => {
  const store = new MemoryLedgerStore()
  const first = await UsageLedger.create(store)
  const source1 = new FakeHistorySource([record('s1')], sessionsOf({ s1: [usageEvent(1, 10)] }))
  const persistence1 = new FakePersistence([{ id: 's1', sizeBytes: 512 }])
  await new UsageIndexer({ ledger: first }).scanHistory(source1.asSource(), persistence1.asSource())
  await first.flush()

  const second = await UsageLedger.create(store)
  const source2 = new FakeHistorySource(
    [record('s1')],
    sessionsOf({ s1: [usageEvent(1, 10), usageEvent(2, 20)] }),
  )
  const persistence2 = new FakePersistence([{ id: 's1', sizeBytes: 1024 }])
  await new UsageIndexer({ ledger: second }).scanHistory(source2.asSource(), persistence2.asSource())
  await second.flush()

  assert.deepEqual(source2.readCalls, ['s1'])
  const bucket = second.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(bucket?.requests, 2)
  assert.equal(bucket?.inputTokens, 30)
  assert.equal(second.getCursor('s1')?.lastSeq, 2)
  assert.equal(second.getCursor('s1')?.scannedSizeBytes, 1024)
  await second.dispose()
  await first.dispose()
})

test('live session is scanned conservatively even when metadata matches', async () => {
  const store = new MemoryLedgerStore()
  const first = await UsageLedger.create(store)
  const source1 = new FakeHistorySource([record('s1')], sessionsOf({ s1: [usageEvent(1, 10)] }))
  const persistence1 = new FakePersistence([{ id: 's1', eventCount: 1 }])
  await new UsageIndexer({ ledger: first }).scanHistory(source1.asSource(), persistence1.asSource())
  await first.flush()

  const second = await UsageLedger.create(store)
  const source2 = new FakeHistorySource(
    [record('s1', true, true)],
    sessionsOf({ s1: [usageEvent(1, 10), usageEvent(2, 5)] }),
  )
  const persistence2 = new FakePersistence([{ id: 's1', eventCount: 1 }])
  await new UsageIndexer({ ledger: second }).scanHistory(source2.asSource(), persistence2.asSource())
  await second.flush()

  assert.deepEqual(source2.readCalls, ['s1'])
  const bucket = second.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(bucket?.requests, 2)
  assert.equal(bucket?.inputTokens, 15)
  await second.dispose()
  await first.dispose()
})

test('session without usage events records its watermark on first scan and is skipped on restart', async () => {
  const store = new MemoryLedgerStore()
  const first = await UsageLedger.create(store)
  const source1 = new FakeHistorySource([record('s1')], sessionsOf({ s1: [routeOnlyEvent(0)] }))
  const persistence1 = new FakePersistence([{ id: 's1', eventCount: 1 }])
  await new UsageIndexer({ ledger: first }).scanHistory(source1.asSource(), persistence1.asSource())
  await first.flush()

  assert.deepEqual(source1.readCalls, ['s1'])
  assert.equal(first.bucketCount, 0)
  assert.equal(first.getCursor('s1')?.lastSeq, -1)
  assert.equal(first.getCursor('s1')?.scannedEventCount, 1)

  const second = await UsageLedger.create(store)
  const source2 = new FakeHistorySource([record('s1')], sessionsOf({ s1: [routeOnlyEvent(0)] }))
  const persistence2 = new FakePersistence([{ id: 's1', eventCount: 1 }])
  await new UsageIndexer({ ledger: second }).scanHistory(source2.asSource(), persistence2.asSource())
  await second.flush()

  assert.deepEqual(source2.readCalls, [])
  assert.equal(second.getCursor('s1')?.lastSeq, -1)
  assert.equal(second.getCursor('s1')?.scannedEventCount, 1)
  await second.dispose()
  await first.dispose()
})

test('readSession failure does not advance the watermark and retries on next restart', async () => {
  const store = new MemoryLedgerStore()
  const errors: unknown[] = []
  const first = await UsageLedger.create(store)
  const source1 = new FakeHistorySource([record('s1')], sessionsOf({ s1: [usageEvent(1, 10)] }))
  source1.failRead.add('s1')
  const persistence1 = new FakePersistence([{ id: 's1', eventCount: 1 }])
  await new UsageIndexer({ ledger: first, onError: error => errors.push(error) })
    .scanHistory(source1.asSource(), persistence1.asSource())
  await first.flush()

  assert.deepEqual(source1.readCalls, ['s1'])
  assert.equal(errors.length, 1)
  assert.equal(first.getCursor('s1'), undefined)
  assert.equal(first.bucketCount, 0)

  const second = await UsageLedger.create(store)
  const source2 = new FakeHistorySource([record('s1')], sessionsOf({ s1: [usageEvent(1, 10)] }))
  const persistence2 = new FakePersistence([{ id: 's1', eventCount: 1 }])
  await new UsageIndexer({ ledger: second }).scanHistory(source2.asSource(), persistence2.asSource())
  await second.flush()

  assert.deepEqual(source2.readCalls, ['s1'])
  assert.equal(second.bucketCount, 1)
  assert.equal(second.getBucket(HOUR_10, 'openai', 'gpt-4o')?.inputTokens, 10)
  assert.equal(second.getCursor('s1')?.scannedEventCount, 1)
  await second.dispose()
  await first.dispose()
})

test('missing sessionPersistence degrades to a full scan without skipping', async () => {
  const store = new MemoryLedgerStore()
  const first = await UsageLedger.create(store)
  const source1 = new FakeHistorySource([record('s1')], sessionsOf({ s1: [usageEvent(1, 10)] }))
  await new UsageIndexer({ ledger: first }).scanHistory(source1.asSource())
  await first.flush()
  assert.deepEqual(source1.readCalls, ['s1'])
  assert.equal(first.getCursor('s1')?.scannedEventCount, undefined)

  const second = await UsageLedger.create(store)
  const source2 = new FakeHistorySource([record('s1')], sessionsOf({ s1: [usageEvent(1, 10)] }))
  await new UsageIndexer({ ledger: second }).scanHistory(source2.asSource(), undefined)
  await second.flush()
  assert.deepEqual(source2.readCalls, ['s1'])
  assert.equal(second.getBucket(HOUR_10, 'openai', 'gpt-4o')?.requests, 1)
  await second.dispose()
  await first.dispose()
})

test('persistence.list failure degrades to a full scan and preserves the ledger', async () => {
  const store = new MemoryLedgerStore()
  const first = await UsageLedger.create(store)
  const source1 = new FakeHistorySource([record('s1')], sessionsOf({ s1: [usageEvent(1, 10)] }))
  const persistence1 = new FakePersistence([{ id: 's1', eventCount: 1 }])
  await new UsageIndexer({ ledger: first }).scanHistory(source1.asSource(), persistence1.asSource())
  await first.flush()

  const second = await UsageLedger.create(store)
  const errors: unknown[] = []
  const source2 = new FakeHistorySource([record('s1')], sessionsOf({ s1: [usageEvent(1, 10)] }))
  const persistence2 = new FakePersistence([{ id: 's1', eventCount: 1 }])
  persistence2.fail = true
  await new UsageIndexer({ ledger: second, onError: error => errors.push(error) })
    .scanHistory(source2.asSource(), persistence2.asSource())
  await second.flush()

  assert.equal(persistence2.listCalls, 1)
  assert.equal(errors.length, 1)
  assert.deepEqual(source2.readCalls, ['s1'])
  assert.equal(second.getBucket(HOUR_10, 'openai', 'gpt-4o')?.requests, 1)
  assert.equal(second.getBucket(HOUR_10, 'openai', 'gpt-4o')?.inputTokens, 10)
  await second.dispose()
  await first.dispose()
})

test('deleted history session never decrements accounted buckets', async () => {
  const store = new MemoryLedgerStore()
  const first = await UsageLedger.create(store)
  const source1 = new FakeHistorySource(
    [record('s1'), record('s2')],
    sessionsOf({ s1: [usageEvent(1, 10)], s2: [usageEvent(1, 5)] }),
  )
  const persistence1 = new FakePersistence([
    { id: 's1', eventCount: 1 },
    { id: 's2', eventCount: 1 },
  ])
  await new UsageIndexer({ ledger: first }).scanHistory(source1.asSource(), persistence1.asSource())
  await first.flush()
  const before = first.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(before?.requests, 2)
  assert.equal(before?.inputTokens, 15)

  const second = await UsageLedger.create(store)
  const source2 = new FakeHistorySource([record('s2')], sessionsOf({ s2: [usageEvent(1, 5)] }))
  const persistence2 = new FakePersistence([{ id: 's2', eventCount: 1 }])
  await new UsageIndexer({ ledger: second }).scanHistory(source2.asSource(), persistence2.asSource())
  await second.flush()

  // s2 is unchanged and skipped; s1 is simply absent and its bucket stays put.
  assert.deepEqual(source2.readCalls, [])
  assert.deepEqual(second.getBucket(HOUR_10, 'openai', 'gpt-4o'), before)
  assert.equal(second.bucketCount, 1)
  assert.equal(second.getCursor('s1')?.scannedEventCount, 1)
  await second.dispose()
  await first.dispose()
})

test('markSessionScanned persists watermarks without usage events and preserves route/lastSeq', async () => {
  const store = new MemoryLedgerStore()
  const ledger = await UsageLedger.create(store, { now: () => 100 })
  await ledger.observeRoute('s1', 'openai', 'gpt-4o')
  await ledger.flush()
  await ledger.markSessionScanned('s1', { eventCount: 4, sizeBytes: 256 })
  await ledger.flush()

  const cursor = ledger.getCursor('s1')
  assert.equal(cursor?.lastSeq, -1)
  assert.equal(cursor?.lastProvider, 'openai')
  assert.equal(cursor?.lastModel, 'gpt-4o')
  assert.equal(cursor?.scannedEventCount, 4)
  assert.equal(cursor?.scannedSizeBytes, 256)

  const reloaded = await UsageLedger.create(store)
  assert.deepEqual(reloaded.getCursor('s1'), cursor)
  await ledger.flush()
  await ledger.dispose()
  await reloaded.dispose()
})

test('recordEvent and observeRoute preserve previously persisted scan watermarks', async () => {
  const store = new MemoryLedgerStore()
  const ledger = await UsageLedger.create(store)
  await ledger.markSessionScanned('s1', { eventCount: 2, sizeBytes: 64 })
  await Promise.all([
    ledger.recordEvent({
      sessionId: 's1',
      seq: 1,
      time: HOUR_10,
      provider: 'openai',
      model: 'gpt-4o',
      usage: { inputTokens: 3 },
    }),
    ledger.observeRoute('s1', 'anthropic', 'claude-sonnet-4', 2),
  ])
  await ledger.flush()
  const cursor = ledger.getCursor('s1')
  assert.equal(cursor?.lastSeq, 1)
  assert.equal(cursor?.scannedEventCount, 2)
  assert.equal(cursor?.scannedSizeBytes, 64)
  await ledger.dispose()
})

test('observeRoute ignores stale route observations but accepts newer ones', async () => {
  const ledger = await UsageLedger.create(new MemoryLedgerStore())
  await ledger.recordEvent({
    sessionId: 's1',
    seq: 5,
    time: HOUR_10,
    provider: 'openai',
    model: 'gpt-4o',
    usage: { inputTokens: 1 },
  })
  await ledger.observeRoute('s1', 'anthropic', 'claude-sonnet-4', 4)
  assert.equal(ledger.getCursor('s1')?.lastProvider, 'openai')
  assert.equal(ledger.getCursor('s1')?.lastModel, 'gpt-4o')
  assert.equal(ledger.getCursor('s1')?.lastSeq, 5)

  await ledger.observeRoute('s1', 'anthropic', 'claude-sonnet-4', 6)
  assert.equal(ledger.getCursor('s1')?.lastProvider, 'anthropic')
  assert.equal(ledger.getCursor('s1')?.lastModel, 'claude-sonnet-4')
  assert.equal(ledger.getCursor('s1')?.lastSeq, 5)
  await ledger.flush()
  await ledger.dispose()
})


test('readSession failure during a live event keeps lastSeq behind history and retry catches up', async () => {
  const store = new MemoryLedgerStore()
  const ledger = await UsageLedger.create(store)
  const errors: unknown[] = []
  const indexer = new UsageIndexer({ ledger, onError: error => errors.push(error) })
  const source1 = new FakeHistorySource([record('s1')], sessionsOf({ s1: [usageEvent(0, 1)] }))
  source1.failRead.add('s1')
  const persistence1 = new FakePersistence([{ id: 's1', eventCount: 1 }])

  const firstScan = indexer.scanHistory(source1.asSource(), persistence1.asSource())
  // Live seq=1 arrives while the history read is failing.
  indexer.onSessionEvent({ id: 's1' }, usageEvent(1, 2))
  await firstScan
  await ledger.flush()

  assert.equal(errors.length, 1)
  assert.equal(indexer.status.ready, false)
  assert.equal(ledger.getCursor('s1'), undefined)
  assert.equal(ledger.bucketCount, 0)

  const source2 = new FakeHistorySource(
    [record('s1')],
    sessionsOf({ s1: [usageEvent(0, 1), usageEvent(1, 2)] }),
  )
  const persistence2 = new FakePersistence([{ id: 's1', eventCount: 2 }])
  await indexer.scanHistory(source2.asSource(), persistence2.asSource())
  await ledger.flush()

  const bucket = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(bucket?.inputTokens, 3)
  assert.equal(bucket?.requests, 2)
  assert.equal(ledger.getCursor('s1')?.lastSeq, 1)
  assert.equal(ledger.getCursor('s1')?.scannedEventCount, 2)
  assert.equal(indexer.status.ready, true)
  await ledger.dispose()
})

test('live events arriving after a failed read stay buffered until the session is rescanned', async () => {
  const store = new MemoryLedgerStore()
  const ledger = await UsageLedger.create(store)
  const errors: unknown[] = []
  const indexer = new UsageIndexer({ ledger, onError: error => errors.push(error) })
  const source1 = new FakeHistorySource([record('s1')], sessionsOf({ s1: [usageEvent(0, 1)] }))
  source1.failRead.add('s1')
  const persistence1 = new FakePersistence([{ id: 's1', eventCount: 1 }])

  await indexer.scanHistory(source1.asSource(), persistence1.asSource())
  // Events after the failed scan (and after scanning ended) must not advance lastSeq.
  indexer.onSessionEvent({ id: 's1' }, usageEvent(1, 2))
  indexer.onSessionEvent({ id: 's1' }, usageEvent(2, 5))
  await ledger.flush()
  assert.equal(errors.length, 1)
  assert.equal(ledger.getCursor('s1'), undefined)
  assert.equal(ledger.bucketCount, 0)
  assert.equal(indexer.status.ready, false)

  const source2 = new FakeHistorySource(
    [record('s1')],
    sessionsOf({ s1: [usageEvent(0, 1), usageEvent(1, 2), usageEvent(2, 5)] }),
  )
  const persistence2 = new FakePersistence([{ id: 's1', eventCount: 3 }])
  await indexer.scanHistory(source2.asSource(), persistence2.asSource())
  await ledger.flush()

  const bucket = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(bucket?.inputTokens, 8)
  assert.equal(bucket?.requests, 3)
  assert.equal(ledger.getCursor('s1')?.lastSeq, 2)
  assert.equal(ledger.getCursor('s1')?.scannedEventCount, 3)
  assert.equal(indexer.status.ready, true)
  await ledger.dispose()
})

test('failed read scan flushed before restart still replays every historical event', async () => {
  const store = new MemoryLedgerStore()
  const ledger = await UsageLedger.create(store)
  const errors: unknown[] = []
  const indexer = new UsageIndexer({ ledger, onError: error => errors.push(error) })
  const source1 = new FakeHistorySource([record('s1')], sessionsOf({ s1: [usageEvent(0, 1)] }))
  source1.failRead.add('s1')
  const persistence1 = new FakePersistence([{ id: 's1', eventCount: 1 }])

  const firstScan = indexer.scanHistory(source1.asSource(), persistence1.asSource())
  indexer.onSessionEvent({ id: 's1' }, usageEvent(1, 2))
  await firstScan
  await ledger.flush()
  assert.equal(errors.length, 1)
  await ledger.dispose()

  const restarted = await UsageLedger.create(store)
  const source2 = new FakeHistorySource(
    [record('s1')],
    sessionsOf({ s1: [usageEvent(0, 1), usageEvent(1, 2)] }),
  )
  const persistence2 = new FakePersistence([{ id: 's1', eventCount: 2 }])
  const indexer2 = new UsageIndexer({ ledger: restarted })
  await indexer2.scanHistory(source2.asSource(), persistence2.asSource())
  await restarted.flush()

  const bucket = restarted.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(bucket?.inputTokens, 3)
  assert.equal(bucket?.requests, 2)
  assert.equal(restarted.getCursor('s1')?.lastSeq, 1)
  assert.equal(restarted.getCursor('s1')?.scannedEventCount, 2)
  assert.equal(indexer2.status.ready, true)
  await restarted.dispose()
})

test('listSessions failure keeps ready false and buffers live events until a successful retry', async () => {
  const store = new MemoryLedgerStore()
  const ledger = await UsageLedger.create(store)
  const errors: unknown[] = []
  const indexer = new UsageIndexer({ ledger, onError: error => errors.push(error) })
  const source1 = new FakeHistorySource([record('s1')], sessionsOf({ s1: [usageEvent(0, 1)] }))
  source1.failList = true
  const persistence1 = new FakePersistence([{ id: 's1', eventCount: 1 }])

  const firstScan = indexer.scanHistory(source1.asSource(), persistence1.asSource())
  indexer.onSessionEvent({ id: 's1' }, usageEvent(1, 2))
  await firstScan
  await ledger.flush()

  assert.equal(errors.length, 1)
  assert.equal(indexer.status.ready, false)
  assert.equal(ledger.getCursor('s1'), undefined)
  assert.equal(ledger.bucketCount, 0)

  // Events arriving after the failed scan also stay buffered.
  indexer.onSessionEvent({ id: 's1' }, usageEvent(2, 4))
  await ledger.flush()
  assert.equal(ledger.getCursor('s1'), undefined)
  assert.equal(ledger.bucketCount, 0)

  const source2 = new FakeHistorySource(
    [record('s1')],
    sessionsOf({ s1: [usageEvent(0, 1), usageEvent(1, 2), usageEvent(2, 4)] }),
  )
  const persistence2 = new FakePersistence([{ id: 's1', eventCount: 3 }])
  await indexer.scanHistory(source2.asSource(), persistence2.asSource())
  await ledger.flush()

  const bucket = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(bucket?.inputTokens, 7)
  assert.equal(bucket?.requests, 3)
  assert.equal(ledger.getCursor('s1')?.lastSeq, 2)
  assert.equal(ledger.getCursor('s1')?.scannedEventCount, 3)
  assert.equal(indexer.status.ready, true)
  await ledger.dispose()
})

test('failed session live events stay buffered while other sessions drain normally', async () => {
  const store = new MemoryLedgerStore()
  const ledger = await UsageLedger.create(store)
  const errors: unknown[] = []
  const indexer = new UsageIndexer({ ledger, onError: error => errors.push(error) })
  const source1 = new FakeHistorySource(
    [record('bad'), record('good')],
    sessionsOf({ bad: [usageEvent(0, 1)], good: [usageEvent(0, 1)] }),
  )
  source1.failRead.add('bad')
  const persistence1 = new FakePersistence([
    { id: 'bad', eventCount: 1 },
    { id: 'good', eventCount: 1 },
  ])

  const firstScan = indexer.scanHistory(source1.asSource(), persistence1.asSource())
  indexer.onSessionEvent({ id: 'bad' }, usageEvent(1, 2))
  indexer.onSessionEvent({ id: 'good' }, usageEvent(1, 3))
  await firstScan
  await ledger.flush()

  assert.equal(errors.length, 1)
  assert.equal(indexer.status.ready, false)
  assert.equal(ledger.getCursor('bad'), undefined)
  assert.equal(ledger.getCursor('good')?.lastSeq, 1)
  const goodBucket = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(goodBucket?.requests, 2)
  assert.equal(goodBucket?.inputTokens, 4)

  const source2 = new FakeHistorySource(
    [record('bad'), record('good')],
    sessionsOf({
      bad: [usageEvent(0, 1), usageEvent(1, 2)],
      good: [usageEvent(0, 1), usageEvent(1, 3)],
    }),
  )
  const persistence2 = new FakePersistence([
    { id: 'bad', eventCount: 2 },
    { id: 'good', eventCount: 2 },
  ])
  await indexer.scanHistory(source2.asSource(), persistence2.asSource())
  await ledger.flush()

  const bucket = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(bucket?.requests, 4)
  assert.equal(bucket?.inputTokens, 7)
  assert.equal(ledger.getCursor('bad')?.lastSeq, 1)
  assert.equal(ledger.getCursor('bad')?.scannedEventCount, 2)
  assert.equal(indexer.status.ready, true)
  await ledger.dispose()
})


test('buffered live events are bounded by maxBufferedEvents, dropping the oldest', async () => {
  const store = new MemoryLedgerStore()
  const ledger = await UsageLedger.create(store)
  const indexer = new UsageIndexer({ ledger, maxBufferedEvents: 3 })
  const source1 = new FakeHistorySource([record('s1')], sessionsOf({ s1: [usageEvent(0, 10)] }))
  source1.failList = true
  await indexer.scanHistory(source1.asSource())
  assert.equal(indexer.status.ready, false)

  // Five live events arrive while listing is unavailable; only the newest three survive.
  for (let seq = 1; seq <= 5; seq += 1) {
    indexer.onSessionEvent({ id: 's1' }, usageEvent(seq, 1))
  }
  const source2 = new FakeHistorySource([record('s1')], sessionsOf({ s1: [usageEvent(0, 10)] }))
  await indexer.scanHistory(source2.asSource())
  await ledger.flush()

  const bucket = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(bucket?.requests, 4)
  assert.equal(bucket?.inputTokens, 13)
  assert.equal(ledger.getCursor('s1')?.lastSeq, 5)
  assert.equal(indexer.status.ready, true)
  await ledger.dispose()
})

test('live non-usage events debounce a stat watermark sync and the next restart skips readSession', async () => {
  const store = new MemoryLedgerStore()
  const first = await UsageLedger.create(store)
  const source1 = new FakeHistorySource([record('s1')], sessionsOf({ s1: [usageEvent(1, 10)] }))
  const persistence1 = new FakePersistence([{ id: 's1', eventCount: 1, sizeBytes: 512 }])
  const indexer1 = new UsageIndexer({
    ledger: first,
    watermarkSyncDelayMs: 10,
    persistence: persistence1.asSource(),
  })
  await indexer1.scanHistory(source1.asSource(), persistence1.asSource())
  await first.flush()
  assert.equal(indexer1.status.ready, true)
  assert.equal(first.getCursor('s1')?.scannedSizeBytes, 512)
  assert.deepEqual(persistence1.statCalls, [])

  // Resuming the session appends non-usage events that grow the artifact.
  persistence1.snapshots = [{ id: 's1', eventCount: 3, sizeBytes: 1024 }]
  indexer1.onSessionEvent(
    { id: 's1' },
    { type: 'session/end-seed', seq: 2, time: HOUR_10 + 120_000, data: {} },
  )
  indexer1.onSessionEvent(
    { id: 's1' },
    { type: 'model/selection', seq: 3, time: HOUR_10 + 180_000, data: {} },
  )
  await waitForCondition(() => first.getCursor('s1')?.scannedSizeBytes === 1024)
  await first.flush()

  // The debounce coalesces both events into a single stat call.
  assert.deepEqual(persistence1.statCalls, ['s1'])
  assert.equal(first.getCursor('s1')?.scannedEventCount, 3)
  assert.equal(first.bucketCount, 1)
  assert.equal(first.getBucket(HOUR_10, 'openai', 'gpt-4o')?.requests, 1)
  indexer1.stop()

  const second = await UsageLedger.create(store)
  const source2 = new FakeHistorySource([record('s1')], sessionsOf({ s1: [usageEvent(1, 10)] }))
  const persistence2 = new FakePersistence([{ id: 's1', eventCount: 3, sizeBytes: 1024 }])
  const indexer2 = new UsageIndexer({ ledger: second })
  await indexer2.scanHistory(source2.asSource(), persistence2.asSource())
  await second.flush()

  assert.deepEqual(source2.readCalls, [])
  assert.equal(second.getBucket(HOUR_10, 'openai', 'gpt-4o')?.requests, 1)
  await second.dispose()
  await first.dispose()
})

test('live events during a scan never schedule a stat watermark sync', async () => {
  const store = new MemoryLedgerStore()
  const ledger = await UsageLedger.create(store)
  const persistence = new FakePersistence([{ id: 's1', eventCount: 1, sizeBytes: 512 }])
  let releaseList: (() => void) | undefined
  const gate = new Promise<void>((resolve) => {
    releaseList = resolve
  })
  const source = new FakeHistorySource([record('s1')], sessionsOf({ s1: [usageEvent(1, 10)] }))
  source.listGate = gate
  const indexer = new UsageIndexer({
    ledger,
    watermarkSyncDelayMs: 10,
    persistence: persistence.asSource(),
  })
  const scan = indexer.scanHistory(source.asSource(), persistence.asSource())
  // The scan is still waiting on listSessions, so the event stays buffered.
  indexer.onSessionEvent(
    { id: 's1' },
    { type: 'session/end-seed', seq: 2, time: HOUR_10 + 120_000, data: {} },
  )
  releaseList?.()
  await scan
  await new Promise<void>(resolve => setTimeout(resolve, 30))
  await ledger.flush()

  assert.deepEqual(persistence.statCalls, [])
  assert.equal(ledger.getCursor('s1')?.scannedEventCount, 1)
  assert.equal(ledger.getCursor('s1')?.scannedSizeBytes, 512)
  indexer.stop()
  await ledger.dispose()
})

test('live events for failed-session isolation never schedule a stat watermark sync', async () => {
  const store = new MemoryLedgerStore()
  const ledger = await UsageLedger.create(store)
  const errors: unknown[] = []
  const persistence = new FakePersistence([
    { id: 'bad', eventCount: 1, sizeBytes: 512 },
    { id: 'good', eventCount: 1, sizeBytes: 512 },
  ])
  const source = new FakeHistorySource(
    [record('bad'), record('good')],
    sessionsOf({ bad: [usageEvent(1, 10)], good: [usageEvent(1, 10)] }),
  )
  source.failRead.add('bad')
  const indexer = new UsageIndexer({
    ledger,
    watermarkSyncDelayMs: 10,
    onError: error => errors.push(error),
    persistence: persistence.asSource(),
  })
  await indexer.scanHistory(source.asSource(), persistence.asSource())
  assert.equal(indexer.status.ready, false)
  assert.equal(errors.length, 1)

  persistence.snapshots = [
    { id: 'bad', eventCount: 2, sizeBytes: 1024 },
    { id: 'good', eventCount: 2, sizeBytes: 1024 },
  ]
  indexer.onSessionEvent(
    { id: 'bad' },
    { type: 'model/selection', seq: 2, time: HOUR_10 + 120_000, data: {} },
  )
  indexer.onSessionEvent(
    { id: 'good' },
    { type: 'session/end-seed', seq: 2, time: HOUR_10 + 120_000, data: {} },
  )
  await new Promise<void>(resolve => setTimeout(resolve, 30))
  await ledger.flush()

  assert.deepEqual(persistence.statCalls, [])
  assert.equal(ledger.getCursor('bad'), undefined)
  assert.equal(ledger.getCursor('good')?.scannedEventCount, 1)
  assert.equal(ledger.getCursor('good')?.scannedSizeBytes, 512)
  indexer.stop()
  await ledger.dispose()
})

test('stop cancels pending watermark sync debounce timers', async () => {
  const ledger = await UsageLedger.create(new MemoryLedgerStore())
  const persistence = new FakePersistence([{ id: 's1', eventCount: 1, sizeBytes: 512 }])
  const source = new FakeHistorySource([record('s1')], sessionsOf({ s1: [usageEvent(1, 10)] }))
  const indexer = new UsageIndexer({
    ledger,
    watermarkSyncDelayMs: 30,
    persistence: persistence.asSource(),
  })
  await indexer.scanHistory(source.asSource(), persistence.asSource())
  await ledger.flush()
  assert.equal(indexer.status.ready, true)

  persistence.snapshots = [{ id: 's1', eventCount: 2, sizeBytes: 1024 }]
  indexer.onSessionEvent(
    { id: 's1' },
    { type: 'session/end-seed', seq: 2, time: HOUR_10 + 120_000, data: {} },
  )
  indexer.stop()
  await new Promise<void>(resolve => setTimeout(resolve, 60))
  await ledger.flush()

  assert.deepEqual(persistence.statCalls, [])
  assert.equal(ledger.getCursor('s1')?.scannedEventCount, 1)
  assert.equal(ledger.getCursor('s1')?.scannedSizeBytes, 512)
  await ledger.dispose()
})

test('stat failures are swallowed during live watermark sync', async () => {
  const ledger = await UsageLedger.create(new MemoryLedgerStore())
  const errors: unknown[] = []
  const persistence = new FakePersistence([{ id: 's1', eventCount: 1, sizeBytes: 512 }])
  const source = new FakeHistorySource([record('s1')], sessionsOf({ s1: [usageEvent(1, 10)] }))
  const indexer = new UsageIndexer({
    ledger,
    watermarkSyncDelayMs: 10,
    onError: error => errors.push(error),
    persistence: persistence.asSource(),
  })
  await indexer.scanHistory(source.asSource(), persistence.asSource())
  await ledger.flush()

  persistence.statFail = true
  indexer.onSessionEvent(
    { id: 's1' },
    { type: 'session/end-seed', seq: 2, time: HOUR_10 + 120_000, data: {} },
  )
  await waitForCondition(() => persistence.statCalls.length === 1)
  await new Promise<void>(resolve => setTimeout(resolve, 20))
  await ledger.flush()

  assert.deepEqual(errors, [])
  assert.equal(ledger.getCursor('s1')?.scannedEventCount, 1)
  assert.equal(ledger.getCursor('s1')?.scannedSizeBytes, 512)
  indexer.stop()
  await ledger.dispose()
})

test('in-flight stat is discarded after the persistence source switches', async () => {
  const ledger = await UsageLedger.create(new MemoryLedgerStore())
  const source = new FakeHistorySource([record('s1')], sessionsOf({ s1: [usageEvent(1, 10)] }))
  const persistence1 = new FakePersistence([{ id: 's1', eventCount: 1, sizeBytes: 512 }])
  const indexer = new UsageIndexer({
    ledger,
    watermarkSyncDelayMs: 5,
    persistence: persistence1.asSource(),
  })
  await indexer.scanHistory(source.asSource(), persistence1.asSource())
  await ledger.flush()
  assert.equal(ledger.getCursor('s1')?.scannedSizeBytes, 512)

  persistence1.snapshots = [{ id: 's1', eventCount: 2, sizeBytes: 1024 }]
  const held = persistence1.holdStat()
  indexer.onSessionEvent(
    { id: 's1' },
    { type: 'session/end-seed', seq: 2, time: HOUR_10 + 120_000, data: {} },
  )
  await held.started

  const persistence2 = new FakePersistence([{ id: 's1', eventCount: 3, sizeBytes: 2048 }])
  indexer.setPersistence(persistence2.asSource())
  held.release()
  await new Promise<void>(resolve => setTimeout(resolve, 20))
  await ledger.flush()
  // The stale stat result from the old persistence must never win.
  assert.equal(ledger.getCursor('s1')?.scannedSizeBytes, 512)
  assert.equal(ledger.getCursor('s1')?.scannedEventCount, 1)

  indexer.onSessionEvent(
    { id: 's1' },
    { type: 'model/selection', seq: 3, time: HOUR_10 + 180_000, data: {} },
  )
  await waitForCondition(() => ledger.getCursor('s1')?.scannedSizeBytes === 2048)
  await ledger.flush()
  assert.equal(ledger.getCursor('s1')?.scannedEventCount, 3)
  assert.deepEqual(persistence1.statCalls, ['s1'])
  indexer.stop()
  await ledger.dispose()
})

test('in-flight stat is discarded after a forced rescan writes a newer watermark', async () => {
  const ledger = await UsageLedger.create(new MemoryLedgerStore())
  const source1 = new FakeHistorySource([record('s1')], sessionsOf({ s1: [usageEvent(1, 10)] }))
  const persistence = new FakePersistence([{ id: 's1', eventCount: 1, sizeBytes: 512 }])
  const indexer = new UsageIndexer({ ledger, watermarkSyncDelayMs: 5, persistence: persistence.asSource() })
  await indexer.scanHistory(source1.asSource(), persistence.asSource())
  await ledger.flush()
  assert.equal(ledger.getCursor('s1')?.scannedSizeBytes, 512)

  persistence.snapshots = [{ id: 's1', eventCount: 2, sizeBytes: 1024 }]
  const held = persistence.holdStat()
  indexer.onSessionEvent(
    { id: 's1' },
    { type: 'session/end-seed', seq: 2, time: HOUR_10 + 120_000, data: {} },
  )
  await held.started

  // A newer persistence snapshot drives the forced rescan while stat is pending.
  persistence.snapshots = [{ id: 's1', eventCount: 3, sizeBytes: 2048 }]
  const source2 = new FakeHistorySource(
    [record('s1')],
    sessionsOf({ s1: [usageEvent(1, 10), usageEvent(2, 20), usageEvent(3, 30)] }),
  )
  await indexer.scanHistory(source2.asSource(), persistence.asSource(), { forceRescan: true })
  await ledger.flush()
  assert.equal(ledger.getCursor('s1')?.scannedEventCount, 3)
  assert.equal(ledger.getCursor('s1')?.scannedSizeBytes, 2048)

  held.release()
  await new Promise<void>(resolve => setTimeout(resolve, 20))
  await ledger.flush()
  assert.equal(ledger.getCursor('s1')?.scannedEventCount, 3)
  assert.equal(ledger.getCursor('s1')?.scannedSizeBytes, 2048)
  assert.deepEqual(persistence.statCalls, ['s1'])
  indexer.stop()
  await ledger.dispose()
})

test('older stat for the same session cannot overwrite a newer stat result', async () => {
  const ledger = await UsageLedger.create(new MemoryLedgerStore())
  const source = new FakeHistorySource([record('s1')], sessionsOf({ s1: [usageEvent(1, 10)] }))
  const persistence = new FakePersistence([{ id: 's1', eventCount: 1, sizeBytes: 512 }])
  const indexer = new UsageIndexer({ ledger, watermarkSyncDelayMs: 5, persistence: persistence.asSource() })
  await indexer.scanHistory(source.asSource(), persistence.asSource())
  await ledger.flush()
  assert.equal(ledger.getCursor('s1')?.scannedSizeBytes, 512)

  persistence.snapshots = [{ id: 's1', eventCount: 2, sizeBytes: 1024 }]
  const held = persistence.holdStat()
  indexer.onSessionEvent(
    { id: 's1' },
    { type: 'session/end-seed', seq: 2, time: HOUR_10 + 120_000, data: {} },
  )
  await held.started

  persistence.snapshots = [{ id: 's1', eventCount: 3, sizeBytes: 2048 }]
  indexer.onSessionEvent(
    { id: 's1' },
    { type: 'model/selection', seq: 3, time: HOUR_10 + 180_000, data: {} },
  )
  await waitForCondition(() => ledger.getCursor('s1')?.scannedSizeBytes === 2048)
  await ledger.flush()

  held.release()
  await new Promise<void>(resolve => setTimeout(resolve, 20))
  await ledger.flush()
  assert.equal(ledger.getCursor('s1')?.scannedEventCount, 3)
  assert.equal(ledger.getCursor('s1')?.scannedSizeBytes, 2048)
  assert.deepEqual(persistence.statCalls, ['s1', 's1'])
  indexer.stop()
  await ledger.dispose()
})
