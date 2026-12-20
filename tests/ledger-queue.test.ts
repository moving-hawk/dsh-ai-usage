import test from 'node:test'
import assert from 'node:assert/strict'
import {
  MemoryLedgerStore,
  UsageLedger,
  hourBucketKey,
  type LedgerSnapshot,
  type LedgerStore,
  type PendingLedgerBatch,
  type UsageLedgerEvent,
} from '../src/host/ledger.ts'
import type { HourBucket, SessionCursor } from '../src/shared/types.ts'

const HOUR_10 = Date.UTC(2025, 0, 1, 10, 0, 0)
const HOUR_11 = Date.UTC(2025, 0, 1, 11, 0, 0)

function usage(inputTokens = 100): UsageLedgerEvent['usage'] {
  return { inputTokens, outputTokens: 50, cacheReadTokens: 20, cacheWriteTokens: 10, reasoningTokens: 5 }
}

function event(
  sessionId: string,
  seq: number,
  overrides: Partial<UsageLedgerEvent> = {},
): UsageLedgerEvent {
  return {
    sessionId,
    seq,
    time: HOUR_10,
    provider: 'openai',
    model: 'gpt-4o',
    usage: usage(),
    ...overrides,
  }
}

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve: (() => void) | undefined
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve: () => resolve?.() }
}

interface WriteOp {
  kind: 'bucket' | 'cursor'
  key: string
}

/** Ledger store that records every durable write and supports failure/gating hooks. */
class RecordingStore implements LedgerStore {
  readonly memory = new MemoryLedgerStore()
  readonly ops: WriteOp[] = []
  readonly log: string[] = []
  readonly pendingLogs: PendingLedgerBatch[] = []
  bucketAttempts = 0
  cursorAttempts = 0
  failBucket = 0
  failCursor = 0
  failCursorAt = 0
  failPendingBatch = 0
  failClearPendingBatch = 0
  pendingBatchWrites = 0
  pendingBatchClears = 0
  onPutBucket: ((bucket: HourBucket) => Promise<void> | void) | undefined
  onPutCursor: ((cursor: SessionCursor) => Promise<void> | void) | undefined

  load(): Promise<LedgerSnapshot> {
    return this.memory.load()
  }

  readPendingBatch(): PendingLedgerBatch | undefined {
    return this.memory.readPendingBatch()
  }

  async putPendingBatch(batch: PendingLedgerBatch): Promise<void> {
    this.pendingBatchWrites += 1
    this.log.push('putPendingBatch')
    this.pendingLogs.push(structuredClone(batch))
    if (this.failPendingBatch > 0) {
      this.failPendingBatch -= 1
      throw new Error('batch log write failed')
    }
    await this.memory.putPendingBatch(batch)
  }

  async clearPendingBatch(): Promise<void> {
    this.pendingBatchClears += 1
    this.log.push('clearPendingBatch')
    if (this.failClearPendingBatch > 0) {
      this.failClearPendingBatch -= 1
      throw new Error('batch log clear failed')
    }
    await this.memory.clearPendingBatch()
  }

  async putBucket(bucket: HourBucket): Promise<void> {
    this.bucketAttempts += 1
    this.ops.push({ kind: 'bucket', key: hourBucketKey(bucket.hourEpochMs, bucket.provider, bucket.model) })
    this.log.push('bucket')
    await this.onPutBucket?.(bucket)
    if (this.failBucket > 0) {
      this.failBucket -= 1
      throw new Error('bucket write failed')
    }
    await this.memory.putBucket(bucket)
  }

  async putCursor(cursor: SessionCursor): Promise<void> {
    this.cursorAttempts += 1
    this.ops.push({ kind: 'cursor', key: cursor.sessionId })
    this.log.push('cursor')
    await this.onPutCursor?.(cursor)
    if (this.failCursor > 0 || this.failCursorAt === this.cursorAttempts) {
      if (this.failCursor > 0) this.failCursor -= 1
      throw new Error('cursor write failed')
    }
    await this.memory.putCursor(cursor)
  }
}

test('coalesces a synchronous burst into one write per dirty key, buckets before cursors', async () => {
  const store = new RecordingStore()
  const ledger = await UsageLedger.create(store)
  const first = ledger.recordEvent(event('s1', 1, { usage: usage(10) }))
  const second = ledger.recordEvent(event('s1', 2, { usage: usage(20) }))
  const third = ledger.recordEvent(event('s2', 1, { usage: usage(30) }))
  const fourth = ledger.recordEvent(event('s1', 3, { time: HOUR_11, usage: usage(40) }))

  // Writes are coalesced until the microtask drains them; nothing is written synchronously.
  assert.equal(store.bucketAttempts, 0)
  assert.equal(store.cursorAttempts, 0)
  assert.equal(ledger.pendingWrites, 4)

  const results = await Promise.all([first, second, third, fourth])
  assert.deepEqual(results.map(result => result.recorded), [true, true, true, true])

  // Two unique buckets and two unique cursors were written exactly once each.
  assert.equal(store.bucketAttempts, 2)
  assert.equal(store.cursorAttempts, 2)
  assert.deepEqual(store.ops.map(op => op.kind), ['bucket', 'bucket', 'cursor', 'cursor'])
  assert.equal(ledger.pendingWrites, 0)

  const snapshot = await store.load()
  const hour10 = snapshot.buckets.find(bucket => bucket.hourEpochMs === HOUR_10)
  const hour11 = snapshot.buckets.find(bucket => bucket.hourEpochMs === HOUR_11)
  assert.equal(hour10?.requests, 3)
  assert.equal(hour10?.inputTokens, 60)
  assert.equal(hour11?.requests, 1)
  assert.equal(hour11?.inputTokens, 40)
  assert.equal(snapshot.cursors.find(cursor => cursor.sessionId === 's1')?.lastSeq, 3)
  assert.equal(snapshot.cursors.find(cursor => cursor.sessionId === 's2')?.lastSeq, 1)
})

test('live increments drain promptly through the microtask queue without flush or a debounce timer', async () => {
  const store = new RecordingStore()
  const ledger = await UsageLedger.create(store)
  const result = await ledger.recordEvent(event('s1', 1))
  assert.equal(result.recorded, true)
  assert.equal(store.bucketAttempts, 1)
  assert.equal(store.cursorAttempts, 1)
  const snapshot = await store.load()
  assert.equal(snapshot.buckets.length, 1)
  assert.equal(snapshot.cursors.length, 1)
})

test('events arriving during an in-flight write form the next coalesced pass with latest values', async () => {
  const gate = deferred()
  const started = deferred()
  const store = new RecordingStore()
  store.onPutBucket = async () => {
    started.resolve()
    await gate.promise
  }
  const ledger = await UsageLedger.create(store)
  const first = ledger.recordEvent(event('s1', 1, { usage: usage(10) }))
  await started.promise

  const second = ledger.recordEvent(event('s1', 2, { usage: usage(20) }))
  const third = ledger.recordEvent(event('s1', 3, { time: HOUR_11, usage: usage(30) }))
  assert.equal(store.bucketAttempts, 1)
  const flushed = ledger.flush()
  gate.resolve()
  await Promise.all([first, second, third, flushed])

  assert.equal(store.bucketAttempts, 3)
  assert.equal(store.cursorAttempts, 2)
  assert.deepEqual(
    store.ops.map(op => op.kind),
    ['bucket', 'cursor', 'bucket', 'bucket', 'cursor'],
  )
  const snapshot = await store.load()
  const hour10 = snapshot.buckets.find(bucket => bucket.hourEpochMs === HOUR_10)
  const hour11 = snapshot.buckets.find(bucket => bucket.hourEpochMs === HOUR_11)
  assert.equal(hour10?.requests, 2)
  assert.equal(hour10?.inputTokens, 30)
  assert.equal(hour11?.requests, 1)
  assert.equal(snapshot.cursors.find(cursor => cursor.sessionId === 's1')?.lastSeq, 3)
})

test('failed bucket write retains bucket and cursor for retry and never writes cursors first', async () => {
  const store = new RecordingStore()
  const errors: unknown[] = []
  store.failBucket = 1
  const ledger = await UsageLedger.create(store, { onError: (error) => errors.push(error) })

  await assert.rejects(ledger.recordEvent(event('s1', 1)), /bucket write failed/u)
  assert.equal(store.bucketAttempts, 1)
  assert.equal(store.cursorAttempts, 0)
  assert.equal(errors.length, 1)
  assert.equal(ledger.pendingWrites, 2)
  assert.equal(ledger.bucketCount, 1)
  const mid = await store.load()
  assert.equal(mid.buckets.length, 0)
  assert.equal(mid.cursors.length, 0)

  // flush forces an immediate retry instead of waiting for the background timer.
  await ledger.flush()
  assert.equal(ledger.pendingWrites, 0)
  assert.equal(store.bucketAttempts, 2)
  assert.equal(store.cursorAttempts, 1)
  assert.deepEqual(store.ops.map(op => op.kind), ['bucket', 'bucket', 'cursor'])
  const persisted = await store.load()
  assert.equal(persisted.buckets[0]?.requests, 1)
  assert.equal(persisted.buckets[0]?.inputTokens, 100)
  assert.equal(persisted.cursors[0]?.lastSeq, 1)
})

test('failed cursor write retries without rewriting already durable buckets', async () => {
  const store = new RecordingStore()
  const errors: unknown[] = []
  store.failCursor = 1
  const ledger = await UsageLedger.create(store, { onError: (error) => errors.push(error) })

  await assert.rejects(ledger.recordEvent(event('s1', 1)), /cursor write failed/u)
  assert.equal(store.bucketAttempts, 1)
  assert.equal(store.cursorAttempts, 1)
  assert.equal(errors.length, 1)
  assert.equal(ledger.pendingWrites, 1)
  const mid = await store.load()
  assert.equal(mid.buckets[0]?.requests, 1)
  assert.equal(mid.cursors.length, 0)

  await ledger.flush()
  assert.equal(store.bucketAttempts, 1)
  assert.equal(store.cursorAttempts, 2)
  assert.deepEqual(store.ops.map(op => op.kind), ['bucket', 'cursor', 'cursor'])
  const persisted = await store.load()
  assert.equal(persisted.cursors[0]?.lastSeq, 1)
  assert.equal(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')?.requests, 1)
})

test('dispose flushes the tail batch and rejects new writes afterwards', async () => {
  const store = new RecordingStore()
  const ledger = await UsageLedger.create(store)
  const first = ledger.recordEvent(event('s1', 1, { usage: usage(10) }))
  const second = ledger.recordEvent(event('s1', 2, { usage: usage(20) }))
  await ledger.dispose()
  const results = await Promise.all([first, second])
  assert.deepEqual(results.map(result => result.recorded), [true, true])
  assert.equal(store.bucketAttempts, 1)
  assert.equal(store.cursorAttempts, 1)
  const persisted = await store.load()
  assert.equal(persisted.buckets[0]?.requests, 2)
  assert.equal(persisted.buckets[0]?.inputTokens, 30)
  assert.equal(persisted.cursors[0]?.lastSeq, 2)
  assert.equal(ledger.pendingWrites, 0)

  await ledger.dispose()
  await assert.rejects(ledger.recordEvent(event('s1', 3)), /disposed/u)
  assert.equal(store.ops.length, 2)
})

test('dispose waits for an in-flight write and drains events recorded during it', async () => {
  const gate = deferred()
  const started = deferred()
  const store = new RecordingStore()
  store.onPutBucket = async () => {
    started.resolve()
    await gate.promise
  }
  const ledger = await UsageLedger.create(store)
  const first = ledger.recordEvent(event('s1', 1, { usage: usage(10) }))
  await started.promise
  const second = ledger.recordEvent(event('s1', 2, { time: HOUR_11, usage: usage(20) }))
  const disposing = ledger.dispose()
  let disposedDone = false
  void disposing.then(() => {
    disposedDone = true
  })
  await Promise.resolve()
  assert.equal(disposedDone, false)
  gate.resolve()
  await Promise.all([disposing, first, second])
  assert.equal(disposedDone, true)
  assert.equal(ledger.pendingWrites, 0)
  const snapshot = await store.load()
  assert.equal(snapshot.buckets.length, 2)
  assert.equal(snapshot.buckets.find(bucket => bucket.hourEpochMs === HOUR_10)?.inputTokens, 10)
  assert.equal(snapshot.buckets.find(bucket => bucket.hourEpochMs === HOUR_11)?.inputTokens, 20)
  assert.equal(snapshot.cursors[0]?.lastSeq, 2)
})

test('replaying already accounted events issues no writes after reload', async () => {
  const store = new RecordingStore()
  const first = await UsageLedger.create(store)
  await Promise.all([
    first.recordEvent(event('s1', 1, { usage: usage(10) })),
    first.recordEvent(event('s1', 2, { usage: usage(20) })),
  ])
  const writesBefore = store.ops.length
  assert.equal(writesBefore, 2)

  const replayedLedger = await UsageLedger.create(store)
  const replayed = await Promise.all([
    replayedLedger.recordEvent(event('s1', 1, { usage: usage(10) })),
    replayedLedger.recordEvent(event('s1', 2, { usage: usage(20) })),
    replayedLedger.observeRoute('s1', 'openai', 'gpt-4o'),
  ])
  assert.equal(replayed[0]?.recorded, false)
  assert.equal(replayed[1]?.recorded, false)
  assert.equal(store.ops.length, writesBefore)
  const snapshot = await store.load()
  assert.equal(snapshot.buckets[0]?.requests, 2)
  assert.equal(snapshot.buckets[0]?.inputTokens, 30)
  assert.equal(snapshot.cursors[0]?.lastSeq, 2)
})

test('persists an absolute batch log before rows and clears it only after every row is durable', async () => {
  const store = new RecordingStore()
  const ledger = await UsageLedger.create(store)
  const results = await Promise.all([
    ledger.recordEvent(event('a', 1, { usage: usage(10) })),
    ledger.recordEvent(event('b', 1, { usage: usage(10) })),
    ledger.recordEvent(event('c', 1, { usage: usage(10) })),
  ])
  assert.deepEqual(results.map(result => result.recorded), [true, true, true])
  assert.deepEqual(
    store.log,
    ['putPendingBatch', 'bucket', 'cursor', 'cursor', 'cursor', 'clearPendingBatch'],
  )
  assert.equal(store.pendingBatchWrites, 1)
  assert.equal(store.pendingBatchClears, 1)
  assert.equal(store.readPendingBatch(), undefined)
  assert.equal(store.pendingLogs.length, 1)
  const logged = store.pendingLogs[0] as NonNullable<typeof store.pendingLogs[0]>
  assert.equal(logged.buckets.length, 1)
  assert.equal(logged.buckets[0]?.requests, 3)
  assert.equal(logged.buckets[0]?.inputTokens, 30)
  assert.equal(logged.cursors.length, 3)
  assert.deepEqual(
    logged.cursors.map(cursor => [cursor.sessionId, cursor.lastSeq]),
    [['a', 1], ['b', 1], ['c', 1]],
  )
})

test('new events queue while a failed batch log is unfinished and never overwrite it', async () => {
  const store = new RecordingStore()
  const ledger = await UsageLedger.create(store)
  store.failCursor = 1
  await assert.rejects(ledger.recordEvent(event('s1', 1, { usage: usage(10) })), /cursor write failed/u)
  assert.equal(store.pendingBatchWrites, 1)
  assert.equal(store.pendingBatchClears, 0)
  assert.equal(store.readPendingBatch()?.cursors[0]?.lastSeq, 1)

  // A new event is queued, not folded into a replacement log while the old one is unfinished.
  const queued = ledger.recordEvent(event('s1', 2, { time: HOUR_11, usage: usage(20) }))
  assert.equal(store.pendingBatchWrites, 1)
  assert.equal(store.pendingLogs[0]?.cursors.length, 1)
  assert.equal(store.pendingLogs[0]?.buckets[0]?.hourEpochMs, HOUR_10)

  await ledger.flush()
  await queued
  assert.deepEqual(store.log, [
    'putPendingBatch',
    'bucket',
    'cursor',
    'cursor',
    'clearPendingBatch',
    'putPendingBatch',
    'bucket',
    'cursor',
    'clearPendingBatch',
  ])
  assert.equal(store.pendingBatchWrites, 2)
  assert.equal(store.pendingBatchClears, 2)
  assert.equal(store.pendingLogs[0]?.buckets[0]?.hourEpochMs, HOUR_10)
  assert.equal(store.pendingLogs[1]?.buckets[0]?.hourEpochMs, HOUR_11)
  assert.equal(store.pendingLogs[1]?.cursors[0]?.lastSeq, 2)
  const snapshot = await store.load()
  assert.equal(snapshot.buckets.find(bucket => bucket.hourEpochMs === HOUR_10)?.requests, 1)
  assert.equal(snapshot.buckets.find(bucket => bucket.hourEpochMs === HOUR_11)?.requests, 1)
  assert.equal(snapshot.cursors[0]?.lastSeq, 2)
})

test('partial bucket/cursor failure recovers on restart without double counting replays', async () => {
  const store = new RecordingStore()
  const ledger = await UsageLedger.create(store)
  store.failCursorAt = 2 // bucket and the first cursor succeed; the second cursor fails.
  const events = ['a', 'b', 'c'].map(id => event(id, 1, { usage: usage(10) }))
  const settled = await Promise.allSettled(events.map(item => ledger.recordEvent(item)))
  assert.ok(settled.every(result => result.status === 'rejected'))
  assert.equal(store.bucketAttempts, 1)
  assert.equal(store.cursorAttempts, 2)
  assert.equal(store.pendingBatchWrites, 1)
  assert.equal(store.pendingBatchClears, 0)
  const logged = store.readPendingBatch()
  assert.equal(logged?.buckets.length, 1)
  assert.equal(logged?.buckets[0]?.requests, 3)
  assert.equal(logged?.buckets[0]?.inputTokens, 30)
  assert.equal(logged?.cursors.length, 3)
  const partial = await store.load()
  assert.equal(partial.buckets[0]?.requests, 3)
  assert.equal(partial.cursors.length, 1)

  // dispose while cursor writes keep failing: the unfinished log stays durable.
  store.failCursor = 5
  await assert.rejects(ledger.dispose(), /cursor write failed/u)
  assert.notEqual(store.readPendingBatch(), undefined)
  assert.equal(store.readPendingBatch()?.cursors.length, 3)

  // Restart: recovery completes the logged snapshot idempotently; replays are ignored.
  store.failCursor = 0
  store.failCursorAt = 0
  const restarted = await UsageLedger.create(store)
  assert.equal(store.readPendingBatch(), undefined)
  const recovered = await store.load()
  assert.equal(recovered.buckets[0]?.requests, 3)
  assert.equal(recovered.buckets[0]?.inputTokens, 30)
  assert.equal(recovered.cursors.length, 3)
  assert.deepEqual(
    recovered.cursors.map(cursor => [cursor.sessionId, cursor.lastSeq]).sort(),
    [['a', 1], ['b', 1], ['c', 1]],
  )

  const writesAfterRecovery = store.log.length
  const replays = await Promise.all(events.map(item => restarted.recordEvent(item)))
  assert.deepEqual(replays.map(result => result.recorded), [false, false, false])
  assert.equal(store.log.length, writesAfterRecovery)
  const final = await store.load()
  assert.equal(final.buckets[0]?.requests, 3)
  assert.equal(final.buckets[0]?.inputTokens, 30)
  assert.equal(final.cursors.length, 3)
  await restarted.dispose()
})

test('failed log clear retries only the clear, and restart recovers without double counting', async () => {
  const store = new RecordingStore()
  const ledger = await UsageLedger.create(store)
  store.failClearPendingBatch = 1
  await assert.rejects(ledger.recordEvent(event('s1', 1)), /batch log clear failed/u)
  assert.equal(store.bucketAttempts, 1)
  assert.equal(store.cursorAttempts, 1)
  assert.equal(ledger.pendingWrites, 1)
  assert.notEqual(store.readPendingBatch(), undefined)
  const afterRows = await store.load()
  assert.equal(afterRows.buckets[0]?.requests, 1)
  assert.equal(afterRows.cursors[0]?.lastSeq, 1)

  await ledger.flush()
  assert.equal(store.bucketAttempts, 1)
  assert.equal(store.cursorAttempts, 1)
  assert.equal(store.pendingBatchClears, 2)
  assert.equal(store.readPendingBatch(), undefined)
  assert.equal(ledger.pendingWrites, 0)
  assert.equal(store.log.at(-1), 'clearPendingBatch')

  // Restart variant: rows are durable but the log could not be cleared.
  const store2 = new RecordingStore()
  const ledger2 = await UsageLedger.create(store2)
  store2.failClearPendingBatch = 2
  await assert.rejects(ledger2.recordEvent(event('s1', 1)), /batch log clear failed/u)
  await assert.rejects(ledger2.dispose(), /batch log clear failed/u)
  assert.notEqual(store2.readPendingBatch(), undefined)
  store2.failClearPendingBatch = 0
  const restarted = await UsageLedger.create(store2)
  assert.equal(store2.readPendingBatch(), undefined)
  const replay = await restarted.recordEvent(event('s1', 1))
  assert.equal(replay.recorded, false)
  const final = await store2.load()
  assert.equal(final.buckets[0]?.requests, 1)
  assert.equal(final.buckets[0]?.inputTokens, 100)
  assert.equal(final.cursors[0]?.lastSeq, 1)
  await restarted.dispose()
})

test('failed batch log write keeps rows queued and retries without data loss', async () => {
  const store = new RecordingStore()
  const ledger = await UsageLedger.create(store)
  store.failPendingBatch = 1
  await assert.rejects(ledger.recordEvent(event('s1', 1)), /batch log write failed/u)
  assert.equal(store.bucketAttempts, 0)
  assert.equal(store.cursorAttempts, 0)
  assert.equal(store.pendingBatchWrites, 1)
  assert.equal(ledger.pendingWrites, 2)
  assert.equal(store.readPendingBatch(), undefined)

  await ledger.flush()
  assert.equal(store.pendingBatchWrites, 2)
  assert.equal(store.bucketAttempts, 1)
  assert.equal(store.cursorAttempts, 1)
  assert.equal(store.readPendingBatch(), undefined)
  const final = await store.load()
  assert.equal(final.buckets[0]?.requests, 1)
  assert.equal(final.buckets[0]?.inputTokens, 100)
  assert.equal(final.cursors[0]?.lastSeq, 1)
})

test('MemoryLedgerStore recovers three-session replay after failed cursor writes (30/3 stays 30/3)', async () => {
  const store = new MemoryLedgerStore()
  const realPutCursor = store.putCursor.bind(store)
  let failing = true
  store.putCursor = async (cursor: SessionCursor): Promise<void> => {
    if (failing) throw new Error('cursor IO')
    await realPutCursor(cursor)
  }
  const ledger = await UsageLedger.create(store)
  const events = ['a', 'b', 'c'].map(id => event(id, 1, { usage: usage(10) }))
  const settled = await Promise.allSettled(events.map(item => ledger.recordEvent(item)))
  assert.ok(settled.every(result => result.status === 'rejected'))
  await assert.rejects(ledger.dispose(), /cursor IO/u)

  // The unfinished log carries the absolute bucket/cursor snapshot: 30/3 and three cursors.
  const pending = store.readPendingBatch()
  assert.equal(pending?.buckets.length, 1)
  assert.equal(pending?.buckets[0]?.inputTokens, 30)
  assert.equal(pending?.buckets[0]?.requests, 3)
  assert.equal(pending?.cursors.length, 3)

  failing = false
  const restarted = await UsageLedger.create(store)
  assert.equal(store.readPendingBatch(), undefined)
  const replays = await Promise.all(events.map(item => restarted.recordEvent(item)))
  assert.deepEqual(replays.map(result => result.recorded), [false, false, false])
  assert.equal(restarted.listBuckets()[0]?.inputTokens, 30)
  assert.equal(restarted.listBuckets()[0]?.requests, 3)
  assert.equal(restarted.getCursor('a')?.lastSeq, 1)
  assert.equal(restarted.getCursor('b')?.lastSeq, 1)
  assert.equal(restarted.getCursor('c')?.lastSeq, 1)
})

test('scan watermarks ride the batch log and recover without any usage events', async () => {
  const store = new RecordingStore()
  const ledger = await UsageLedger.create(store)
  await ledger.markSessionScanned('s1', { eventCount: 3, sizeBytes: 128 })
  assert.equal(store.bucketAttempts, 0)
  assert.equal(store.cursorAttempts, 1)
  assert.deepEqual(store.log, ['putPendingBatch', 'cursor', 'clearPendingBatch'])
  assert.equal(store.pendingLogs[0]?.cursors[0]?.scannedEventCount, 3)
  assert.equal(store.pendingLogs[0]?.cursors[0]?.scannedSizeBytes, 128)
  assert.equal(ledger.pendingWrites, 0)
  const reloaded = await UsageLedger.create(store)
  assert.equal(reloaded.getCursor('s1')?.lastSeq, -1)
  assert.equal(reloaded.getCursor('s1')?.scannedEventCount, 3)
  assert.equal(reloaded.getCursor('s1')?.scannedSizeBytes, 128)
  await reloaded.dispose()
  await ledger.dispose()

  const failing = new RecordingStore()
  const errors: unknown[] = []
  failing.failCursor = 1
  const failingLedger = await UsageLedger.create(failing, { onError: error => errors.push(error) })
  await assert.rejects(
    failingLedger.markSessionScanned('s2', { eventCount: 7 }),
    /cursor write failed/u,
  )
  assert.equal(errors.length, 1)
  assert.equal(failing.readPendingBatch()?.cursors[0]?.scannedEventCount, 7)
  failing.failCursor = 1
  await assert.rejects(failingLedger.dispose(), /cursor write failed/u)

  // Restart recovers the logged watermark cursor even though no bucket was written.
  failing.failCursor = 0
  const restarted = await UsageLedger.create(failing)
  assert.equal(failing.readPendingBatch(), undefined)
  assert.equal(restarted.bucketCount, 0)
  assert.equal(restarted.getCursor('s2')?.scannedEventCount, 7)
  await restarted.dispose()
})
