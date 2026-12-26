import test from 'node:test'
import assert from 'node:assert/strict'
import { MemoryLedgerStore, UsageLedger, usageEventFingerprint } from '../src/host/ledger.ts'
import {
  UsageIndexer,
  seedFingerprintFromEvents,
  type HistorySource,
  type SessionEventLike,
} from '../src/host/indexer.ts'
import type { HourBucket } from '../src/shared/types.ts'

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

function attemptEvent(seq: number, inputTokens: number, turn = 1, step = 1): SessionEventLike {
  return {
    type: 'assistant/attempt',
    seq,
    time: HOUR_10 + seq * 60_000,
    data: {
      turn,
      step,
      stream: [
        {
          type: 'chunk',
          time: HOUR_10 + seq * 60_000,
          chunk: { type: 'usage', usage: { inputTokens, outputTokens: 0 } },
        },
      ],
    },
  }
}

function usageEventWithCoords(
  seq: number,
  inputTokens: number,
  turn: number,
  step: number,
  provider = 'openai',
  model = 'gpt-4o',
): SessionEventLike {
  return {
    type: 'assistant/message',
    seq,
    time: HOUR_10 + seq * 60_000,
    data: {
      turn,
      step,
      message: { source: { provider, model } },
      usage: { inputTokens, outputTokens: 1 },
      stream: [],
    },
  }
}

function retryEvent(seq: number, turn: number, step: number): SessionEventLike {
  return {
    type: 'llm/retry-started',
    seq,
    time: HOUR_10 + seq * 60_000,
    data: { retryId: 'retry-1', turn, step, retry: 1 },
  }
}

interface ForkSession {
  id: string
  isSeeded?: boolean
  parentSession?: string
  cwd?: string
  inheritedEventCount?: number
  events: SessionEventLike[]
}

/** Minimal `HistorySource` that exposes fork lineage metadata. */
class FakeForkSource {
  readonly readCalls: string[] = []
  readonly failRead = new Set<string>()
  sessions: ForkSession[]

  constructor(sessions: ForkSession[]) {
    this.sessions = sessions
  }

  async listSessions(): Promise<unknown> {
    return this.sessions.map(session => ({
      header: {
        id: session.id,
        isSeeded: session.isSeeded === true,
        ...(session.cwd === undefined ? {} : { cwd: session.cwd }),
        ...(session.parentSession === undefined ? {} : { parentSession: session.parentSession }),
      },
      live: false,
      persisted: true,
    }))
  }

  async readSession(sessionId: string): Promise<unknown> {
    this.readCalls.push(sessionId)
    if (this.failRead.has(sessionId)) throw new Error(`read failed: ${sessionId}`)
    const session = this.sessions.find(candidate => candidate.id === sessionId)
    if (session === undefined) throw new Error(`unknown session ${sessionId}`)
    return {
      session: {
        id: session.id,
        isSeeded: session.isSeeded === true,
        ...(session.cwd === undefined ? {} : { cwd: session.cwd }),
        ...(session.parentSession === undefined ? {} : { parentSession: session.parentSession }),
      },
      inheritedEventCount: session.inheritedEventCount ?? 0,
      events: session.events.map(event => structuredClone(event)),
    }
  }

  asSource(): HistorySource {
    return this as unknown as HistorySource
  }
}

function ledgerTotals(ledger: UsageLedger): { input: number; requests: number } {
  let input = 0
  let requests = 0
  for (const bucket of ledger.listBuckets()) {
    input += bucket.inputTokens
    requests += bucket.requests
  }
  return { input, requests }
}

function bucketShape(bucket: HourBucket | undefined): Omit<HourBucket, 'updatedAt'> | undefined {
  if (bucket === undefined) return undefined
  const { updatedAt: _updatedAt, ...rest } = bucket
  return rest
}

function legacyBucket(inputTokens: number, overrides: Partial<HourBucket> = {}): HourBucket {
  return {
    hourEpochMs: HOUR_10,
    provider: 'openai',
    model: 'gpt-4o',
    inputTokens,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 1,
    updatedAt: 1,
    ...overrides,
  }
}

const prefix = [usageEvent(0, 10), usageEvent(1, 20), usageEvent(2, 30)]

async function createLedger(store = new MemoryLedgerStore()): Promise<UsageLedger> {
  return UsageLedger.create(store)
}

test('ordinary fork counts the shared prefix once and keeps both sides own events', async () => {
  const ledger = await createLedger()
  const indexer = new UsageIndexer({ ledger })
  // The parent continued after the fork: its lastSeq reaches past the child's
  // inherited prefix, so the child's own seq 3/4 must still be accounted.
  const parentEvents = [...prefix, usageEvent(3, 5), usageEvent(4, 6)]
  const childEvents = [...prefix, usageEvent(3, 40), usageEvent(4, 50)]
  const source = new FakeForkSource([
    { id: 'child', isSeeded: true, inheritedEventCount: 3, events: childEvents },
    { id: 'parent', isSeeded: false, events: parentEvents },
  ])

  await indexer.scanHistory(source.asSource())
  await ledger.flush()

  assert.deepEqual(ledgerTotals(ledger), {
    input: 10 + 20 + 30 + 5 + 6 + 40 + 50,
    requests: 7,
  })
  const parentCursor = ledger.getCursor('parent')
  const childCursor = ledger.getCursor('child')
  assert.equal(parentCursor?.lastSeq, 4)
  assert.equal(parentCursor?.seedFingerprint, seedFingerprintFromEvents(prefix))
  assert.equal(parentCursor?.accountedEventFingerprints?.length, 5)
  assert.equal(childCursor?.lastSeq, 4)
  assert.equal(childCursor?.seedFingerprint, parentCursor?.seedFingerprint)
  assert.equal(childCursor?.inheritedChecked, true)
  assert.equal(childCursor?.accountedEventFingerprints?.length, 2, 'only the child own events are accounted by the child')
  assert.deepEqual(source.readCalls, ['parent', 'child'], 'non-seeded parents must be scanned first')
  await ledger.dispose()
})

test('subagent_fork with parentSession counts the shared prefix once when both sessions exist', async () => {
  const ledger = await createLedger()
  const indexer = new UsageIndexer({ ledger })
  const childEvents = [...prefix, usageEvent(3, 40), usageEvent(4, 50)]
  const source = new FakeForkSource([
    { id: 'child', isSeeded: true, parentSession: 'parent', inheritedEventCount: 3, events: childEvents },
    { id: 'parent', isSeeded: false, events: prefix },
  ])

  await indexer.scanHistory(source.asSource())
  await ledger.flush()

  assert.deepEqual(ledgerTotals(ledger), { input: 10 + 20 + 30 + 40 + 50, requests: 5 })
  assert.equal(ledger.getCursor('child')?.inheritedChecked, true)
  assert.equal(ledger.getCursor('child')?.accountedEventFingerprints?.length, 2)
  await ledger.dispose()
})

test('subagent_fork reuses an accounted parent cursor even when the parent is not listed', async () => {
  const store = new MemoryLedgerStore()
  const firstLedger = await createLedger(store)
  await new UsageIndexer({ ledger: firstLedger }).scanHistory(
    new FakeForkSource([{ id: 'parent', isSeeded: false, events: prefix }]).asSource(),
  )
  await firstLedger.flush()
  await firstLedger.dispose()

  const ledger = await createLedger(store)
  const source = new FakeForkSource([
    {
      id: 'child',
      isSeeded: true,
      parentSession: 'parent',
      inheritedEventCount: 3,
      events: [...prefix, usageEvent(3, 40), usageEvent(4, 50)],
    },
  ])
  await new UsageIndexer({ ledger }).scanHistory(source.asSource())
  await ledger.flush()

  assert.deepEqual(ledgerTotals(ledger), { input: 10 + 20 + 30 + 40 + 50, requests: 5 })
  assert.equal(ledger.getCursor('child')?.accountedEventFingerprints?.length, 2)
  await ledger.dispose()
})

test('a deleted accounted parent leaves its covered prefix deduplicated on restart', async () => {
  const store = new MemoryLedgerStore()
  const firstLedger = await createLedger(store)
  const firstIndexer = new UsageIndexer({ ledger: firstLedger })
  const firstSource = new FakeForkSource([
    { id: 'parent', isSeeded: false, events: prefix },
  ])
  await firstIndexer.scanHistory(firstSource.asSource())
  await firstLedger.flush()
  assert.deepEqual(ledgerTotals(firstLedger), { input: 60, requests: 3 })
  assert.equal(firstLedger.getCursor('parent')?.seedFingerprint, seedFingerprintFromEvents(prefix))
  await firstLedger.dispose()

  // The parent is deleted; the fork child is scanned for the first time after
  // restart. Its inherited prefix must not be counted again.
  const restartedLedger = await createLedger(store)
  const restartedIndexer = new UsageIndexer({ ledger: restartedLedger })
  const source = new FakeForkSource([
    {
      id: 'child',
      isSeeded: true,
      inheritedEventCount: 3,
      events: [...prefix, usageEvent(3, 40), usageEvent(4, 50)],
    },
  ])
  await restartedIndexer.scanHistory(source.asSource())
  await restartedLedger.flush()

  assert.deepEqual(ledgerTotals(restartedLedger), { input: 10 + 20 + 30 + 40 + 50, requests: 5 })
  assert.equal(restartedLedger.getCursor('child')?.lastSeq, 4)
  assert.equal(restartedLedger.getCursor('child')?.accountedEventFingerprints?.length, 2)
  await restartedLedger.dispose()
})

test('a missing parent that was never accounted makes the fork child backfill its prefix', async () => {
  const ledger = await createLedger()
  const indexer = new UsageIndexer({ ledger })
  const source = new FakeForkSource([
    {
      id: 'child',
      isSeeded: true,
      inheritedEventCount: 3,
      events: [...prefix, usageEvent(3, 40), usageEvent(4, 50)],
    },
  ])

  await indexer.scanHistory(source.asSource())
  await ledger.flush()

  assert.deepEqual(ledgerTotals(ledger), { input: 10 + 20 + 30 + 40 + 50, requests: 5 })
  const cursor = ledger.getCursor('child')
  assert.equal(cursor?.lastSeq, 4)
  assert.equal(cursor?.inheritedChecked, true)
  assert.equal(cursor?.seedFingerprint, seedFingerprintFromEvents(prefix))
  assert.equal(cursor?.accountedEventFingerprints?.length, 5)
  await ledger.dispose()
})

test('two forks of the same missing parent count the shared prefix once globally', async () => {
  const ledger = await createLedger()
  const indexer = new UsageIndexer({ ledger })
  const source = new FakeForkSource([
    { id: 'C', isSeeded: true, inheritedEventCount: 3, events: [...prefix, usageEvent(3, 50)] },
    { id: 'B', isSeeded: true, inheritedEventCount: 3, events: [...prefix, usageEvent(3, 40)] },
  ])

  await indexer.scanHistory(source.asSource())
  await ledger.flush()

  assert.deepEqual(ledgerTotals(ledger), {
    input: 10 + 20 + 30 + 40 + 50,
    requests: 3 + 1 + 1,
  })
  assert.equal(ledger.getCursor('B')?.inheritedChecked, true)
  assert.equal(ledger.getCursor('C')?.inheritedChecked, true)
  assert.equal(ledger.getCursor('B')?.seedFingerprint, ledger.getCursor('C')?.seedFingerprint)
  await ledger.dispose()
})

test('legacy cursor upgrade derives a replacement slot only from events the fork accounted', async () => {
  const store = new MemoryLedgerStore()
  // Legacy child cursor: it has accounted through seq 0 but predates replacement
  // slot tracking. Its `seq 0` attempt is inherited and covered by the parent.
  await store.putCursor({ sessionId: 'child', lastSeq: 0, updatedAt: 1 })
  const ledger = await createLedger(store)
  const indexer = new UsageIndexer({ ledger })
  const source = new FakeForkSource([
    {
      id: 'child',
      isSeeded: true,
      inheritedEventCount: 1,
      events: [attemptEvent(0, 10), attemptEvent(1, 20)],
    },
    { id: 'parent', isSeeded: false, events: [attemptEvent(0, 10)] },
  ])

  await indexer.scanHistory(source.asSource())
  await ledger.flush()

  // The inherited attempt must not become the child's active slot: if it did,
  // the child's own same-(turn, step) attempt would replace (and deduct) the
  // parent's 10-token bucket contribution instead of adding its own 20.
  assert.deepEqual(ledgerTotals(ledger), { input: 30, requests: 2 })
  const bucket = ledger.getBucket(HOUR_10, 'unknown', 'unknown')
  assert.equal(bucket?.inputTokens, 30)
  assert.equal(bucket?.requests, 2)
  assert.equal(ledger.getCursor('child')?.replacementTracked, true)
  await ledger.dispose()
})

test('skipped inherited events provide route context without being accounted', async () => {
  const ledger = await createLedger()
  const indexer = new UsageIndexer({ ledger })
  const inherited = usageEvent(0, 10, 'anthropic', 'claude-sonnet-4')
  const source = new FakeForkSource([
    {
      id: 'child',
      isSeeded: true,
      inheritedEventCount: 1,
      events: [inherited, attemptEvent(1, 20)],
    },
    { id: 'parent', isSeeded: false, events: [inherited] },
  ])

  await indexer.scanHistory(source.asSource())
  await ledger.flush()

  assert.deepEqual(ledgerTotals(ledger), { input: 30, requests: 2 })
  const buckets = ledger.listBuckets()
  assert.equal(buckets.length, 1)
  assert.deepEqual(bucketShape(buckets[0]), {
    hourEpochMs: HOUR_10,
    provider: 'anthropic',
    model: 'claude-sonnet-4',
    inputTokens: 30,
    outputTokens: 1,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 2,
  })
  assert.equal(ledger.getBucket(HOUR_10, 'unknown', 'unknown'), undefined)
  await ledger.dispose()
})

test('seed fingerprint is stable across key order and distinguishes seq=0 content', () => {
  const base = {
    type: 'user/message',
    seq: 0,
    time: HOUR_10,
    data: { z: 1, a: { y: 2, x: 1 }, list: [{ b: 2, a: 1 }] },
  }
  const reordered = {
    type: 'user/message',
    seq: 0,
    time: HOUR_10,
    data: { list: [{ a: 1, b: 2 }], a: { x: 1, y: 2 }, z: 1 },
  }
  const changed = { ...base, data: { ...base.data, z: 2 } }
  assert.equal(seedFingerprintFromEvents([base]), seedFingerprintFromEvents([reordered]))
  assert.notEqual(seedFingerprintFromEvents([base]), seedFingerprintFromEvents([changed]))
  assert.equal(seedFingerprintFromEvents([base])?.length, 16)
  assert.equal(seedFingerprintFromEvents([{ ...base, seq: 1 }]), undefined)
})

test('usage event fingerprint includes seq, usage, coordinates, and finish state', () => {
  const first = usageEventFingerprint({
    seq: 1,
    time: HOUR_10,
    type: 'assistant/message',
    turn: 1,
    step: 2,
    usage: { inputTokens: 10, outputTokens: 2 },
  })
  const reordered = usageEventFingerprint({
    usage: { outputTokens: 2, inputTokens: 10 },
    step: 2,
    turn: 1,
    type: 'assistant/message',
    time: HOUR_10,
    seq: 1,
  })
  assert.equal(first, reordered)
  assert.equal(first.length, 16)
  assert.notEqual(first, usageEventFingerprint({
    seq: 2,
    time: HOUR_10,
    type: 'assistant/message',
    turn: 1,
    step: 2,
    usage: { inputTokens: 10, outputTokens: 2 },
  }))
  assert.notEqual(first, usageEventFingerprint({
    seq: 1,
    time: HOUR_10,
    type: 'assistant/message',
    turn: 1,
    step: 2,
    usage: { inputTokens: 10, outputTokens: 2 },
    finish: true,
  }))
  assert.notEqual(first, usageEventFingerprint({
    seq: 1,
    time: HOUR_10,
    type: 'assistant/message',
    turn: 1,
    step: 2,
    usage: { inputTokens: 10, outputTokens: 2 },
    provider: 'p',
    model: 'm1',
  }))
  assert.notEqual(
    usageEventFingerprint({
      seq: 1,
      time: HOUR_10,
      type: 'assistant/message',
      turn: 1,
      step: 2,
      usage: { inputTokens: 10, outputTokens: 2 },
      provider: 'p',
      model: 'm1',
    }),
    usageEventFingerprint({
      seq: 1,
      time: HOUR_10,
      type: 'assistant/message',
      turn: 1,
      step: 2,
      usage: { inputTokens: 10, outputTokens: 2 },
      provider: 'p',
      model: 'm2',
    }),
  )
})

test('multi-level ordinary fork A -> B -> C counts each event once in scan order', async () => {
  const ledger = await createLedger()
  const events = [usageEvent(0, 10), usageEvent(1, 20), usageEvent(2, 30)]
  const source = new FakeForkSource([
    { id: 'A', isSeeded: false, events: [events[0] as SessionEventLike] },
    { id: 'B', isSeeded: true, inheritedEventCount: 1, events: events.slice(0, 2) },
    { id: 'C', isSeeded: true, inheritedEventCount: 2, events },
  ])
  await new UsageIndexer({ ledger }).scanHistory(source.asSource())
  await ledger.flush()

  assert.deepEqual(ledgerTotals(ledger), { input: 60, requests: 3 })
  assert.equal(ledger.getCursor('A')?.seedFingerprint, ledger.getCursor('C')?.seedFingerprint)
  await ledger.dispose()
})

test('multi-level fork with an out-of-order seeded parent counts each event once', async () => {
  const ledger = await createLedger()
  const events = [usageEvent(0, 10), usageEvent(1, 20), usageEvent(2, 30)]
  const source = new FakeForkSource([
    { id: 'A', isSeeded: false, events: [events[0] as SessionEventLike] },
    { id: 'C', isSeeded: true, parentSession: 'B', inheritedEventCount: 2, events },
    { id: 'B', isSeeded: true, inheritedEventCount: 1, events: events.slice(0, 2) },
  ])
  await new UsageIndexer({ ledger }).scanHistory(source.asSource())
  await ledger.flush()

  assert.deepEqual(ledgerTotals(ledger), { input: 60, requests: 3 })
  await ledger.dispose()
})

test('branch continuation distinguishes events at the same seq across branches', async () => {
  const ledger = await createLedger()
  const source = new FakeForkSource([
    {
      id: 'A',
      isSeeded: false,
      events: [usageEvent(0, 10), usageEvent(1, 99)],
    },
    {
      id: 'C',
      isSeeded: true,
      parentSession: 'B',
      inheritedEventCount: 2,
      events: [usageEvent(0, 10), usageEvent(1, 20), usageEvent(2, 30)],
    },
  ])
  await new UsageIndexer({ ledger }).scanHistory(source.asSource())
  await ledger.flush()

  assert.deepEqual(ledgerTotals(ledger), { input: 10 + 99 + 20 + 30, requests: 4 })
  await ledger.dispose()
})

test('same-turn step-level subagent_fork counts parent step 1 once and both step 2 branches', async () => {
  const ledger = await createLedger()
  // The fork happens mid-turn after step 1: the child inherits the step-1
  // attempt and its replacement message, but not the parent's step-2 usage.
  const parentEvents = [
    attemptEvent(0, 10, 1, 1),
    usageEventWithCoords(1, 15, 1, 1),
    usageEventWithCoords(2, 20, 1, 2),
  ]
  const childEvents = [
    attemptEvent(0, 10, 1, 1),
    usageEventWithCoords(1, 15, 1, 1),
    usageEventWithCoords(2, 30, 1, 2),
    usageEventWithCoords(3, 40, 1, 3),
  ]
  const source = new FakeForkSource([
    {
      id: 'child',
      isSeeded: true,
      parentSession: 'parent',
      inheritedEventCount: 2,
      events: childEvents,
    },
    { id: 'parent', isSeeded: false, events: parentEvents },
  ])

  await new UsageIndexer({ ledger }).scanHistory(source.asSource())
  await ledger.flush()

  // Parent step 1: attempt 10 replaced by message 15 -> 15.
  // Parent step 2: 20. Child own step 2: 30. Child own step 3: 40.
  assert.deepEqual(ledgerTotals(ledger), { input: 15 + 20 + 30 + 40, requests: 4 })
  const bucket = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(bucket?.inputTokens, 105)
  assert.equal(bucket?.outputTokens, 4)
  assert.equal(bucket?.requests, 4)
  const unknown = ledger.getBucket(HOUR_10, 'unknown', 'unknown')
  assert.equal(unknown?.inputTokens ?? 0, 0, 'the route-less attempt bucket is fully replaced')
  assert.equal(unknown?.requests ?? 0, 0)
  await ledger.dispose()
})

test('live seq 0 records seedFingerprint and live usage records its event fingerprint', async () => {
  const store = new MemoryLedgerStore()
  const firstLedger = await createLedger(store)
  const firstIndexer = new UsageIndexer({ ledger: firstLedger })
  await firstIndexer.scanHistory(new FakeForkSource([]).asSource())

  const liveEvent = usageEvent(0, 10)
  firstIndexer.onSessionEvent({ id: 'A' }, liveEvent)
  await firstLedger.flush()

  assert.equal(firstLedger.getCursor('A')?.seedFingerprint, seedFingerprintFromEvents([liveEvent]))
  assert.equal(firstLedger.getCursor('A')?.accountedEventFingerprints?.length, 1)
  assert.deepEqual(ledgerTotals(firstLedger), { input: 10, requests: 1 })
  await firstLedger.dispose()

  // The live parent is deleted before restart; the ordinary fork child must
  // still deduplicate its inherited seq 0 event against the persisted cursor.
  const ledger = await createLedger(store)
  const source = new FakeForkSource([
    {
      id: 'B',
      isSeeded: true,
      inheritedEventCount: 1,
      events: [usageEvent(0, 10), usageEvent(1, 20)],
    },
  ])
  await new UsageIndexer({ ledger }).scanHistory(source.asSource())
  await ledger.flush()

  assert.deepEqual(ledgerTotals(ledger), { input: 30, requests: 2 })
  await ledger.dispose()
})

test('a live-only own event still lets the first scan backfill an unaccounted inherited seq 0', async () => {
  const store = new MemoryLedgerStore()
  const firstLedger = await createLedger(store)
  const firstIndexer = new UsageIndexer({ ledger: firstLedger })
  await firstIndexer.scanHistory(new FakeForkSource([]).asSource())

  // Only B own seq 1 (20) arrived live; its inherited seq 0 was never seen.
  firstIndexer.onSessionEvent({ id: 'B' }, usageEvent(1, 20))
  await firstLedger.flush()
  assert.equal(firstLedger.getCursor('B')?.lastSeq, 1)
  assert.equal(firstLedger.getCursor('B')?.inheritedChecked, undefined)
  assert.deepEqual(ledgerTotals(firstLedger), { input: 20, requests: 1 })
  await firstLedger.dispose()

  const ledger = await createLedger(store)
  const source = new FakeForkSource([
    {
      id: 'B',
      isSeeded: true,
      inheritedEventCount: 1,
      events: [usageEvent(0, 10), usageEvent(1, 20)],
    },
  ])
  await new UsageIndexer({ ledger }).scanHistory(source.asSource())
  await ledger.flush()

  assert.deepEqual(ledgerTotals(ledger), { input: 30, requests: 2 })
  assert.equal(ledger.getCursor('B')?.lastSeq, 1)
  assert.equal(ledger.getCursor('B')?.inheritedChecked, true)
  await ledger.dispose()
})

test('a failed read retried later deduplicates in both directions', async () => {
  const ledger = await createLedger()
  const indexer = new UsageIndexer({ ledger })
  const source = new FakeForkSource([
    { id: 'A', isSeeded: false, events: [usageEvent(0, 10)] },
    {
      id: 'B',
      isSeeded: true,
      inheritedEventCount: 1,
      events: [usageEvent(0, 10), usageEvent(1, 20)],
    },
  ])
  source.failRead.add('A')

  await indexer.scanHistory(source.asSource())
  await ledger.flush()
  assert.equal(indexer.status.ready, false)
  assert.deepEqual(ledgerTotals(ledger), { input: 30, requests: 2 })

  source.failRead.delete('A')
  await indexer.scanHistory(source.asSource())
  await ledger.flush()
  assert.equal(indexer.status.ready, true)
  assert.deepEqual(ledgerTotals(ledger), { input: 30, requests: 2 })
  assert.equal(ledger.getCursor('A')?.lastSeq, 0)
  assert.deepEqual(ledger.getCursor('A')?.accountedEventFingerprints, [])
  await ledger.dispose()
})

test('legacy replacement derivation keeps inherited route context for its own slot', async () => {
  const store = new MemoryLedgerStore()
  // Old bucket already holds A's p/m 10 and B's own same-slot attempt 20.
  await store.putBucket(legacyBucket(20, { provider: 'p', model: 'm' }))
  await store.putCursor({
    sessionId: 'B',
    lastSeq: 1,
    lastProvider: 'p',
    lastModel: 'm',
    updatedAt: 1,
  })
  const ledger = await createLedger(store)
  const indexer = new UsageIndexer({ ledger })
  const source = new FakeForkSource([
    {
      id: 'B',
      isSeeded: true,
      parentSession: 'A',
      inheritedEventCount: 1,
      events: [
        usageEvent(0, 10, 'p', 'm'),
        attemptEvent(1, 20),
        attemptEvent(2, 30),
      ],
    },
    { id: 'A', isSeeded: false, events: [usageEvent(0, 10, 'p', 'm')] },
  ])

  await indexer.scanHistory(source.asSource())
  await ledger.flush()

  assert.deepEqual(ledgerTotals(ledger), { input: 40, requests: 2 })
  const buckets = ledger.listBuckets()
  assert.equal(buckets.length, 1)
  assert.deepEqual(bucketShape(buckets[0]), {
    hourEpochMs: HOUR_10,
    provider: 'p',
    model: 'm',
    inputTokens: 40,
    outputTokens: 1,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 2,
  })
  assert.equal(ledger.getBucket(HOUR_10, 'unknown', 'unknown'), undefined)
  await ledger.dispose()
})

test('workdir backfill does not recount a deleted legacy parent inherited event', async () => {
  const store = new MemoryLedgerStore(1)
  // schemaVersion 1: old A accounted 10 and was deleted; the bucket is still
  // the historical uncategorized aggregate.
  await store.putBucket(legacyBucket(10))
  await store.putCursor({
    sessionId: 'A',
    lastSeq: 0,
    lastProvider: 'openai',
    lastModel: 'gpt-4o',
    updatedAt: 1,
  })
  const ledger = await createLedger(store)
  assert.equal(ledger.needsWorkdirBackfill, true)

  const source = new FakeForkSource([
    {
      id: 'B',
      isSeeded: true,
      parentSession: 'A',
      cwd: '/tmp',
      inheritedEventCount: 1,
      events: [usageEvent(0, 10), usageEvent(1, 20)],
    },
  ])
  await new UsageIndexer({ ledger }).scanHistory(source.asSource())
  await ledger.flush()

  assert.equal(ledger.needsWorkdirBackfill, false)
  assert.deepEqual(ledgerTotals(ledger), { input: 30, requests: 2 })
  const scoped = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o', '/tmp')
  assert.equal(scoped?.inputTokens, 20)
  assert.equal(scoped?.requests, 1)
  const residual = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(residual?.inputTokens, 10)
  assert.equal(residual?.requests, 1)
  await ledger.dispose()
})

test('workdir backfill rebuilds an in-list fork chain once regardless of seeded scan order', async () => {
  const store = new MemoryLedgerStore(1)
  // Old baseline contains A(10), B(10+20), C(10+20+30): two historical
  // duplicates of every shared event. The rebuild must keep only one copy.
  await store.putBucket(legacyBucket(100, { outputTokens: 6, requests: 6 }))
  for (const [sessionId, lastSeq] of [['A', 0], ['B', 1], ['C', 2]] as const) {
    await store.putCursor({
      sessionId,
      lastSeq,
      lastProvider: 'openai',
      lastModel: 'gpt-4o',
      updatedAt: 1,
    })
  }
  const ledger = await createLedger(store)
  assert.equal(ledger.needsWorkdirBackfill, true)

  const events = [usageEvent(0, 10), usageEvent(1, 20), usageEvent(2, 30)]
  const source = new FakeForkSource([
    { id: 'A', isSeeded: false, cwd: '/tmp', events: [events[0] as SessionEventLike] },
    { id: 'C', isSeeded: true, parentSession: 'B', cwd: '/tmp', inheritedEventCount: 2, events },
    { id: 'B', isSeeded: true, cwd: '/tmp', inheritedEventCount: 1, events: events.slice(0, 2) },
  ])
  await new UsageIndexer({ ledger }).scanHistory(source.asSource())
  await ledger.flush()

  assert.equal(ledger.needsWorkdirBackfill, false)
  assert.deepEqual(ledgerTotals(ledger), { input: 60, requests: 3 })
  const buckets = ledger.listBuckets()
  assert.equal(buckets.length, 1)
  assert.deepEqual(bucketShape(buckets[0]), {
    hourEpochMs: HOUR_10,
    provider: 'openai',
    model: 'gpt-4o',
    workdir: '/tmp',
    inputTokens: 60,
    outputTokens: 3,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 3,
  })
  await ledger.dispose()
})

test('a legacy cursor that accounted an inherited event without eventType is not recounted', async () => {
  const store = new MemoryLedgerStore()
  const oldLedger = await createLedger(store)
  await oldLedger.recordEvent({
    sessionId: 'B',
    seq: 0,
    time: HOUR_10,
    provider: 'openai',
    model: 'gpt-4o',
    usage: { inputTokens: 10, outputTokens: 1 },
  })
  await oldLedger.flush()
  assert.equal(oldLedger.getCursor('B')?.lastSeq, 0)
  assert.equal(oldLedger.getCursor('B')?.accountedEventFingerprints, undefined)
  await oldLedger.dispose()

  const ledger = await createLedger(store)
  const source = new FakeForkSource([
    {
      id: 'B',
      isSeeded: true,
      inheritedEventCount: 1,
      events: [usageEvent(0, 10), usageEvent(1, 20)],
    },
  ])
  await new UsageIndexer({ ledger }).scanHistory(source.asSource())
  await ledger.flush()

  assert.deepEqual(ledgerTotals(ledger), { input: 30, requests: 2 })
  assert.equal(ledger.getCursor('B')?.lastSeq, 1)
  assert.equal(ledger.getCursor('B')?.accountedEventFingerprints?.length, 2)
  await ledger.dispose()
})

test('backfilling an older inherited event preserves newer live route and replacement slot', async () => {
  const store = new MemoryLedgerStore()
  const firstLedger = await createLedger(store)
  const firstIndexer = new UsageIndexer({ ledger: firstLedger })
  await firstIndexer.scanHistory(new FakeForkSource([]).asSource())

  const liveOwn = usageEventWithCoords(1, 20, 1, 1, 'p', 'own')
  firstIndexer.onSessionEvent({ id: 'B' }, liveOwn)
  await firstLedger.flush()
  assert.equal(firstLedger.getCursor('B')?.lastSeq, 1)
  assert.equal(firstLedger.getCursor('B')?.lastModel, 'own')
  assert.equal(firstLedger.getCursor('B')?.replacement?.model, 'own')
  await firstLedger.dispose()

  const ledger = await createLedger(store)
  const source = new FakeForkSource([
    {
      id: 'B',
      isSeeded: true,
      inheritedEventCount: 1,
      events: [usageEventWithCoords(0, 10, 1, 1, 'p', 'm'), liveOwn],
    },
  ])
  await new UsageIndexer({ ledger }).scanHistory(source.asSource())
  await ledger.flush()

  assert.deepEqual(ledgerTotals(ledger), { input: 30, requests: 2 })
  const cursor = ledger.getCursor('B')
  assert.equal(cursor?.lastSeq, 1)
  assert.equal(cursor?.lastProvider, 'p')
  assert.equal(cursor?.lastModel, 'own')
  assert.equal(cursor?.replacement?.model, 'own')
  assert.equal(cursor?.replacement?.usage.inputTokens, 20)
  assert.equal(ledger.getBucket(HOUR_10, 'p', 'own')?.inputTokens, 20)
  assert.equal(ledger.getBucket(HOUR_10, 'p', 'm')?.inputTokens, 10)
  await ledger.dispose()
})

test('sibling own events with the same time and usage but different models are both counted', async () => {
  const ledger = await createLedger()
  const shared = usageEvent(0, 10, 'p', 'base')
  const source = new FakeForkSource([
    {
      id: 'B',
      isSeeded: true,
      inheritedEventCount: 1,
      events: [shared, usageEvent(1, 20, 'p', 'm1')],
    },
    {
      id: 'C',
      isSeeded: true,
      inheritedEventCount: 1,
      events: [shared, usageEvent(1, 20, 'p', 'm2')],
    },
  ])
  await new UsageIndexer({ ledger }).scanHistory(source.asSource())
  await ledger.flush()

  assert.deepEqual(ledgerTotals(ledger), { input: 10 + 20 + 20, requests: 3 })
  assert.equal(ledger.getBucket(HOUR_10, 'p', 'm1')?.inputTokens, 20)
  assert.equal(ledger.getBucket(HOUR_10, 'p', 'm2')?.inputTokens, 20)
  await ledger.dispose()
})

test('isolated older prefix replay keeps its own route and replacement slot', async () => {
  const store = new MemoryLedgerStore()
  const firstLedger = await createLedger(store)
  const firstIndexer = new UsageIndexer({ ledger: firstLedger })
  await firstIndexer.scanHistory(new FakeForkSource([]).asSource())

  const liveOwn = usageEventWithCoords(3, 20, 2, 1, 'p', 'own')
  firstIndexer.onSessionEvent({ id: 'B' }, liveOwn)
  await firstLedger.flush()
  assert.equal(firstLedger.getCursor('B')?.lastSeq, 3)
  assert.equal(firstLedger.getCursor('B')?.lastModel, 'own')
  assert.equal(firstLedger.getCursor('B')?.replacement?.model, 'own')
  await firstLedger.dispose()

  const ledger = await createLedger(store)
  const source = new FakeForkSource([
    {
      id: 'B',
      isSeeded: true,
      inheritedEventCount: 3,
      events: [
        usageEvent(0, 10, 'p', 'm'),
        attemptEvent(1, 5, 1, 1),
        attemptEvent(2, 7, 1, 1),
        liveOwn,
      ],
    },
  ])
  await new UsageIndexer({ ledger }).scanHistory(source.asSource())
  await ledger.flush()

  assert.deepEqual(ledgerTotals(ledger), { input: 10 + 7 + 20, requests: 3 })
  const inherited = ledger.getBucket(HOUR_10, 'p', 'm')
  assert.equal(inherited?.inputTokens, 17)
  assert.equal(inherited?.requests, 2)
  const own = ledger.getBucket(HOUR_10, 'p', 'own')
  assert.equal(own?.inputTokens, 20)
  assert.equal(own?.requests, 1)
  const cursor = ledger.getCursor('B')
  assert.equal(cursor?.lastSeq, 3)
  assert.equal(cursor?.lastModel, 'own')
  assert.equal(cursor?.replacement?.model, 'own')
  assert.equal(cursor?.replacement?.turn, 2)
  assert.equal(cursor?.replacement?.step, 1)
  assert.equal(cursor?.replacement?.usage.inputTokens, 20)
  await ledger.dispose()
})

test('retry inside the isolated prefix closes only the temporary prefix slot', async () => {
  const store = new MemoryLedgerStore()
  const firstLedger = await createLedger(store)
  const firstIndexer = new UsageIndexer({ ledger: firstLedger })
  await firstIndexer.scanHistory(new FakeForkSource([]).asSource())

  const liveOwn = usageEventWithCoords(4, 20, 2, 1, 'p', 'own')
  firstIndexer.onSessionEvent({ id: 'B' }, liveOwn)
  await firstLedger.flush()
  assert.equal(firstLedger.getCursor('B')?.replacement?.model, 'own')
  await firstLedger.dispose()

  const ledger = await createLedger(store)
  const source = new FakeForkSource([
    {
      id: 'B',
      isSeeded: true,
      inheritedEventCount: 4,
      events: [
        usageEvent(0, 10, 'p', 'm'),
        attemptEvent(1, 5, 1, 1),
        retryEvent(2, 1, 1),
        attemptEvent(3, 7, 1, 1),
        liveOwn,
      ],
    },
  ])
  await new UsageIndexer({ ledger }).scanHistory(source.asSource())
  await ledger.flush()

  assert.deepEqual(ledgerTotals(ledger), { input: 10 + 5 + 7 + 20, requests: 4 })
  const inherited = ledger.getBucket(HOUR_10, 'p', 'm')
  assert.equal(inherited?.inputTokens, 22)
  assert.equal(inherited?.requests, 3)
  const own = ledger.getBucket(HOUR_10, 'p', 'own')
  assert.equal(own?.inputTokens, 20)
  assert.equal(own?.requests, 1)
  const cursor = ledger.getCursor('B')
  assert.equal(cursor?.lastSeq, 4)
  assert.equal(cursor?.lastModel, 'own')
  assert.equal(cursor?.replacement?.model, 'own')
  assert.equal(cursor?.replacement?.usage.inputTokens, 20)
  await ledger.dispose()
})
