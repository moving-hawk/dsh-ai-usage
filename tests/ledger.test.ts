import test from 'node:test'
import assert from 'node:assert/strict'
import {
  HOUR_MS,
  MemoryLedgerStore,
  UsageLedger,
  hourBucketKey,
} from '../src/host/ledger.ts'
import {
  UsageIndexer,
  extractUsageFromSessionEvent,
  type HistorySource,
} from '../src/host/indexer.ts'

const HOUR_10 = Date.UTC(2025, 0, 1, 10, 0, 0)
const HOUR_11 = Date.UTC(2025, 0, 1, 11, 0, 0)

function usage(overrides: Record<string, number> = {}) {
  return {
    inputTokens: 100,
    outputTokens: 50,
    cacheReadTokens: 20,
    cacheWriteTokens: 10,
    reasoningTokens: 5,
    ...overrides,
  }
}

test('records one event into a UTC hour bucket with a request count', async () => {
  const store = new MemoryLedgerStore()
  const ledger = await UsageLedger.create(store, { now: () => 1_000 })
  const result = await ledger.recordEvent({
    sessionId: 's1',
    seq: 1,
    time: HOUR_10 + 17 * 60_000,
    provider: 'openai',
    model: 'gpt-4o',
    usage: usage(),
  })
  assert.equal(result.recorded, true)
  assert.equal(result.bucketKey, hourBucketKey(HOUR_10, 'openai', 'gpt-4o'))
  assert.deepEqual(result.bucket, {
    hourEpochMs: HOUR_10,
    provider: 'openai',
    model: 'gpt-4o',
    inputTokens: 100,
    outputTokens: 50,
    cacheReadTokens: 20,
    cacheWriteTokens: 10,
    reasoningTokens: 5,
    requests: 1,
    updatedAt: 1_000,
  })
  assert.equal(result.cursor?.lastSeq, 1)
  assert.equal(result.cursor?.lastProvider, 'openai')
  assert.equal(result.cursor?.lastModel, 'gpt-4o')
  assert.equal(ledger.bucketCount, 1)
  await ledger.flush()
})

test('(sessionId, seq) is idempotent and does not double count', async () => {
  const store = new MemoryLedgerStore()
  const ledger = await UsageLedger.create(store)
  const event = {
    sessionId: 's1',
    seq: 1,
    time: HOUR_10,
    provider: 'openai',
    model: 'gpt-4o',
    usage: usage(),
  }
  const first = await ledger.recordEvent(event)
  const duplicate = await ledger.recordEvent(event)
  const stale = await ledger.recordEvent({ ...event, seq: 0 })
  assert.equal(first.recorded, true)
  assert.equal(duplicate.recorded, false)
  assert.equal(stale.recorded, false)
  const bucket = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(bucket?.requests, 1)
  assert.equal(bucket?.inputTokens, 100)
  await ledger.flush()
})

test('consecutive events accumulate across hours and reuse cursor route', async () => {
  const store = new MemoryLedgerStore()
  const ledger = await UsageLedger.create(store)
  await ledger.recordEvent({
    sessionId: 's1',
    seq: 1,
    time: HOUR_10,
    provider: 'anthropic',
    model: 'claude-sonnet-4',
    usage: usage(),
  })
  // assistant/attempt has no provider/model: the cursor route fills them in.
  const second = await ledger.recordEvent({
    sessionId: 's1',
    seq: 2,
    time: HOUR_10 + 5 * 60_000,
    usage: usage({ inputTokens: 40, outputTokens: 10 }),
  })
  assert.equal(second.recorded, true)
  assert.equal(second.bucket?.provider, 'anthropic')
  assert.equal(second.bucket?.model, 'claude-sonnet-4')
  assert.equal(second.bucket?.inputTokens, 140)
  assert.equal(second.bucket?.outputTokens, 60)
  assert.equal(second.bucket?.requests, 2)

  const third = await ledger.recordEvent({
    sessionId: 's1',
    seq: 3,
    time: HOUR_11 + 60_000,
    provider: 'anthropic',
    model: 'claude-sonnet-4',
    usage: usage({ inputTokens: 7 }),
  })
  assert.equal(third.bucket?.hourEpochMs, HOUR_11)
  assert.equal(ledger.bucketCount, 2)
  assert.equal(ledger.getBucket(HOUR_10, 'anthropic', 'claude-sonnet-4')?.requests, 2)
  assert.equal(ledger.getBucket(HOUR_11, 'anthropic', 'claude-sonnet-4')?.requests, 1)
  await ledger.flush()
})

test('missing route without cursor history falls back to unknown', async () => {
  const ledger = await UsageLedger.create(new MemoryLedgerStore())
  const result = await ledger.recordEvent({
    sessionId: 'fresh',
    seq: 0,
    time: HOUR_10,
    usage: usage(),
  })
  assert.equal(result.bucket?.provider, 'unknown')
  assert.equal(result.bucket?.model, 'unknown')
  await ledger.flush()
})

test('different sessions share one hour bucket', async () => {
  const ledger = await UsageLedger.create(new MemoryLedgerStore())
  await ledger.recordEvent({ sessionId: 's1', seq: 1, time: HOUR_10, provider: 'openai', model: 'gpt-4o', usage: usage() })
  await ledger.recordEvent({ sessionId: 's2', seq: 1, time: HOUR_10 + 10, provider: 'openai', model: 'gpt-4o', usage: usage({ inputTokens: 1 }) })
  assert.equal(ledger.bucketCount, 1)
  const bucket = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(bucket?.requests, 2)
  assert.equal(bucket?.inputTokens, 101)
  await ledger.flush()
})

test('observeRoute fills the cursor without accounting usage', async () => {
  const ledger = await UsageLedger.create(new MemoryLedgerStore())
  await ledger.observeRoute('s1', 'google', 'gemini-2.5-pro')
  const cursor = ledger.getCursor('s1')
  assert.equal(cursor?.lastSeq, -1)
  assert.equal(cursor?.lastProvider, 'google')
  assert.equal(cursor?.lastModel, 'gemini-2.5-pro')
  assert.equal(ledger.bucketCount, 0)

  const result = await ledger.recordEvent({
    sessionId: 's1',
    seq: 4,
    time: HOUR_10,
    usage: usage(),
  })
  assert.equal(result.recorded, true)
  assert.equal(result.bucket?.provider, 'google')
  assert.equal(result.bucket?.model, 'gemini-2.5-pro')
  await ledger.flush()
})

test('reloads persisted buckets and cursors from the same store', async () => {
  const store = new MemoryLedgerStore()
  const first = await UsageLedger.create(store, { now: () => 10 })
  await first.recordEvent({ sessionId: 's1', seq: 1, time: HOUR_10, provider: 'openai', model: 'gpt-4o', usage: usage() })
  await first.flush()

  const second = await UsageLedger.create(store, { now: () => 20 })
  assert.equal(second.bucketCount, 1)
  assert.deepEqual(second.getBucket(HOUR_10, 'openai', 'gpt-4o'), {
    hourEpochMs: HOUR_10,
    provider: 'openai',
    model: 'gpt-4o',
    inputTokens: 100,
    outputTokens: 50,
    cacheReadTokens: 20,
    cacheWriteTokens: 10,
    reasoningTokens: 5,
    requests: 1,
    updatedAt: 10,
  })
  assert.equal(second.getCursor('s1')?.lastSeq, 1)

  // Replaying the same event after reload stays a no-op.
  const replay = await second.recordEvent({
    sessionId: 's1',
    seq: 1,
    time: HOUR_10,
    provider: 'openai',
    model: 'gpt-4o',
    usage: usage(),
  })
  assert.equal(replay.recorded, false)
  assert.equal(second.getBucket(HOUR_10, 'openai', 'gpt-4o')?.requests, 1)
  await second.flush()
})

test('deleting a session does not decrement or remove historical buckets', async () => {
  const sessions = new Map<string, { id: string }>([
    ['s1', { id: 's1' }],
    ['s2', { id: 's2' }],
  ])
  const store = new MemoryLedgerStore()
  const ledger = await UsageLedger.create(store, { now: () => 500 })
  await ledger.recordEvent({ sessionId: 's1', seq: 1, time: HOUR_10, provider: 'openai', model: 'gpt-4o', usage: usage() })
  await ledger.recordEvent({ sessionId: 's2', seq: 1, time: HOUR_10, provider: 'openai', model: 'gpt-4o', usage: usage({ inputTokens: 5 }) })
  await ledger.flush()
  const before = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')

  // Simulate the user deleting session s1's file / record.
  sessions.delete('s1')
  assert.equal(sessions.has('s1'), false)

  // A fresh ledger instance over the same store (as after a restart) still
  // holds every bucket, and an empty history re-scan changes nothing.
  const reloaded = await UsageLedger.create(store)
  assert.deepEqual(reloaded.getBucket(HOUR_10, 'openai', 'gpt-4o'), before)
  assert.equal(reloaded.bucketCount, 1)

  const indexer = new UsageIndexer({ ledger: reloaded })
  const emptyHistory = {
    listSessions: async () => [],
    readSession: async () => {
      throw new Error('no session should be read')
    },
  } as unknown as HistorySource
  await indexer.scanHistory(emptyHistory)
  assert.deepEqual(reloaded.getBucket(HOUR_10, 'openai', 'gpt-4o'), before)
  assert.equal(reloaded.bucketCount, 1)
  assert.equal(indexer.status.ready, true)
  await reloaded.flush()
})

test('concurrent recordEvent calls keep both events in order', async () => {
  const ledger = await UsageLedger.create(new MemoryLedgerStore())
  const first = ledger.recordEvent({ sessionId: 's1', seq: 2, time: HOUR_10, provider: 'openai', model: 'gpt-4o', usage: usage() })
  const second = ledger.recordEvent({ sessionId: 's1', seq: 3, time: HOUR_10, provider: 'openai', model: 'gpt-4o', usage: usage({ inputTokens: 1 }) })
  const [a, b] = await Promise.all([first, second])
  assert.equal(a.recorded, true)
  assert.equal(b.recorded, true)
  const bucket = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(bucket?.requests, 2)
  assert.equal(bucket?.inputTokens, 101)
  await ledger.flush()
})

test('invalid token counts are clamped and an event always counts once', async () => {
  const ledger = await UsageLedger.create(new MemoryLedgerStore())
  const result = await ledger.recordEvent({
    sessionId: 's1',
    seq: 1,
    time: HOUR_10,
    provider: '  ',
    model: '  ',
    usage: { inputTokens: -5, outputTokens: Number.NaN, cacheReadTokens: 10 },
  })
  assert.equal(result.recorded, true)
  assert.equal(result.bucket?.inputTokens, 0)
  assert.equal(result.bucket?.outputTokens, 0)
  assert.equal(result.bucket?.cacheReadTokens, 10)
  assert.equal(result.bucket?.requests, 1)
  assert.equal(HOUR_MS, 3_600_000)
  await ledger.flush()
})

test('extractUsageFromSessionEvent reads message usage, stream fallback, and attempt usage', () => {
  const messageEvent = {
    type: 'assistant/message',
    seq: 1,
    time: HOUR_10,
    data: {
      message: { source: { provider: 'openai', model: 'gpt-4o' } },
      usage: { inputTokens: 10, outputTokens: 5, cacheReadTokens: 2 },
      stream: [
        { type: 'chunk', time: HOUR_10, chunk: { type: 'usage', usage: { inputTokens: 999, outputTokens: 999 } } },
      ],
    },
  }
  const extracted = extractUsageFromSessionEvent(messageEvent)
  assert.deepEqual(extracted, {
    kind: 'message',
    provider: 'openai',
    model: 'gpt-4o',
    usage: { inputTokens: 10, outputTokens: 5, cacheReadTokens: 2 },
  })

  const streamFallback = extractUsageFromSessionEvent({
    type: 'assistant/message',
    seq: 2,
    time: HOUR_10,
    data: {
      message: { source: { provider: 'anthropic', model: 'claude-sonnet-4' } },
      stream: [
        { type: 'chunk', time: HOUR_10, chunk: { type: 'usage', usage: { inputTokens: 1, outputTokens: 1 } } },
        { type: 'chunk', time: HOUR_10 + 1, chunk: { type: 'usage', usage: { inputTokens: 20, outputTokens: 7 } } },
        { type: 'chunk', time: HOUR_10 + 2, chunk: { type: 'finish', reason: 'stop' } },
      ],
    },
  })
  assert.deepEqual(streamFallback, {
    kind: 'message',
    provider: 'anthropic',
    model: 'claude-sonnet-4',
    usage: { inputTokens: 20, outputTokens: 7 },
  })

  const attempt = extractUsageFromSessionEvent({
    type: 'assistant/attempt',
    seq: 3,
    time: HOUR_10,
    data: {
      stream: [
        { type: 'chunk', time: HOUR_10, chunk: { type: 'usage', usage: { inputTokens: 30, outputTokens: 4 } } },
      ],
    },
  })
  assert.deepEqual(attempt, { kind: 'attempt', usage: { inputTokens: 30, outputTokens: 4 } })

  assert.equal(extractUsageFromSessionEvent({ type: 'user/message', seq: 0, time: 0, data: {} }), undefined)
  assert.equal(extractUsageFromSessionEvent({ type: 'assistant/attempt', seq: 4, time: 0, data: { stream: [] } }), undefined)
})

test('live onSessionEvent accounts message and attempt events once', async () => {
  const ledger = await UsageLedger.create(new MemoryLedgerStore())
  const errors: unknown[] = []
  const indexer = new UsageIndexer({ ledger, onError: (error) => errors.push(error) })

  indexer.onSessionEvent({ id: 's1' }, {
    type: 'assistant/message',
    seq: 1,
    time: HOUR_10 + 60_000,
    data: {
      message: { source: { provider: 'openai', model: 'gpt-4o' } },
      usage: { inputTokens: 100, outputTokens: 50 },
      stream: [],
    },
  })
  // Attempt carries usage but no route: the cursor route from the message applies.
  indexer.onSessionEvent({ id: 's1' }, {
    type: 'assistant/attempt',
    seq: 2,
    time: HOUR_10 + 120_000,
    data: {
      stream: [
        { type: 'chunk', time: HOUR_10, chunk: { type: 'usage', usage: { inputTokens: 10, outputTokens: 2 } } },
      ],
    },
  })
  // Duplicate delivery of the same seq is ignored.
  indexer.onSessionEvent({ id: 's1' }, {
    type: 'assistant/message',
    seq: 1,
    time: HOUR_10 + 60_000,
    data: {
      message: { source: { provider: 'openai', model: 'gpt-4o' } },
      usage: { inputTokens: 100, outputTokens: 50 },
      stream: [],
    },
  })
  await ledger.flush()
  assert.deepEqual(errors, [])
  const bucket = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(bucket?.requests, 2)
  assert.equal(bucket?.inputTokens, 110)
  assert.equal(bucket?.outputTokens, 52)
  assert.equal(ledger.bucketCount, 1)
  assert.equal(indexer.status.bucketCount, 1)
  assert.equal(indexer.status.lastEventAt, HOUR_10 + 120_000)
})
