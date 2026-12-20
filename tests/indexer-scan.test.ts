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
  records: FakeRecord[]
  sessions: Map<string, SessionEventLike[]>

  constructor(records: FakeRecord[], sessions: Map<string, SessionEventLike[]>) {
    this.records = records
    this.sessions = sessions
  }

  async listSessions(_signal?: AbortSignal): Promise<unknown> {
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
  fail = false
  snapshots: FakeSnapshot[]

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

  asSource(): SessionPersistenceSource {
    return this as unknown as SessionPersistenceSource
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
