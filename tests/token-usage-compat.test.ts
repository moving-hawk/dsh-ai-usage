import test from 'node:test'
import assert from 'node:assert/strict'
import { MemoryLedgerStore, UsageLedger } from '../src/host/ledger.ts'
import {
  UsageIndexer,
  extractUsageFromSessionEvent,
  streamHasFinish,
  type HistorySource,
  type SessionEventLike,
} from '../src/host/indexer.ts'
import type { SessionCursor } from '../src/shared/types.ts'

const HOUR_10 = Date.UTC(2025, 0, 1, 10, 0, 0)
const USAGE = { inputTokens: 10, outputTokens: 2, cacheReadTokens: 3, cacheWriteTokens: 4, reasoningTokens: 1 }

function usageChunk(time: number, usage: Record<string, number>): Record<string, unknown> {
  return { type: 'chunk', time, chunk: { type: 'usage', usage } }
}

function finishChunk(time: number): Record<string, unknown> {
  return { type: 'chunk', time, chunk: { type: 'finish', reason: { kind: 'stop' } } }
}

function attemptEvent(
  seq: number,
  turn: number,
  step: number,
  usage: Record<string, number>,
  options: { finish?: boolean } = {},
): SessionEventLike {
  const time = HOUR_10 + seq * 1_000
  return {
    type: 'assistant/attempt',
    seq,
    time,
    data: {
      turn,
      step,
      stream: [
        usageChunk(time, usage),
        ...(options.finish === true ? [finishChunk(time + 1)] : []),
      ],
    },
  }
}

function messageEvent(
  seq: number,
  turn: number,
  step: number,
  usage: Record<string, number>,
  provider = 'openai',
  model = 'gpt-4o',
): SessionEventLike {
  const time = HOUR_10 + seq * 1_000
  return {
    type: 'assistant/message',
    seq,
    time,
    data: {
      turn,
      step,
      message: { source: { provider, model } },
      usage,
      stream: [usageChunk(time, usage)],
    },
  }
}

function retryEvent(seq: number, turn: number, step: number): SessionEventLike {
  return {
    type: 'llm/retry-started',
    seq,
    time: HOUR_10 + seq * 1_000,
    data: { retryId: 'retry-1', turn, step, retry: 1 },
  }
}

async function createIndexer(): Promise<{ ledger: UsageLedger; indexer: UsageIndexer }> {
  const ledger = await UsageLedger.create(new MemoryLedgerStore())
  const indexer = new UsageIndexer({ ledger })
  return { ledger, indexer }
}

/** Teach the session cursor route the way a usage-less assistant message does. */
function seedRoute(indexer: UsageIndexer, sessionId: string, provider = 'openai', model = 'gpt-4o'): void {
  indexer.onSessionEvent({ id: sessionId }, {
    type: 'assistant/message',
    seq: 0,
    time: HOUR_10,
    data: { message: { source: { provider, model } }, stream: [] },
  })
}

function ledgerTotals(ledger: UsageLedger): {
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
  reasoningTokens: number
  requests: number
  totalTokens: number
} {
  const totals = {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 0,
    totalTokens: 0,
  }
  for (const bucket of ledger.listBuckets()) {
    totals.inputTokens += bucket.inputTokens
    totals.outputTokens += bucket.outputTokens
    totals.cacheReadTokens += bucket.cacheReadTokens
    totals.cacheWriteTokens += bucket.cacheWriteTokens
    totals.reasoningTokens += bucket.reasoningTokens
    totals.requests += bucket.requests
    totals.totalTokens +=
      bucket.inputTokens + bucket.outputTokens + bucket.cacheReadTokens + bucket.cacheWriteTokens
  }
  return totals
}

function assertLedgerTotals(
  ledger: UsageLedger,
  expected: {
    input: number
    output: number
    cacheRead?: number
    cacheWrite?: number
    reasoning?: number
    requests: number
  },
): void {
  const cacheReadTokens = expected.cacheRead ?? 0
  const cacheWriteTokens = expected.cacheWrite ?? 0
  assert.deepEqual(ledgerTotals(ledger), {
    inputTokens: expected.input,
    outputTokens: expected.output,
    cacheReadTokens,
    cacheWriteTokens,
    reasoningTokens: expected.reasoning ?? 0,
    requests: expected.requests,
    totalTokens: expected.input + expected.output + cacheReadTokens + cacheWriteTokens,
  })
}

function assertUnknownDrained(ledger: UsageLedger): void {
  const bucket = ledger.getBucket(HOUR_10, 'unknown', 'unknown')
  if (bucket === undefined) return
  assert.equal(bucket.inputTokens, 0)
  assert.equal(bucket.outputTokens, 0)
  assert.equal(bucket.cacheReadTokens, 0)
  assert.equal(bucket.cacheWriteTokens, 0)
  assert.equal(bucket.reasoningTokens, 0)
  assert.equal(bucket.requests, 0)
}

test('0.3-style unfinished attempt is replaced by the same-step message', async () => {
  const { ledger, indexer } = await createIndexer()
  const attemptUsage = { inputTokens: 10, outputTokens: 2, cacheReadTokens: 3 }
  const messageUsage = { inputTokens: 14, outputTokens: 5, cacheReadTokens: 8, cacheWriteTokens: 1 }

  // 0.3.0-rc.4 attempts have no finish chunk, though retry events still exist.
  indexer.onSessionEvent({ id: 's1' }, attemptEvent(1, 1, 1, attemptUsage))
  indexer.onSessionEvent({ id: 's1' }, messageEvent(2, 1, 1, messageUsage))
  await ledger.flush()

  const bucket = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(bucket?.inputTokens, 14)
  assert.equal(bucket?.outputTokens, 5)
  assert.equal(bucket?.cacheReadTokens, 8)
  assert.equal(bucket?.cacheWriteTokens, 1)
  assert.equal(bucket?.reasoningTokens, 0)
  assert.equal(bucket?.requests, 1)
  assertUnknownDrained(ledger)
  assertLedgerTotals(ledger, { input: 14, output: 5, cacheRead: 8, cacheWrite: 1, requests: 1 })
})

test('0.3-style standalone interrupted attempt is still accounted', async () => {
  const { ledger, indexer } = await createIndexer()
  // A route-only message teaches the cursor route; an attempt carries none.
  indexer.onSessionEvent({ id: 's1' }, {
    type: 'assistant/message',
    seq: 1,
    time: HOUR_10,
    data: { turn: 1, step: 1, message: { source: { provider: 'openai', model: 'gpt-4o' } }, stream: [] },
  })
  indexer.onSessionEvent({ id: 's1' }, attemptEvent(2, 1, 2, { inputTokens: 7, outputTokens: 3 }))
  await ledger.flush()

  const bucket = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(bucket?.inputTokens, 7)
  assert.equal(bucket?.outputTokens, 3)
  assert.equal(bucket?.requests, 1)
  assertUnknownDrained(ledger)
  assertLedgerTotals(ledger, { input: 7, output: 3, requests: 1 })
})

test('0.4-style finished attempt adds the same-step message instead of being replaced', async () => {
  const { ledger, indexer } = await createIndexer()
  seedRoute(indexer, 's1')
  indexer.onSessionEvent({ id: 's1' }, attemptEvent(1, 1, 1, { inputTokens: 10, outputTokens: 2, cacheReadTokens: 3 }, { finish: true }))
  indexer.onSessionEvent({ id: 's1' }, messageEvent(2, 1, 1, { inputTokens: 4, outputTokens: 5, cacheReadTokens: 1 }))
  await ledger.flush()

  const bucket = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(bucket?.inputTokens, 14)
  assert.equal(bucket?.outputTokens, 7)
  assert.equal(bucket?.cacheReadTokens, 4)
  assert.equal(bucket?.requests, 2)
  assertUnknownDrained(ledger)
  assertLedgerTotals(ledger, { input: 14, output: 7, cacheRead: 4, requests: 2 })
})

test('llm/retry-started closes the replacement slot between attempts and messages', async () => {
  const { ledger, indexer } = await createIndexer()
  seedRoute(indexer, 's1')
  indexer.onSessionEvent({ id: 's1' }, attemptEvent(1, 1, 1, { inputTokens: 10, outputTokens: 2 }))
  indexer.onSessionEvent({ id: 's1' }, retryEvent(2, 1, 1))
  indexer.onSessionEvent({ id: 's1' }, messageEvent(3, 1, 1, { inputTokens: 12, outputTokens: 4 }))
  await ledger.flush()

  const bucket = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(bucket?.inputTokens, 22)
  assert.equal(bucket?.outputTokens, 6)
  assert.equal(bucket?.requests, 2)
  assertUnknownDrained(ledger)
  assertLedgerTotals(ledger, { input: 22, output: 6, requests: 2 })
})

test('retry-started leaves an unfinished attempt before the retry counted when the next sample is replaced', async () => {
  const { ledger, indexer } = await createIndexer()
  seedRoute(indexer, 's1')
  indexer.onSessionEvent({ id: 's1' }, attemptEvent(1, 1, 1, { inputTokens: 10, outputTokens: 2 }))
  indexer.onSessionEvent({ id: 's1' }, retryEvent(2, 1, 1))
  indexer.onSessionEvent({ id: 's1' }, attemptEvent(3, 1, 1, { inputTokens: 12, outputTokens: 4 }))
  indexer.onSessionEvent({ id: 's1' }, messageEvent(4, 1, 1, { inputTokens: 14, outputTokens: 5 }))
  await ledger.flush()

  const bucket = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(bucket?.inputTokens, 24)
  assert.equal(bucket?.outputTokens, 7)
  assert.equal(bucket?.requests, 2)
  assertUnknownDrained(ledger)
  assertLedgerTotals(ledger, { input: 24, output: 7, requests: 2 })
})

test('same-step messages replace each other while another step stays additive', async () => {
  const { ledger, indexer } = await createIndexer()
  seedRoute(indexer, 's1')
  indexer.onSessionEvent({ id: 's1' }, attemptEvent(1, 1, 1, { inputTokens: 10, outputTokens: 2 }))
  indexer.onSessionEvent({ id: 's1' }, messageEvent(2, 1, 2, { inputTokens: 20, outputTokens: 9 }))
  // A second settlement of the same step replaces the first one.
  indexer.onSessionEvent({ id: 's1' }, messageEvent(3, 1, 2, { inputTokens: 25, outputTokens: 11 }))
  await ledger.flush()

  const bucket = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(bucket?.inputTokens, 35)
  assert.equal(bucket?.outputTokens, 13)
  assert.equal(bucket?.requests, 2)
  assertUnknownDrained(ledger)
  assertLedgerTotals(ledger, { input: 35, output: 13, requests: 2 })
})

test('persisted replacement slot survives a restart and a cold rescan', async () => {
  const store = new MemoryLedgerStore()
  const first = await UsageLedger.create(store)
  const firstIndexer = new UsageIndexer({ ledger: first })
  const attempt = attemptEvent(1, 1, 1, { inputTokens: 10, outputTokens: 2 })
  const message = messageEvent(4, 1, 1, { inputTokens: 14, outputTokens: 5 })
  firstIndexer.onSessionEvent({ id: 's1' }, attempt)
  await first.flush()

  const second = await UsageLedger.create(store)
  const secondIndexer = new UsageIndexer({ ledger: second })
  const source = {
    async listSessions() {
      return [{ header: { id: 's1' }, live: false, persisted: true }]
    },
    async readSession() {
      return { session: { id: 's1' }, inheritedEventCount: 0, events: [attempt, message, retryEvent(5, 1, 2)] }
    },
  } as unknown as HistorySource
  await secondIndexer.scanHistory(source)
  await second.flush()

  const scanned = second.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(scanned?.inputTokens, 14)
  assert.equal(scanned?.outputTokens, 5)
  assert.equal(scanned?.requests, 1)
  assert.equal(second.getCursor('s1')?.lastSeq, 4)
  assert.equal(second.getCursor('s1')?.replacementTracked, true)
  assertUnknownDrained(second)
  assertLedgerTotals(second, { input: 14, output: 5, requests: 1 })

  // Replaying the same history is idempotent: no double count or rewind.
  await secondIndexer.scanHistory(source, undefined, { forceRescan: true })
  await second.flush()
  const rescanned = second.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(rescanned?.inputTokens, 14)
  assert.equal(rescanned?.outputTokens, 5)
  assert.equal(rescanned?.requests, 1)
  assertUnknownDrained(second)
  assertLedgerTotals(second, { input: 14, output: 5, requests: 1 })
})

test('replacement does not touch another session or an unrelated hour bucket', async () => {
  const store = new MemoryLedgerStore()
  const ledger = await UsageLedger.create(store)
  const indexer = new UsageIndexer({ ledger })
  const nextHour = HOUR_10 + 3_600_000
  const lateMessage: SessionEventLike = {
    type: 'assistant/message',
    seq: 2,
    time: nextHour + 60_000,
    data: {
      turn: 1,
      step: 1,
      message: { source: { provider: 'openai', model: 'gpt-4o' } },
      usage: { inputTokens: 14, outputTokens: 5 },
      stream: [],
    },
  }
  indexer.onSessionEvent({ id: 's1' }, attemptEvent(1, 1, 1, { inputTokens: 10, outputTokens: 2 }))
  indexer.onSessionEvent({ id: 's2' }, messageEvent(1, 1, 1, { inputTokens: 100, outputTokens: 50 }))
  indexer.onSessionEvent({ id: 's1' }, lateMessage)
  await ledger.flush()

  assert.equal(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')?.inputTokens, 100)
  assert.equal(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')?.requests, 1)
  assert.equal(ledger.getBucket(nextHour, 'openai', 'gpt-4o')?.inputTokens, 14)
  assert.equal(ledger.getBucket(nextHour, 'openai', 'gpt-4o')?.requests, 1)
  assertUnknownDrained(ledger)
  assertLedgerTotals(ledger, { input: 114, output: 55, requests: 2 })
})

test('legacy cursor without a replacement slot replaces its old attempt on rescan', async () => {
  const store = new MemoryLedgerStore()
  // Pre-upgrade ledger: seq 1 was an unfinished attempt recorded as unknown,
  // and its cursor predates replacement-slot tracking.
  await store.putBucket({
    hourEpochMs: HOUR_10,
    provider: 'unknown',
    model: 'unknown',
    inputTokens: 10,
    outputTokens: 2,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 1,
    updatedAt: 1,
  })
  const legacyCursor: SessionCursor = {
    sessionId: 's1',
    lastSeq: 1,
    lastProvider: 'unknown',
    lastModel: 'unknown',
    updatedAt: 1,
  }
  await store.putCursor(legacyCursor)

  const ledger = await UsageLedger.create(store)
  const indexer = new UsageIndexer({ ledger })
  const attempt = attemptEvent(1, 1, 1, { inputTokens: 10, outputTokens: 2 })
  const message = messageEvent(2, 1, 1, { inputTokens: 14, outputTokens: 5 })
  const source = {
    async listSessions() {
      return [{ header: { id: 's1' }, live: false, persisted: true }]
    },
    async readSession() {
      return { session: { id: 's1' }, inheritedEventCount: 0, events: [attempt, message] }
    },
  } as unknown as HistorySource

  await indexer.scanHistory(source)
  await ledger.flush()

  assert.equal(ledger.getCursor('s1')?.lastSeq, 2)
  assert.equal(ledger.getCursor('s1')?.replacementTracked, true)
  const bucket = ledger.getBucket(HOUR_10, 'openai', 'gpt-4o')
  assert.equal(bucket?.inputTokens, 14)
  assert.equal(bucket?.outputTokens, 5)
  assert.equal(bucket?.requests, 1)
  assertUnknownDrained(ledger)
  assertLedgerTotals(ledger, { input: 14, output: 5, requests: 1 })
})

test('legacy slot inference never deducts a re-resolved workdir bucket of a deleted session', async () => {
  const store = new MemoryLedgerStore()
  const oldAttemptBucket = {
    hourEpochMs: HOUR_10,
    provider: 'unknown',
    model: 'unknown',
    workdir: '/repo',
    inputTokens: 10,
    outputTokens: 2,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 1,
    updatedAt: 1,
  }
  const deletedBucket = {
    hourEpochMs: HOUR_10,
    provider: 'unknown',
    model: 'unknown',
    workdir: '/wt',
    inputTokens: 100,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 1,
    updatedAt: 1,
  }
  await store.putBucket(oldAttemptBucket)
  await store.putBucket(deletedBucket)
  await store.putCursor({
    sessionId: 's1',
    lastSeq: 1,
    lastProvider: 'unknown',
    lastModel: 'unknown',
    updatedAt: 1,
  })

  const ledger = await UsageLedger.create(store)
  // The removed worktree now resolves to `/wt`; the old sample was in `/repo`.
  const indexer = new UsageIndexer({ ledger, resolveWorkdir: () => '/wt' })
  const attempt = attemptEvent(1, 1, 1, { inputTokens: 10, outputTokens: 2 })
  const message = messageEvent(2, 1, 1, { inputTokens: 14, outputTokens: 5 })
  const source = {
    async listSessions() {
      return [{ header: { id: 's1', cwd: '/wt' }, live: false, persisted: true }]
    },
    async readSession() {
      return { session: { id: 's1' }, inheritedEventCount: 0, events: [attempt, message] }
    },
  } as unknown as HistorySource

  await indexer.scanHistory(source)
  await ledger.flush()

  assert.deepEqual(ledger.getBucket(HOUR_10, 'unknown', 'unknown', '/wt'), deletedBucket)
  assert.deepEqual(ledger.getBucket(HOUR_10, 'unknown', 'unknown', '/repo'), oldAttemptBucket)
  assert.equal(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o', '/wt')?.inputTokens, 14)
  assertLedgerTotals(ledger, { input: 124, output: 7, requests: 3 })
})

test('legacy slot inference stays additive when multiple workdir buckets could hold it', async () => {
  const store = new MemoryLedgerStore()
  const candidate = (workdir: string) => ({
    hourEpochMs: HOUR_10,
    provider: 'unknown',
    model: 'unknown',
    workdir,
    inputTokens: 10,
    outputTokens: 2,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 1,
    updatedAt: 1,
  })
  await store.putBucket(candidate('/repo'))
  await store.putBucket(candidate('/wt'))
  await store.putCursor({
    sessionId: 's1',
    lastSeq: 1,
    lastProvider: 'unknown',
    lastModel: 'unknown',
    updatedAt: 1,
  })

  const ledger = await UsageLedger.create(store)
  const indexer = new UsageIndexer({ ledger, resolveWorkdir: () => '/wt' })
  const attempt = attemptEvent(1, 1, 1, { inputTokens: 10, outputTokens: 2 })
  const message = messageEvent(2, 1, 1, { inputTokens: 14, outputTokens: 5 })
  const source = {
    async listSessions() {
      return [{ header: { id: 's1', cwd: '/wt' }, live: false, persisted: true }]
    },
    async readSession() {
      return { session: { id: 's1' }, inheritedEventCount: 0, events: [attempt, message] }
    },
  } as unknown as HistorySource

  await indexer.scanHistory(source)
  await ledger.flush()

  assert.deepEqual(ledger.getBucket(HOUR_10, 'unknown', 'unknown', '/repo'), candidate('/repo'))
  assert.deepEqual(ledger.getBucket(HOUR_10, 'unknown', 'unknown', '/wt'), candidate('/wt'))
  assert.equal(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o', '/wt')?.inputTokens, 14)
  assertLedgerTotals(ledger, { input: 34, output: 9, requests: 3 })
})

test('deleted legacy sessions never have their historical buckets deducted', async () => {
  const store = new MemoryLedgerStore()
  const original = {
    hourEpochMs: HOUR_10,
    provider: 'openai',
    model: 'gpt-4o',
    inputTokens: 10,
    outputTokens: 2,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 1,
    updatedAt: 1,
  }
  await store.putBucket(original)
  await store.putCursor({
    sessionId: 'gone',
    lastSeq: 1,
    lastProvider: 'openai',
    lastModel: 'gpt-4o',
    updatedAt: 1,
  })

  const ledger = await UsageLedger.create(store)
  const indexer = new UsageIndexer({ ledger })
  const source = {
    async listSessions() {
      return []
    },
    async readSession() {
      throw new Error('a deleted session must not be read')
    },
  } as unknown as HistorySource

  await indexer.scanHistory(source)
  await ledger.flush()

  assert.deepEqual(ledger.getBucket(HOUR_10, 'openai', 'gpt-4o'), original)
  assertLedgerTotals(ledger, { input: 10, output: 2, requests: 1 })
})

test('extraction exposes coordinates, finish chunks, and retry events', () => {
  const attempt = extractUsageFromSessionEvent(attemptEvent(1, 2, 3, { inputTokens: 5, outputTokens: 1 }, { finish: true }))
  assert.deepEqual(attempt, {
    kind: 'attempt',
    usage: { inputTokens: 5, outputTokens: 1 },
    turn: 2,
    step: 3,
    closesReplacement: true,
  })

  const unfinished = extractUsageFromSessionEvent(attemptEvent(2, 2, 3, { inputTokens: 5, outputTokens: 1 }))
  assert.equal(unfinished?.closesReplacement, undefined)
  assert.equal(unfinished?.turn, 2)
  assert.equal(unfinished?.step, 3)

  const message = extractUsageFromSessionEvent(messageEvent(3, 4, 5, { inputTokens: 7, outputTokens: 2 }))
  assert.deepEqual(message, {
    kind: 'message',
    usage: { inputTokens: 7, outputTokens: 2 },
    provider: 'openai',
    model: 'gpt-4o',
    turn: 4,
    step: 5,
  })

  const retry = extractUsageFromSessionEvent(retryEvent(4, 6, 7))
  assert.deepEqual(retry, { kind: 'retry', turn: 6, step: 7 })

  assert.equal(streamHasFinish([usageChunk(0, USAGE)]), false)
  assert.equal(streamHasFinish([usageChunk(0, USAGE), finishChunk(1)]), true)
  assert.equal(streamHasFinish(undefined), false)
})
