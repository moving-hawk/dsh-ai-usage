import test from 'node:test'
import assert from 'node:assert/strict'
import {
  MODELS_DEV_API_URL,
  PricingCatalog,
  parseModelsDevPayload,
  type PricingStorage,
} from '../src/host/pricing.ts'
import type { PricingCatalogCache } from '../src/shared/types.ts'

function payload(): unknown {
  return {
    openai: {
      name: 'OpenAI',
      models: {
        'gpt-4o': {
          name: 'GPT-4o',
          family: 'gpt-4o',
          canonical_model_id: 'openai/gpt-4o',
          cost: { input: 2.5, output: 10, cache_read: 1.25, cache_write: 0, reasoning: 5 },
        },
        'free-model': { name: 'Free model', cost: { input: 0, output: 0 } },
        'zero-cache': { name: 'Zero cache', cost: { input: 0, output: 0, cache_read: 0 } },
        'no-cost': { name: 'Unknown price' },
        'partial-cost': { name: 'Partial', cost: { input: 1 } },
      },
    },
    anthropic: {
      models: {
        'claude-sonnet-4-20250514': {
          name: 'Claude Sonnet 4',
          canonical_model_id: 'anthropic/claude-sonnet-4',
        },
      },
    },
    brokenProvider: null,
    noModels: { name: 'No models' },
  }
}

function fakeResponse(body: unknown, init: { status?: number; etag?: string } = {}): Response {
  const status = init.status ?? 200
  const headers = new Headers()
  if (init.etag !== undefined) headers.set('etag', init.etag)
  if (status === 304) return new Response(null, { status, headers })
  return new Response(JSON.stringify(body), { status, headers })
}

interface FetchCall {
  url: string
  headers: Record<string, string>
}

function fakeFetch(responder: (call: FetchCall) => Response | Promise<Response>): {
  fetch: typeof fetch
  calls: FetchCall[]
} {
  const calls: FetchCall[] = []
  const impl = (async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const headers: Record<string, string> = {}
    if (init?.headers !== undefined) {
      for (const [key, value] of new Headers(init.headers)) headers[key] = value
    }
    const call = { url: String(input), headers }
    calls.push(call)
    return responder(call)
  }) as typeof fetch
  return { fetch: impl, calls }
}

class MemoryPricingStorage implements PricingStorage {
  value: PricingCatalogCache | undefined
  saves = 0
  failSave = false

  load(): PricingCatalogCache | undefined {
    return this.value
  }

  save(cache: PricingCatalogCache): void {
    this.saves += 1
    if (this.failSave) throw new Error('disk full')
    this.value = cache
  }
}

test('parseModelsDevPayload trims providers, models, and explicit zero prices', () => {
  const entries = parseModelsDevPayload(payload())
  assert.equal(entries.length, 6)

  const gpt = entries.find(item => item.modelId === 'gpt-4o')
  assert.deepEqual(gpt, {
    providerId: 'openai',
    providerName: 'OpenAI',
    modelId: 'gpt-4o',
    name: 'GPT-4o',
    family: 'gpt-4o',
    canonicalModelId: 'openai/gpt-4o',
    cost: { input: 2.5, output: 10, cacheRead: 1.25, cacheWrite: 0, reasoning: 5 },
  })

  const free = entries.find(item => item.modelId === 'free-model')
  assert.deepEqual(free?.cost, { input: 0, output: 0 })

  const zeroCache = entries.find(item => item.modelId === 'zero-cache')
  assert.deepEqual(zeroCache?.cost, { input: 0, output: 0, cacheRead: 0 })

  // Absent vs incomplete cost both stay undefined (unknown price).
  assert.equal(entries.find(item => item.modelId === 'no-cost')?.cost, undefined)
  assert.equal(entries.find(item => item.modelId === 'partial-cost')?.cost, undefined)
  assert.ok('cost' in (entries.find(item => item.modelId === 'no-cost') ?? {}) === false)

  const anthropic = entries.find(item => item.modelId === 'claude-sonnet-4-20250514')
  assert.equal(anthropic?.providerName, 'anthropic')
  assert.equal(anthropic?.canonicalModelId, 'anthropic/claude-sonnet-4')
  assert.equal(anthropic?.cost, undefined)
})

test('parseModelsDevPayload rejects non-object roots', () => {
  assert.throws(() => parseModelsDevPayload(null), TypeError)
  assert.throws(() => parseModelsDevPayload('nope'), TypeError)
  assert.throws(() => parseModelsDevPayload([]), TypeError)
  assert.deepEqual(parseModelsDevPayload({}), [])
})

test('refresh fetches, trims, persists, and caches until TTL expiry', async () => {
  let now = 1_000_000
  const storage = new MemoryPricingStorage()
  const { fetch, calls } = fakeFetch(() => fakeResponse(payload(), { etag: '"catalog-1"' }))
  const catalog = new PricingCatalog({ storage, fetch, now: () => now })
  assert.equal(await catalog.loadCache(), undefined)
  assert.deepEqual(catalog.getMeta(), { fetchedAt: null, modelCount: 0 })

  const result = await catalog.refresh(false)
  assert.deepEqual(result, { ok: true, modelCount: 6, fetchedAt: 1_000_000, fromCache: false })
  assert.equal(calls.length, 1)
  assert.equal(calls[0]?.url, MODELS_DEV_API_URL)
  assert.equal(calls[0]?.headers.accept, 'application/json')
  assert.equal(calls[0]?.headers['if-none-match'], undefined)
  assert.equal(storage.value?.etag, '"catalog-1"')
  assert.equal(storage.value?.models.length, 6)
  assert.deepEqual(catalog.getMeta(), { fetchedAt: 1_000_000, modelCount: 6 })
  assert.equal(catalog.isFresh(), true)

  // Still fresh: no network call, result comes from cache.
  now += 60_000
  const cached = await catalog.refresh(false)
  assert.deepEqual(cached, { ok: true, modelCount: 6, fetchedAt: 1_000_000, fromCache: true })
  assert.equal(calls.length, 1)
})

test('expired cache sends If-None-Match and a 304 only bumps fetchedAt', async () => {
  let now = 2_000_000
  const storage = new MemoryPricingStorage()
  const { fetch, calls } = fakeFetch((call) => {
    if (calls.length === 1) return fakeResponse(payload(), { etag: '"v1"' })
    assert.equal(call.headers['if-none-match'], '"v1"')
    return fakeResponse(null, { status: 304 })
  })
  const catalog = new PricingCatalog({ storage, fetch, now: () => now, ttlMs: 1_000 })
  await catalog.refresh(false)
  assert.equal(calls.length, 1)

  now += 2_000
  assert.equal(catalog.isFresh(), false)
  const before = catalog.getEntries()
  const result = await catalog.refresh(false)
  assert.deepEqual(result, { ok: true, modelCount: 6, fetchedAt: 2_002_000, fromCache: true })
  assert.equal(calls.length, 2)
  assert.equal(catalog.getMeta().fetchedAt, 2_002_000)
  assert.equal(catalog.getEntries(), before)
  assert.equal(storage.value?.etag, '"v1"')
  assert.equal(storage.value?.fetchedAt, 2_002_000)
  assert.equal(catalog.isFresh(), true)
})

test('force refresh revalidates a fresh cache with its ETag', async () => {
  const storage = new MemoryPricingStorage()
  const { fetch, calls } = fakeFetch(() => fakeResponse(payload(), { etag: '"forced"' }))
  const catalog = new PricingCatalog({ storage, fetch, now: () => 5_000 })
  await catalog.refresh(false)
  await catalog.refresh(true)
  assert.equal(calls.length, 2)
  assert.equal(calls[1]?.headers['if-none-match'], '"forced"')
  assert.equal(catalog.getCache()?.etag, '"forced"')
})

test('failed refresh keeps the previous cache and reports the failure', async () => {
  let now = 10_000
  const storage = new MemoryPricingStorage()
  let fail = false
  const { fetch } = fakeFetch(() => {
    if (fail) return fakeResponse({ error: 'down' }, { status: 503 })
    return fakeResponse(payload(), { etag: '"v1"' })
  })
  const errors: unknown[] = []
  const catalog = new PricingCatalog({
    storage,
    fetch,
    now: () => now,
    onError: (error) => errors.push(error),
  })
  await catalog.refresh(false)
  const previous = catalog.getCache()
  fail = true
  now = 20_000
  const result = await catalog.refresh(true)
  assert.deepEqual(result, { ok: false, modelCount: 6, fetchedAt: 10_000, fromCache: true })
  assert.equal(catalog.getCache(), previous)
  assert.equal(catalog.getMeta().modelCount, 6)
  assert.equal(errors.length, 1)
  assert.match(catalog.lastError ?? '', /HTTP 503/u)
})

test('network failure without a cache leaves an empty catalog', async () => {
  const errors: unknown[] = []
  const { fetch } = fakeFetch(() => Promise.reject(new Error('offline')))
  const catalog = new PricingCatalog({ fetch, onError: (error) => errors.push(error) })
  const result = await catalog.refresh(false)
  assert.deepEqual(result, { ok: false, modelCount: 0, fetchedAt: 0, fromCache: false })
  assert.deepEqual(catalog.getMeta(), { fetchedAt: null, modelCount: 0 })
  assert.deepEqual(catalog.getEntries(), [])
  assert.equal(errors.length, 1)
})

test('malformed or empty payloads do not replace the cached catalog', async () => {
  const storage = new MemoryPricingStorage()
  let body: unknown = payload()
  const { fetch } = fakeFetch(() => fakeResponse(body, { etag: '"v1"' }))
  const catalog = new PricingCatalog({ storage, fetch, now: () => 1 })
  await catalog.refresh(false)
  const previous = catalog.getCache()

  for (const nextBody of [{}, { openai: { models: {} } }, 'not-json-object']) {
    body = nextBody
    const result = await catalog.refresh(true)
    assert.equal(result.ok, false)
    assert.equal(result.fromCache, true)
    assert.equal(result.modelCount, 6)
    assert.equal(catalog.getCache(), previous)
  }
})

test('loadCache restores a persisted cache and ignores malformed values', async () => {
  const storage = new MemoryPricingStorage()
  const cache: PricingCatalogCache = {
    etag: '"saved"',
    fetchedAt: 777,
    models: parseModelsDevPayload(payload()),
  }
  storage.value = cache
  const catalog = new PricingCatalog({ storage })
  assert.equal(await catalog.loadCache(), cache)
  assert.deepEqual(catalog.getMeta(), { fetchedAt: 777, modelCount: 6 })

  const bad = new MemoryPricingStorage()
  bad.value = { fetchedAt: 'nope' } as unknown as PricingCatalogCache
  const loadedBad = new PricingCatalog({ storage: bad })
  assert.equal(await loadedBad.loadCache(), undefined)
  assert.deepEqual(loadedBad.getMeta(), { fetchedAt: null, modelCount: 0 })
})

test('save errors keep the in-memory catalog and are reported', async () => {
  const storage = new MemoryPricingStorage()
  storage.failSave = true
  const errors: unknown[] = []
  const { fetch } = fakeFetch(() => fakeResponse(payload(), { etag: '"v1"' }))
  const catalog = new PricingCatalog({
    storage,
    fetch,
    now: () => 3_000,
    onError: (error) => errors.push(error),
  })
  const result = await catalog.refresh(false)
  assert.deepEqual(result, { ok: true, modelCount: 6, fetchedAt: 3_000, fromCache: false })
  assert.equal(catalog.getEntries().length, 6)
  assert.equal(errors.length, 1)
  assert.match(catalog.lastError ?? '', /disk full/u)
})

test('concurrent refreshes share one in-flight request', async () => {
  const storage = new MemoryPricingStorage()
  let release: (() => void) | undefined
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const { fetch, calls } = fakeFetch(async () => {
    await gate
    return fakeResponse(payload(), { etag: '"v1"' })
  })
  const catalog = new PricingCatalog({ storage, fetch, now: () => 1 })
  const first = catalog.refresh(false)
  const second = catalog.refresh(true)
  assert.equal(calls.length, 1)
  release?.()
  const [a, b] = await Promise.all([first, second])
  assert.equal(a.ok, true)
  assert.equal(b.ok, true)
  assert.equal(calls.length, 1)
})
