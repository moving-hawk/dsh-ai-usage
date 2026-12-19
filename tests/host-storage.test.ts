import test from 'node:test'
import assert from 'node:assert/strict'
import { Context } from '@deepseek-ai/cordis'
import * as hostPlugin from '../src/host/index.ts'
import {
  EMPTY_PRICING_CACHE,
  aiUsageDomain,
  aiUsagePricingDomain,
  type LegacyUsageGlobal,
  type PendingLedgerBatch,
} from '../src/host/domain.ts'
import { hourBucketKey } from '../src/host/ledger.ts'
import type { HourBucket, PricingCatalogCache, SessionCursor } from '../src/shared/types.ts'

class FakeTable<V> {
  readonly records = new Map<string, V>()
  readonly putCalls: Array<[string, V]> = []
  readonly deleteCalls: string[] = []
  readonly deleteManyCalls: string[][] = []
  failPuts = 0

  constructor(initial: Record<string, V> = {}) {
    for (const [key, value] of Object.entries(initial)) this.records.set(key, structuredClone(value))
  }

  entries(): IterableIterator<[string, V]> {
    return this.records.entries()
  }

  get(key: string): V | undefined {
    return this.records.get(key)
  }

  async put(key: string, value: V): Promise<void> {
    if (this.failPuts > 0) {
      this.failPuts -= 1
      throw new Error('table put failed')
    }
    this.putCalls.push([key, structuredClone(value)])
    this.records.set(key, structuredClone(value))
  }

  async delete(key: string): Promise<boolean> {
    this.deleteCalls.push(key)
    return this.records.delete(key)
  }

  async deleteMany(keys: readonly string[]): Promise<number> {
    this.deleteManyCalls.push([...keys])
    let removed = 0
    for (const key of keys) {
      if (this.records.delete(key)) removed += 1
    }
    return removed
  }

  async update(key: string, transform: (current: V) => V): Promise<V> {
    const current = this.records.get(key)
    if (current === undefined) throw new Error('missing-key')
    const next = transform(current)
    await this.put(key, next)
    return next
  }

  get size(): number {
    return this.records.size
  }
}

class FakeGlobal<T extends PricingCatalogCache = PricingCatalogCache> {
  value: T
  readonly setCalls: T[] = []

  constructor(initial: T) {
    this.value = structuredClone(initial)
  }

  get(): T {
    return this.value
  }

  async set(value: T): Promise<void> {
    this.setCalls.push(structuredClone(value))
    this.value = structuredClone(value)
  }
}

class FakeLegacyDomain {
  readonly buckets: FakeTable<HourBucket>
  readonly cursors: FakeTable<SessionCursor>
  readonly global: FakeGlobal<LegacyUsageGlobal>
  closed = false

  constructor(options: {
    buckets: Record<string, HourBucket>
    cursors: Record<string, SessionCursor>
    cache: LegacyUsageGlobal
  }) {
    this.buckets = new FakeTable(options.buckets)
    this.cursors = new FakeTable(options.cursors)
    this.global = new FakeGlobal(options.cache)
  }

  table(name: string): FakeTable<unknown> {
    if (name === 'buckets') return this.buckets as unknown as FakeTable<unknown>
    if (name === 'cursors') return this.cursors as unknown as FakeTable<unknown>
    throw new Error(`unknown table ${name}`)
  }

  async close(): Promise<void> {
    this.closed = true
  }
}

class FakePricingDomain {
  readonly global: FakeGlobal<PricingCatalogCache>
  closed = false

  constructor(initial: PricingCatalogCache = EMPTY_PRICING_CACHE) {
    this.global = new FakeGlobal(initial)
  }

  table(name: string): never {
    throw new Error(`pricing domain has no table ${name}`)
  }

  async close(): Promise<void> {
    this.closed = true
  }
}

test('host migrates legacy pricing into ai_usage_pricing and keeps ledger tables intact', async () => {
  const hour = Date.UTC(2025, 0, 1, 10)
  const key = hourBucketKey(hour, 'openai', 'gpt-4o')
  const bucket: HourBucket = {
    hourEpochMs: hour,
    provider: 'openai',
    model: 'gpt-4o',
    inputTokens: 10,
    outputTokens: 5,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 1,
    updatedAt: 1,
  }
  const cursor: SessionCursor = {
    sessionId: 's1',
    lastSeq: 1,
    lastProvider: 'openai',
    lastModel: 'gpt-4o',
    updatedAt: 1,
  }
  const legacyCache: PricingCatalogCache = {
    etag: '"legacy"',
    fetchedAt: Date.now(),
    models: [
      {
        providerId: 'openai',
        providerName: 'OpenAI',
        modelId: 'gpt-4o',
        name: 'GPT-4o',
        cost: { input: 2, output: 10 },
      },
    ],
  }
  const legacy = new FakeLegacyDomain({
    buckets: { [key]: bucket },
    cursors: { s1: cursor },
    cache: legacyCache,
  })
  const pricing = new FakePricingDomain()
  const opened: unknown[] = []
  const storageDomain = {
    async open(spec: { name: string }) {
      opened.push(spec)
      if (spec.name === 'ai_usage') return legacy
      if (spec.name === 'ai_usage_pricing') return pricing
      throw new Error(`unexpected domain ${spec.name}`)
    },
  }

  const ctx = new Context()
  ctx.provide('storageDomain', storageDomain)
  ctx.provide('sessionQuery', {
    async listSessions(): Promise<never[]> {
      return []
    },
    async readSession(): Promise<never> {
      throw new Error('no sessions to read')
    },
  })

  const fiber = ctx.plugin(hostPlugin, {})
  await fiber
  assert.equal(opened.length, 2)
  assert.equal(opened[0], aiUsageDomain)
  assert.equal(opened[1], aiUsagePricingDomain)

  // Pricing moved to the new domain and was cleared from the old global slot.
  assert.deepEqual(pricing.global.value, legacyCache)
  assert.equal(pricing.global.setCalls.length, 1)
  assert.deepEqual(legacy.global.value, EMPTY_PRICING_CACHE)
  assert.equal(legacy.global.setCalls.length, 1)

  // Migration never writes or deletes ledger buckets/cursors.
  assert.equal(legacy.buckets.putCalls.length, 0)
  assert.equal(legacy.buckets.deleteCalls.length, 0)
  assert.equal(legacy.buckets.deleteManyCalls.length, 0)
  assert.equal(legacy.cursors.putCalls.length, 0)
  assert.equal(legacy.cursors.deleteCalls.length, 0)
  assert.equal(legacy.cursors.deleteManyCalls.length, 0)
  assert.deepEqual(legacy.buckets.get(key), bucket)
  assert.deepEqual(legacy.cursors.get('s1'), cursor)

  // Let the empty cold scan finish, then deliver a live event and dispose:
  // the cleanup effect must flush the tail before closing both domains.
  await new Promise<void>((resolve) => setImmediate(resolve))
  ctx.emit('session/event', { id: 's2' } as never, {
    type: 'assistant/message',
    seq: 1,
    time: hour,
    data: {
      message: { source: { provider: 'openai', model: 'gpt-4o' } },
      usage: { inputTokens: 100, outputTokens: 50 },
      stream: [],
    },
  } as never)
  await fiber.dispose()

  assert.equal(legacy.closed, true)
  assert.equal(pricing.closed, true)
  const updatedBucket = legacy.buckets.get(key)
  assert.equal(updatedBucket?.requests, 2)
  assert.equal(updatedBucket?.inputTokens, 110)
  assert.equal(legacy.cursors.get('s2')?.lastSeq, 1)
  assert.equal(legacy.buckets.putCalls.length, 1)
  assert.equal(legacy.cursors.putCalls.length, 1)
})

const RECOVERY_HOUR = Date.UTC(2025, 0, 1, 10)
const RECOVERY_KEY = hourBucketKey(RECOVERY_HOUR, 'openai', 'gpt-4o')

function sampleBucket(overrides: Partial<HourBucket> = {}): HourBucket {
  return {
    hourEpochMs: RECOVERY_HOUR,
    provider: 'openai',
    model: 'gpt-4o',
    inputTokens: 10,
    outputTokens: 5,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 1,
    updatedAt: 1,
    ...overrides,
  }
}

function samplePriceCache(fetchedAt = Date.now()): PricingCatalogCache {
  return {
    etag: '"legacy"',
    fetchedAt,
    models: [
      {
        providerId: 'openai',
        providerName: 'OpenAI',
        modelId: 'gpt-4o',
        name: 'GPT-4o',
        cost: { input: 2, output: 10 },
      },
    ],
  }
}

function hostContext(legacy: FakeLegacyDomain, pricing: FakePricingDomain): Context {
  const storageDomain = {
    async open(spec: { name: string }) {
      if (spec.name === 'ai_usage') return legacy
      if (spec.name === 'ai_usage_pricing') return pricing
      throw new Error(`unexpected domain ${spec.name}`)
    },
  }
  const ctx = new Context()
  ctx.provide('storageDomain', storageDomain)
  ctx.provide('sessionQuery', {
    async listSessions(): Promise<never[]> {
      return []
    },
    async readSession(): Promise<never> {
      throw new Error('no sessions to read')
    },
  })
  return ctx
}

function sessionMessageEvent(sessionId: string): never {
  return { id: sessionId } as never
}

function assistantUsageEvent(inputTokens = 10): never {
  return {
    type: 'assistant/message',
    seq: 1,
    time: RECOVERY_HOUR,
    data: {
      message: { source: { provider: 'openai', model: 'gpt-4o' } },
      usage: { inputTokens },
      stream: [],
    },
  } as never
}

test('host recovers pending batch before migration and ignores replays (no double count)', async () => {
  const pendingBucket = sampleBucket({ inputTokens: 30, outputTokens: 15, requests: 3 })
  const pending: PendingLedgerBatch = {
    buckets: [pendingBucket],
    cursors: ['a', 'b', 'c'].map(sessionId => ({
      sessionId,
      lastSeq: 1,
      lastProvider: 'openai',
      lastModel: 'gpt-4o',
      updatedAt: 1,
    })),
  }
  const priceCache = samplePriceCache()
  const legacy: LegacyUsageGlobal = { ...priceCache, pendingBatch: pending }
  const legacyDomain = new FakeLegacyDomain({ buckets: {}, cursors: {}, cache: legacy })
  const pricingDomain = new FakePricingDomain()
  const ctx = hostContext(legacyDomain, pricingDomain)

  const fiber = ctx.plugin(hostPlugin, {})
  await fiber
  // Recovery applied the logged absolute snapshot and cleared the log before migration.
  assert.equal(legacyDomain.buckets.putCalls.length, 1)
  assert.equal(legacyDomain.cursors.putCalls.length, 3)
  assert.deepEqual(legacyDomain.buckets.get(RECOVERY_KEY), pendingBucket)
  assert.equal(legacyDomain.cursors.records.size, 3)
  assert.deepEqual(legacyDomain.global.value, EMPTY_PRICING_CACHE)
  assert.equal(legacyDomain.global.setCalls.length, 2)
  assert.deepEqual(pricingDomain.global.value, priceCache)
  assert.equal('pendingBatch' in pricingDomain.global.value, false)

  // Let the empty cold scan settle, then replay the three already-accounted events.
  await new Promise<void>(resolve => setImmediate(resolve))
  for (const sessionId of ['a', 'b', 'c']) {
    ctx.emit('session/event', sessionMessageEvent(sessionId), assistantUsageEvent(10))
  }
  await new Promise<void>(resolve => setTimeout(resolve, 0))
  assert.equal(legacyDomain.buckets.putCalls.length, 1)
  assert.equal(legacyDomain.cursors.putCalls.length, 3)
  assert.equal(legacyDomain.buckets.get(RECOVERY_KEY)?.requests, 3)
  assert.equal(legacyDomain.buckets.get(RECOVERY_KEY)?.inputTokens, 30)

  await fiber.dispose()
  assert.equal(legacyDomain.closed, true)
  assert.equal(pricingDomain.closed, true)
  assert.equal(legacyDomain.buckets.get(RECOVERY_KEY)?.requests, 3)
  assert.equal(legacyDomain.buckets.get(RECOVERY_KEY)?.inputTokens, 30)
  assert.equal(legacyDomain.cursors.records.size, 3)
})

test('host refuses to activate when pending batch recovery fails', async () => {
  const pending: PendingLedgerBatch = {
    buckets: [sampleBucket()],
    cursors: [{ sessionId: 'a', lastSeq: 1, lastProvider: 'openai', lastModel: 'gpt-4o', updatedAt: 1 }],
  }
  const priceCache = samplePriceCache()
  const legacyDomain = new FakeLegacyDomain({
    buckets: {},
    cursors: {},
    cache: { ...priceCache, pendingBatch: pending },
  })
  legacyDomain.buckets.failPuts = 1
  const pricingDomain = new FakePricingDomain()
  const ctx = hostContext(legacyDomain, pricingDomain)

  const fiber = ctx.plugin(hostPlugin, {})
  await assert.rejects(fiber.await(), /table put failed/u)
  // Recovery failure aborts before migration and before any ledger load.
  assert.equal(legacyDomain.global.setCalls.length, 0)
  assert.equal(pricingDomain.global.setCalls.length, 0)
  assert.deepEqual(legacyDomain.global.value, { ...priceCache, pendingBatch: pending })
  assert.equal(legacyDomain.closed, true)
  assert.equal(pricingDomain.closed, true)
})

test('dispose aborts an in-flight pricing refresh and blocks its late save', async () => {
  const stale = samplePriceCache(1)
  const legacyDomain = new FakeLegacyDomain({ buckets: {}, cursors: {}, cache: stale })
  const pricingDomain = new FakePricingDomain(stale)
  const ctx = hostContext(legacyDomain, pricingDomain)

  let releaseFetch: ((response: Response) => void) | undefined
  let requestSignal: AbortSignal | undefined
  let markFetchStarted: (() => void) | undefined
  const fetchStarted = new Promise<void>((resolve) => {
    markFetchStarted = resolve
  })
  const originalFetch = globalThis.fetch
  globalThis.fetch = ((_input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    requestSignal = init?.signal ?? undefined
    markFetchStarted?.()
    return new Promise<Response>((resolve) => {
      releaseFetch = resolve
    })
  }) as typeof fetch

  const fiber = ctx.plugin(hostPlugin, {})
  try {
    await fiber
    await fetchStarted
    assert.equal(requestSignal?.aborted, false)
    assert.equal(pricingDomain.global.setCalls.length, 0)

    await fiber.dispose()
    assert.equal(requestSignal?.aborted, true)
    assert.equal(pricingDomain.closed, true)
    assert.equal(legacyDomain.closed, true)
    assert.equal(legacyDomain.global.setCalls.length, 1) // migration clear only

    // The late 304 arrives after shutdown: it must not persist or touch closed domains.
    releaseFetch?.(new Response(null, { status: 304, headers: { etag: '"legacy"' } }))
    await new Promise<void>(resolve => setTimeout(resolve, 0))
    await new Promise<void>(resolve => setTimeout(resolve, 0))
    assert.equal(pricingDomain.global.setCalls.length, 0)
  } finally {
    globalThis.fetch = originalFetch
    try {
      await fiber.dispose()
    } catch {
      // The first dispose may already have completed; ignore idempotent teardown errors.
    }
  }
})
