import test from 'node:test'
import assert from 'node:assert/strict'
import { Context, Service } from '@deepseek-ai/cordis'
import * as hostPlugin from '../src/host/index.ts'
import {
  EMPTY_PRICING_CACHE,
  aiUsageDomain,
  aiUsagePricingDomain,
  type LegacyUsageGlobal,
  type PendingLedgerBatch,
} from '../src/host/domain.ts'
import { hourBucketKey } from '../src/host/ledger.ts'
import { RPC_CHANNEL, type HourBucket, type PricingCatalogCache, type SessionCursor } from '../src/shared/types.ts'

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
    // Current ledger layout: this test covers pricing migration only, not the
    // one-time workdir backfill.
    cache: { ...legacyCache, ledgerVersion: 2 },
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
  assert.deepEqual(legacy.global.value, { ...EMPTY_PRICING_CACHE, ledgerVersion: 2 })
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

interface HostSessionQuery {
  listSessions(signal?: AbortSignal): Promise<unknown[]>
  readSession(sessionId: string): Promise<unknown>
}

function hostContext(
  legacy: FakeLegacyDomain,
  pricing: FakePricingDomain,
  sessionQuery: HostSessionQuery = {
    async listSessions(): Promise<never[]> {
      return []
    },
    async readSession(): Promise<never> {
      throw new Error('no sessions to read')
    },
  },
  sessionPersistence?: unknown,
): Context {
  const storageDomain = {
    async open(spec: { name: string }) {
      if (spec.name === 'ai_usage') return legacy
      if (spec.name === 'ai_usage_pricing') return pricing
      throw new Error(`unexpected domain ${spec.name}`)
    },
  }
  const ctx = new Context()
  ctx.provide('storageDomain', storageDomain)
  ctx.provide('sessionQuery', sessionQuery)
  if (sessionPersistence !== undefined) ctx.provide('sessionPersistence', sessionPersistence)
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
  const legacy: LegacyUsageGlobal = { ...priceCache, pendingBatch: pending, ledgerVersion: 2 }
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
  assert.deepEqual(legacyDomain.global.value, { ...EMPTY_PRICING_CACHE, ledgerVersion: 2 })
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
  const stale = { ...samplePriceCache(1), ledgerVersion: 2 }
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

test('host passes optional sessionPersistence to the cold scan and skips unchanged sessions', async () => {
  const hour = Date.UTC(2025, 0, 1, 10)
  const key = hourBucketKey(hour, 'openai', 'gpt-4o')
  const bucket: HourBucket = sampleBucket({ hourEpochMs: hour, inputTokens: 10 })
  const cursor: SessionCursor = {
    sessionId: 's1',
    lastSeq: 1,
    lastProvider: 'openai',
    lastModel: 'gpt-4o',
    replacementTracked: true,
    scannedEventCount: 2,
    updatedAt: 1,
  }
  const legacyDomain = new FakeLegacyDomain({
    buckets: { [key]: bucket },
    cursors: { s1: cursor },
    cache: { ...EMPTY_PRICING_CACHE, ledgerVersion: 2 },
  })
  const pricingDomain = new FakePricingDomain()
  let reads = 0
  let listCalls = 0
  const ctx = hostContext(
    legacyDomain,
    pricingDomain,
    {
      async listSessions() {
        return [{ header: { id: 's1' }, live: false, persisted: true }]
      },
      async readSession() {
        reads += 1
        throw new Error('unchanged session should be skipped')
      },
    },
    {
      async list() {
        listCalls += 1
        return [{ header: { id: 's1' }, eventCount: 2 }]
      },
    },
  )

  const fiber = ctx.plugin(hostPlugin, {})
  await fiber
  await new Promise<void>(resolve => setImmediate(resolve))
  assert.equal(listCalls, 1)
  assert.equal(reads, 0)
  assert.deepEqual(legacyDomain.buckets.get(key), bucket)
  assert.deepEqual(legacyDomain.cursors.get('s1'), cursor)
  assert.equal(legacyDomain.buckets.putCalls.length, 0)
  assert.equal(legacyDomain.cursors.putCalls.length, 0)
  await fiber.dispose()
})


async function waitFor(predicate: () => boolean, timeoutMs = 1_000): Promise<void> {
  const startedAt = Date.now()
  while (!predicate()) {
    if (Date.now() - startedAt > timeoutMs) throw new Error('condition was not met in time')
    await new Promise<void>(resolve => setTimeout(resolve, 5))
  }
}

function historyEvents(): unknown[] {
  return [
    {
      type: 'assistant/message',
      seq: 0,
      time: RECOVERY_HOUR,
      data: {
        message: { source: { provider: 'openai', model: 'gpt-4o' } },
        usage: { inputTokens: 1, outputTokens: 0 },
        stream: [],
      },
    },
    {
      type: 'assistant/message',
      seq: 1,
      time: RECOVERY_HOUR + 60_000,
      data: {
        message: { source: { provider: 'openai', model: 'gpt-4o' } },
        usage: { inputTokens: 2, outputTokens: 0 },
        stream: [],
      },
    },
  ]
}

function liveEvent(): never {
  return {
    type: 'assistant/message',
    seq: 1,
    time: RECOVERY_HOUR + 60_000,
    data: {
      message: { source: { provider: 'openai', model: 'gpt-4o' } },
      usage: { inputTokens: 2, outputTokens: 0 },
      stream: [],
    },
  } as never
}

type HostRpcHandler = (
  method: string,
  payload: unknown,
  signal: AbortSignal,
  peer: { principal: { kind: string } },
) => Promise<{ ok: boolean; value?: { ready: boolean } }>

function provideConnection(ctx: Context): () => HostRpcHandler | undefined {
  let handler: HostRpcHandler | undefined
  ctx.provide('connection', {
    rpc: {
      handle(channel: string, next: unknown) {
        assert.equal(channel, RPC_CHANNEL)
        handler = next as HostRpcHandler
        return () => undefined
      },
    },
  })
  return () => handler
}

async function statusFrom(rpcHandler: () => HostRpcHandler | undefined): Promise<{ ok: boolean; ready?: boolean }> {
  const handler = rpcHandler()
  assert.ok(handler)
  const result = await handler('indexer.status', {}, new AbortController().signal, {
    principal: { kind: 'owner' },
  })
  return { ok: result.ok, ready: result.value?.ready }
}

async function waitForReady(
  rpcHandler: () => HostRpcHandler | undefined,
  ready: boolean,
  timeoutMs = 1_000,
): Promise<void> {
  const startedAt = Date.now()
  for (;;) {
    const status = await statusFrom(rpcHandler)
    if (status.ok && status.ready === ready) return
    if (Date.now() - startedAt > timeoutMs) throw new Error('indexer readiness was not reached in time')
    await new Promise<void>(resolve => setTimeout(resolve, 5))
  }
}

test('host automatically retries a failed listSessions cold scan and recovers buffered live events', async () => {
  const legacyDomain = new FakeLegacyDomain({
    buckets: {},
    cursors: {},
    cache: { ...EMPTY_PRICING_CACHE, ledgerVersion: 2 },
  })
  const pricingDomain = new FakePricingDomain(samplePriceCache())
  let listCalls = 0
  let rejectFirstList: ((error: Error) => void) | undefined
  let markFirstListStarted: (() => void) | undefined
  const firstListStarted = new Promise<void>((resolve) => {
    markFirstListStarted = resolve
  })
  const events = historyEvents()
  const ctx = hostContext(
    legacyDomain,
    pricingDomain,
    {
      async listSessions() {
        listCalls += 1
        if (listCalls === 1) {
          markFirstListStarted?.()
          return new Promise<unknown[]>((_resolve, reject) => {
            rejectFirstList = reject
          })
        }
        return [{ header: { id: 's1' }, live: false, persisted: true }]
      },
      async readSession() {
        return { session: { id: 's1' }, inheritedEventCount: 0, events }
      },
    },
    {
      async list() {
        return [{ header: { id: 's1' }, eventCount: 2 }]
      },
    },
  )
  const rpcHandler = provideConnection(ctx)
  const fiber = ctx.plugin(hostPlugin.createHostPlugin({ initialDelayMs: 5, maxDelayMs: 20 }), {})
  try {
    await fiber
    await firstListStarted
    // A live event arrives while the first listSessions call is failing.
    ctx.emit('session/event', { id: 's1' } as never, liveEvent())
    rejectFirstList?.(new Error('list failed'))

    await waitFor(() => legacyDomain.cursors.get('s1')?.scannedEventCount === 2)
    assert.ok(listCalls >= 2)
    assert.equal(legacyDomain.buckets.get(RECOVERY_KEY)?.requests, 2)
    assert.equal(legacyDomain.buckets.get(RECOVERY_KEY)?.inputTokens, 3)
    assert.equal(legacyDomain.cursors.get('s1')?.lastSeq, 1)
    assert.deepEqual(await statusFrom(rpcHandler), { ok: true, ready: true })
  } finally {
    await fiber.dispose()
  }
})

test('host automatically retries a failed readSession cold scan and recovers buffered live events', async () => {
  const legacyDomain = new FakeLegacyDomain({
    buckets: {},
    cursors: {},
    cache: { ...EMPTY_PRICING_CACHE, ledgerVersion: 2 },
  })
  const pricingDomain = new FakePricingDomain(samplePriceCache())
  let readCalls = 0
  let rejectFirstRead: ((error: Error) => void) | undefined
  let markFirstReadStarted: (() => void) | undefined
  const firstReadStarted = new Promise<void>((resolve) => {
    markFirstReadStarted = resolve
  })
  const events = historyEvents()
  const ctx = hostContext(
    legacyDomain,
    pricingDomain,
    {
      async listSessions() {
        return [{ header: { id: 's1' }, live: false, persisted: true }]
      },
      async readSession() {
        readCalls += 1
        if (readCalls === 1) {
          markFirstReadStarted?.()
          return new Promise<unknown>((_resolve, reject) => {
            rejectFirstRead = reject
          })
        }
        return { session: { id: 's1' }, inheritedEventCount: 0, events }
      },
    },
    {
      async list() {
        return [{ header: { id: 's1' }, eventCount: 2 }]
      },
    },
  )
  const rpcHandler = provideConnection(ctx)
  const fiber = ctx.plugin(hostPlugin.createHostPlugin({ initialDelayMs: 5, maxDelayMs: 20 }), {})
  try {
    await fiber
    await firstReadStarted
    // A live event arrives while the first readSession call is failing.
    ctx.emit('session/event', { id: 's1' } as never, liveEvent())
    rejectFirstRead?.(new Error('read failed'))

    await waitFor(() => legacyDomain.cursors.get('s1')?.scannedEventCount === 2)
    assert.ok(readCalls >= 2)
    assert.equal(legacyDomain.buckets.get(RECOVERY_KEY)?.requests, 2)
    assert.equal(legacyDomain.buckets.get(RECOVERY_KEY)?.inputTokens, 3)
    assert.equal(legacyDomain.cursors.get('s1')?.lastSeq, 1)
    assert.deepEqual(await statusFrom(rpcHandler), { ok: true, ready: true })
  } finally {
    await fiber.dispose()
  }
})

test('host cancels pending scan retry timers on dispose and the scheduler handles cancel/reset', async () => {
  const legacyDomain = new FakeLegacyDomain({
    buckets: {},
    cursors: {},
    cache: { ...EMPTY_PRICING_CACHE, ledgerVersion: 2 },
  })
  const pricingDomain = new FakePricingDomain(samplePriceCache())
  let listCalls = 0
  let rejectFirstList: ((error: Error) => void) | undefined
  let markFirstListStarted: (() => void) | undefined
  const firstListStarted = new Promise<void>((resolve) => {
    markFirstListStarted = resolve
  })
  const ctx = hostContext(
    legacyDomain,
    pricingDomain,
    {
      async listSessions() {
        listCalls += 1
        if (listCalls === 1) {
          markFirstListStarted?.()
          return new Promise<unknown[]>((_resolve, reject) => {
            rejectFirstList = reject
          })
        }
        return []
      },
      async readSession() {
        throw new Error('no sessions to read')
      },
    },
  )
  const fiber = ctx.plugin(hostPlugin.createHostPlugin({ initialDelayMs: 60, maxDelayMs: 120 }), {})
  await fiber
  await firstListStarted
  rejectFirstList?.(new Error('list failed'))
  // Let the first scan settle and its retry timer (60 ms) be armed.
  await new Promise<void>(resolve => setTimeout(resolve, 10))
  await fiber.dispose()
  await new Promise<void>(resolve => setTimeout(resolve, 100))
  assert.equal(listCalls, 1)
  assert.equal(legacyDomain.closed, true)
  assert.equal(pricingDomain.closed, true)

  // Direct scheduler contract: cancel prevents the task from running; reset
  // restores the initial delay after a pending attempt is canceled.
  let fired = 0
  const scheduler = hostPlugin.createScanRetryScheduler(() => {
    fired += 1
  }, { initialDelayMs: 15, maxDelayMs: 30 })
  scheduler.schedule()
  scheduler.cancel()
  await new Promise<void>(resolve => setTimeout(resolve, 40))
  assert.equal(fired, 0)
  scheduler.schedule()
  scheduler.reset()
  await new Promise<void>(resolve => setTimeout(resolve, 40))
  assert.equal(fired, 0)
})

test('host rescans when sessionPersistence becomes available after the completed cold scan', async () => {
  const legacyDomain = new FakeLegacyDomain({
    buckets: {},
    cursors: {},
    cache: { ...EMPTY_PRICING_CACHE, ledgerVersion: 2 },
  })
  const pricingDomain = new FakePricingDomain(samplePriceCache())
  let listCalls = 0
  let readCalls = 0
  const events = historyEvents()
  const ctx = hostContext(legacyDomain, pricingDomain, {
    async listSessions() {
      listCalls += 1
      return [{ header: { id: 's1' }, live: false, persisted: true }]
    },
    async readSession() {
      readCalls += 1
      return { session: { id: 's1' }, inheritedEventCount: 0, events }
    },
  })
  const rpcHandler = provideConnection(ctx)
  const fiber = ctx.plugin(hostPlugin, {})
  try {
    await fiber
    await waitForReady(rpcHandler, true)
    // The degraded first scan recorded usage but had no persistence watermark.
    assert.equal(legacyDomain.cursors.get('s1')?.scannedEventCount, undefined)
    assert.equal(listCalls, 1)
    assert.equal(readCalls, 1)

    let persistenceListCalls = 0
    ctx.provide('sessionPersistence', {
      async list() {
        persistenceListCalls += 1
        return [{ header: { id: 's1' }, eventCount: 2, sizeBytes: 1024 }]
      },
      async stat() {
        return undefined
      },
    })

    await waitFor(() => legacyDomain.cursors.get('s1')?.scannedEventCount === 2)
    await new Promise<void>(resolve => setTimeout(resolve, 20))
    assert.equal(persistenceListCalls, 1)
    assert.equal(legacyDomain.cursors.get('s1')?.scannedSizeBytes, 1024)
    assert.equal(listCalls, 2)
    assert.equal(readCalls, 2)
    assert.equal(legacyDomain.buckets.get(RECOVERY_KEY)?.requests, 2)
    assert.deepEqual(await statusFrom(rpcHandler), { ok: true, ready: true })
  } finally {
    await fiber.dispose()
  }
})

test('host queues a single rescan when sessionPersistence arrives while the cold scan is in flight', async () => {
  const legacyDomain = new FakeLegacyDomain({
    buckets: {},
    cursors: {},
    cache: { ...EMPTY_PRICING_CACHE, ledgerVersion: 2 },
  })
  const pricingDomain = new FakePricingDomain(samplePriceCache())
  let listCalls = 0
  let readCalls = 0
  let releaseFirstRead: (() => void) | undefined
  let markFirstReadStarted: (() => void) | undefined
  const firstReadStarted = new Promise<void>((resolve) => {
    markFirstReadStarted = resolve
  })
  const events = historyEvents()
  const ctx = hostContext(legacyDomain, pricingDomain, {
    async listSessions() {
      listCalls += 1
      return [{ header: { id: 's1' }, live: false, persisted: true }]
    },
    async readSession() {
      readCalls += 1
      if (readCalls === 1) {
        markFirstReadStarted?.()
        return new Promise<unknown>((resolve) => {
          releaseFirstRead = () => resolve({ session: { id: 's1' }, inheritedEventCount: 0, events })
        })
      }
      return { session: { id: 's1' }, inheritedEventCount: 0, events }
    },
  })
  const fiber = ctx.plugin(hostPlugin, {})
  try {
    await fiber
    await firstReadStarted
    assert.equal(legacyDomain.cursors.get('s1'), undefined)

    let persistenceListCalls = 0
    ctx.provide('sessionPersistence', {
      async list() {
        persistenceListCalls += 1
        return [{ header: { id: 's1' }, eventCount: 2, sizeBytes: 1024 }]
      },
    })
    // Let the reactive binding observe the new service while the first read is pending.
    await new Promise<void>(resolve => setTimeout(resolve, 0))
    releaseFirstRead?.()

    await waitFor(() => legacyDomain.cursors.get('s1')?.scannedEventCount === 2)
    await new Promise<void>(resolve => setTimeout(resolve, 20))
    assert.equal(persistenceListCalls, 1)
    assert.equal(listCalls, 2)
    assert.equal(readCalls, 2)
    assert.equal(legacyDomain.cursors.get('s1')?.scannedSizeBytes, 1024)
    assert.equal(legacyDomain.buckets.get(RECOVERY_KEY)?.requests, 2)
  } finally {
    await fiber.dispose()
  }
})

test('host does not double-scan when sessionPersistence is ready before startup', async () => {
  const legacyDomain = new FakeLegacyDomain({
    buckets: {},
    cursors: {},
    cache: { ...EMPTY_PRICING_CACHE, ledgerVersion: 2 },
  })
  const pricingDomain = new FakePricingDomain(samplePriceCache())
  let listCalls = 0
  let readCalls = 0
  let persistenceListCalls = 0
  const events = historyEvents()
  const ctx = hostContext(
    legacyDomain,
    pricingDomain,
    {
      async listSessions() {
        listCalls += 1
        return [{ header: { id: 's1' }, live: false, persisted: true }]
      },
      async readSession() {
        readCalls += 1
        return { session: { id: 's1' }, inheritedEventCount: 0, events }
      },
    },
    {
      async list() {
        persistenceListCalls += 1
        return [{ header: { id: 's1' }, eventCount: 2, sizeBytes: 1024 }]
      },
    },
  )
  const rpcHandler = provideConnection(ctx)
  const fiber = ctx.plugin(hostPlugin, {})
  try {
    await fiber
    await waitFor(() => legacyDomain.cursors.get('s1')?.scannedEventCount === 2)
    await waitForReady(rpcHandler, true)
    await new Promise<void>(resolve => setTimeout(resolve, 30))
    assert.equal(persistenceListCalls, 1)
    assert.equal(listCalls, 1)
    assert.equal(readCalls, 1)
    assert.equal(legacyDomain.cursors.get('s1')?.scannedSizeBytes, 1024)
  } finally {
    await fiber.dispose()
  }
})

test('host does not double-scan with a real Cordis Service sessionPersistence ready at startup', async () => {
  const legacyDomain = new FakeLegacyDomain({
    buckets: {},
    cursors: {},
    cache: { ...EMPTY_PRICING_CACHE, ledgerVersion: 2 },
  })
  const pricingDomain = new FakePricingDomain(samplePriceCache())
  let listCalls = 0
  let readCalls = 0
  const events = historyEvents()
  const ctx = hostContext(legacyDomain, pricingDomain, {
    async listSessions() {
      listCalls += 1
      return [{ header: { id: 's1' }, live: false, persisted: true }]
    },
    async readSession() {
      readCalls += 1
      return { session: { id: 's1' }, inheritedEventCount: 0, events }
    },
  })
  const serviceState = { listCalls: 0, statCalls: 0 }
  class PersistenceService extends Service {
    constructor() {
      super(ctx, 'sessionPersistence')
    }
    async list() {
      serviceState.listCalls += 1
      return [{ header: { id: 's1' }, revision: 1, eventCount: 2, sizeBytes: 1024 }]
    }
    async stat() {
      serviceState.statCalls += 1
      return undefined
    }
  }
  new PersistenceService()

  // Real Cordis wraps each service read in a fresh traceable proxy.
  assert.notEqual(ctx.get('sessionPersistence'), ctx.get('sessionPersistence'))

  const rpcHandler = provideConnection(ctx)
  const fiber = ctx.plugin(hostPlugin, {})
  try {
    await fiber
    await waitFor(() => legacyDomain.cursors.get('s1')?.scannedEventCount === 2)
    await waitForReady(rpcHandler, true)
    await new Promise<void>(resolve => setTimeout(resolve, 30))
    assert.equal(serviceState.listCalls, 1)
    assert.equal(listCalls, 1)
    assert.equal(readCalls, 1)
    assert.equal(legacyDomain.cursors.get('s1')?.scannedSizeBytes, 1024)
  } finally {
    await fiber.dispose()
  }
})

test('host dispose cancels pending live watermark-sync debounce timers', async () => {
  const legacyDomain = new FakeLegacyDomain({
    buckets: {},
    cursors: {},
    cache: { ...EMPTY_PRICING_CACHE, ledgerVersion: 2 },
  })
  const pricingDomain = new FakePricingDomain(samplePriceCache())
  let statCalls = 0
  const events = historyEvents()
  const ctx = hostContext(
    legacyDomain,
    pricingDomain,
    {
      async listSessions() {
        return [{ header: { id: 's1' }, live: false, persisted: true }]
      },
      async readSession() {
        return { session: { id: 's1' }, inheritedEventCount: 0, events }
      },
    },
    {
      async list() {
        return [{ header: { id: 's1' }, eventCount: 2, sizeBytes: 1024 }]
      },
      async stat() {
        statCalls += 1
        return { header: { id: 's1' }, eventCount: 3, sizeBytes: 2048 }
      },
    },
  )
  const rpcHandler = provideConnection(ctx)
  const fiber = ctx.plugin(hostPlugin.createHostPlugin({ watermarkSyncDelayMs: 100 }), {})
  await fiber
  await waitForReady(rpcHandler, true)
  assert.equal(legacyDomain.cursors.get('s1')?.scannedSizeBytes, 1024)

  ctx.emit('session/event', { id: 's1' } as never, {
    type: 'session/end-seed',
    seq: 3,
    time: RECOVERY_HOUR + 120_000,
    data: {},
  } as never)
  await fiber.dispose()
  await new Promise<void>(resolve => setTimeout(resolve, 150))
  assert.equal(statCalls, 0)
  assert.equal(legacyDomain.cursors.get('s1')?.scannedSizeBytes, 1024)
})

test('host backfills a pre-workdir ledger from existing sessions and keeps deleted history uncategorized', async () => {
  const hour = Date.UTC(2025, 0, 1, 10)
  const legacyKey = hourBucketKey(hour, 'openai', 'gpt-4o')
  const oldBucket = sampleBucket({
    hourEpochMs: hour,
    inputTokens: 30,
    outputTokens: 0,
    requests: 3,
    updatedAt: 100,
  })
  // No ledgerVersion marker: a pre-workdir ledger. The 30 input tokens / 3
  // requests aggregate s1 (10), s2 (5), and a deleted session (15).
  const legacyDomain = new FakeLegacyDomain({
    buckets: { [legacyKey]: oldBucket },
    cursors: {
      s1: {
        sessionId: 's1',
        lastSeq: 1,
        lastProvider: 'openai',
        lastModel: 'gpt-4o',
        updatedAt: 1,
      },
      s2: {
        sessionId: 's2',
        lastSeq: 1,
        lastProvider: 'openai',
        lastModel: 'gpt-4o',
        updatedAt: 1,
      },
    },
    cache: { ...EMPTY_PRICING_CACHE },
  })
  const pricingDomain = new FakePricingDomain()
  const event = (inputTokens: number) => ({
    type: 'assistant/message',
    seq: 1,
    time: hour,
    data: {
      message: { source: { provider: 'openai', model: 'gpt-4o' } },
      usage: { inputTokens, outputTokens: 0 },
      stream: [],
    },
  })
  const ctx = hostContext(legacyDomain, pricingDomain, {
    async listSessions() {
      return [
        { header: { id: 's1', cwd: '/repo/.agents/worktrees/feat' }, live: false, persisted: true },
        { header: { id: 's2', cwd: '/other' }, live: false, persisted: true },
      ]
    },
    async readSession(sessionId: string) {
      return {
        session: { id: sessionId },
        inheritedEventCount: 0,
        events: sessionId === 's1' ? [event(10)] : [event(5)],
      }
    },
  })

  const fiber = ctx.plugin(hostPlugin, {})
  await fiber
  await waitFor(() => legacyDomain.global.value.ledgerVersion === 2)

  const repoKey = hourBucketKey(hour, 'openai', 'gpt-4o', '/repo')
  const otherKey = hourBucketKey(hour, 'openai', 'gpt-4o', '/other')
  assert.equal(legacyDomain.buckets.get(repoKey)?.inputTokens, 10)
  assert.equal(legacyDomain.buckets.get(repoKey)?.requests, 1)
  assert.equal(legacyDomain.buckets.get(otherKey)?.inputTokens, 5)
  assert.equal(legacyDomain.buckets.get(otherKey)?.requests, 1)
  assert.equal(legacyDomain.buckets.get(legacyKey)?.inputTokens, 15)
  assert.equal(legacyDomain.buckets.get(legacyKey)?.requests, 1)
  assert.equal(legacyDomain.buckets.records.size, 3, 'no duplicate buckets were left behind')
  const buckets = [...legacyDomain.buckets.records.values()]
  assert.equal(buckets.reduce((sum, bucket) => sum + bucket.inputTokens, 0), 30)
  assert.equal(buckets.reduce((sum, bucket) => sum + bucket.requests, 0), 3)

  // The marker stops a second host start from rebuilding again: the existing
  // session cursors skip the unchanged events, while the uncategorized residual
  // remains in place.
  const secondDomain = new FakeLegacyDomain({
    buckets: Object.fromEntries(legacyDomain.buckets.records),
    cursors: Object.fromEntries(legacyDomain.cursors.records),
    cache: { ...EMPTY_PRICING_CACHE, ledgerVersion: 2 },
  })
  const secondPricing = new FakePricingDomain()
  let secondReads = 0
  const second = hostContext(secondDomain, secondPricing, {
    async listSessions() {
      return [
        { header: { id: 's1', cwd: '/repo/.agents/worktrees/feat' }, live: false, persisted: true },
        { header: { id: 's2', cwd: '/other' }, live: false, persisted: true },
      ]
    },
    async readSession(sessionId: string) {
      secondReads += 1
      return {
        session: { id: sessionId },
        inheritedEventCount: 0,
        events: sessionId === 's1' ? [event(10)] : [event(5)],
      }
    },
  })
  const secondFiber = second.plugin(hostPlugin, {})
  await secondFiber
  await new Promise<void>(resolve => setImmediate(resolve))
  // Without persistence metadata the cursor watermark cannot skip a read, but
  // replayed events stay idempotent and the marker prevents another backfill.
  assert.equal(secondDomain.global.value.ledgerVersion, 2)
  assert.equal(secondDomain.buckets.get(repoKey)?.inputTokens, 10)
  assert.equal(secondDomain.buckets.get(otherKey)?.inputTokens, 5)
  assert.equal(secondDomain.buckets.get(legacyKey)?.inputTokens, 15)
  assert.equal(secondDomain.buckets.records.size, 3)
  assert.equal(secondReads, 2)
  await secondFiber.dispose()

  await fiber.dispose()
})
