import test from 'node:test'
import assert from 'node:assert/strict'
import {
  EMPTY_PRICING_CACHE,
  LegacyGlobalPort,
  aiUsageDomain,
  aiUsagePricingDomain,
  hasPricingCacheData,
  migrateLegacyPricing,
  type LegacyUsageGlobal,
  type PendingLedgerBatch,
} from '../src/host/domain.ts'
import { PricingCatalog, parseModelsDevPayload } from '../src/host/pricing.ts'
import type { PricingCatalogCache } from '../src/shared/types.ts'

function cache(tag = 'legacy'): PricingCatalogCache {
  return {
    etag: `"${tag}"`,
    fetchedAt: 123_456,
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

function newerCache(): PricingCatalogCache {
  return {
    fetchedAt: 999_999,
    models: [
      {
        providerId: 'anthropic',
        providerName: 'Anthropic',
        modelId: 'claude-sonnet-4',
        name: 'Claude Sonnet 4',
        cost: { input: 3, output: 15 },
      },
    ],
  }
}

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve: (() => void) | undefined
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve: () => resolve?.() }
}

class MemoryGlobal<T extends PricingCatalogCache = PricingCatalogCache> {
  value: T
  readonly sets: T[] = []
  failNext = false
  gate: Promise<void> | undefined
  onSet: (() => void) | undefined

  constructor(initial: T) {
    this.value = structuredClone(initial)
  }

  get(): T {
    return this.value
  }

  async set(value: T): Promise<void> {
    this.sets.push(structuredClone(value))
    this.onSet?.()
    if (this.gate !== undefined) await this.gate
    if (this.failNext) {
      this.failNext = false
      throw new Error('storage write failed')
    }
    this.value = structuredClone(value)
  }

  async update(transform: (current: T) => T): Promise<void> {
    const next = transform(this.value)
    if (next !== this.value) await this.set(next)
  }
}

const PENDING: PendingLedgerBatch = {
  buckets: [
    {
      hourEpochMs: Date.UTC(2025, 0, 1, 10),
      provider: 'openai',
      model: 'gpt-4o',
      inputTokens: 1,
      outputTokens: 2,
      cacheReadTokens: 3,
      cacheWriteTokens: 4,
      reasoningTokens: 5,
      requests: 6,
      updatedAt: 7,
    },
  ],
  cursors: [
    { sessionId: 'a', lastSeq: 1, lastProvider: 'openai', lastModel: 'gpt-4o', updatedAt: 7 },
  ],
}

test('domain specs preserve ai_usage buckets/cursors and isolate pricing', () => {
  assert.equal(aiUsageDomain.name, 'ai_usage')
  assert.equal(aiUsageDomain.version, 1)
  assert.deepEqual(Object.keys(aiUsageDomain.tables).sort(), ['buckets', 'cursors'])
  assert.equal(aiUsageDomain.global.initial, EMPTY_PRICING_CACHE)

  assert.equal(aiUsagePricingDomain.name, 'ai_usage_pricing')
  assert.equal(aiUsagePricingDomain.version, 1)
  assert.deepEqual(aiUsagePricingDomain.tables, {})
  assert.equal(aiUsagePricingDomain.global.initial, EMPTY_PRICING_CACHE)

  // Existing bucket/cursor records and the old global cache still validate.
  const bucket = {
    hourEpochMs: Date.UTC(2025, 0, 1, 10),
    provider: 'openai',
    model: 'gpt-4o',
    inputTokens: 1,
    outputTokens: 2,
    cacheReadTokens: 3,
    cacheWriteTokens: 4,
    reasoningTokens: 5,
    requests: 6,
    updatedAt: 7,
  }
  assert.equal(aiUsageDomain.tables.buckets.valueSchema.safeParse(bucket).success, true)
  const cursor = { sessionId: 's1', lastSeq: 2, lastProvider: 'openai', lastModel: 'gpt-4o', updatedAt: 7 }
  assert.equal(aiUsageDomain.tables.cursors.valueSchema.safeParse(cursor).success, true)
  const scannedCursor = { ...cursor, scannedEventCount: 2, scannedSizeBytes: 4096 }
  assert.equal(aiUsageDomain.tables.cursors.valueSchema.safeParse(scannedCursor).success, true)
  assert.equal(
    aiUsageDomain.global.schema.safeParse({
      ...cache(),
      pendingBatch: { ...PENDING, cursors: [scannedCursor] },
    }).success,
    true,
  )
  assert.equal(aiUsageDomain.global.schema.safeParse(cache()).success, true)
  assert.equal(aiUsageDomain.global.schema.safeParse({ ...cache(), pendingBatch: PENDING }).success, true)
  assert.equal(aiUsageDomain.global.schema.safeParse({ fetchedAt: 0, models: [] }).success, true)
  assert.equal(aiUsagePricingDomain.global.schema.safeParse(cache()).success, true)
  assert.equal(aiUsagePricingDomain.global.schema.safeParse({ ...cache(), pendingBatch: PENDING }).success, false)
  assert.equal(hasPricingCacheData(cache()), true)
  assert.equal(hasPricingCacheData(EMPTY_PRICING_CACHE), false)
})

test('parsed models.dev pricing cache survives JSON serialization and restart schema readback', async () => {
  const rawPayload = {
    openai: {
      name: 'OpenAI',
      models: {
        'gpt-4o': {
          name: 'GPT-4o',
          family: 'gpt-4o',
          canonical_model_id: 'openai/gpt-4o',
          release_date: '2024-05-13',
          last_updated: '2025-03-27',
          cost: { input: 2.5, output: 10, cache_read: 1.25, cache_write: 0, reasoning: 5 },
        },
        'release-only': {
          name: 'Release Only',
          release_date: '2025-01-15',
          cost: { input: 0, output: 0 },
        },
        'updated-only': {
          name: 'Updated Only',
          last_updated: '2025-06-01',
        },
        undated: {
          name: 'Undated',
        },
      },
    },
  }

  let persistedJson: string | undefined
  const writer = new PricingCatalog({
    storage: {
      load: () => undefined,
      save: (snapshot) => {
        persistedJson = JSON.stringify(snapshot)
      },
    },
    fetch: (async () => new Response(JSON.stringify(rawPayload), {
      status: 200,
      headers: { etag: '"v-dates"' },
    })) as typeof fetch,
    now: () => 1_750_000_000_000,
  })

  const refreshResult = await writer.refresh(false)
  assert.equal(refreshResult.ok, true)
  assert.equal(refreshResult.modelCount, 4)
  assert.equal(typeof persistedJson, 'string')

  const restartedGlobal: unknown = JSON.parse(persistedJson!)
  const pricingParsed = aiUsagePricingDomain.global.schema.safeParse(restartedGlobal)
  assert.equal(pricingParsed.success, true)
  const legacyParsed = aiUsageDomain.global.schema.safeParse(restartedGlobal)
  assert.equal(legacyParsed.success, true)

  if (!pricingParsed.success) return
  assert.deepEqual(pricingParsed.data.models, parseModelsDevPayload(rawPayload))
  const gpt = pricingParsed.data.models.find(item => item.modelId === 'gpt-4o')
  assert.equal(gpt?.releaseDate, '2024-05-13')
  assert.equal(gpt?.lastUpdated, '2025-03-27')
  const releaseOnly = pricingParsed.data.models.find(item => item.modelId === 'release-only')
  assert.equal(releaseOnly?.releaseDate, '2025-01-15')
  assert.equal(releaseOnly?.lastUpdated, undefined)
  const updatedOnly = pricingParsed.data.models.find(item => item.modelId === 'updated-only')
  assert.equal(updatedOnly?.releaseDate, undefined)
  assert.equal(updatedOnly?.lastUpdated, '2025-06-01')

  const restartedCatalog = new PricingCatalog({
    storage: {
      load: () => pricingParsed.data,
      save: () => undefined,
    },
  })
  const loaded = await restartedCatalog.loadCache()
  assert.deepEqual(loaded, pricingParsed.data)
})

test('pricing schemas accept legacy entries without date fields and validate date field types', () => {
  const legacyWithoutDates: PricingCatalogCache = {
    etag: '"legacy-no-dates"',
    fetchedAt: 500_000,
    models: [
      {
        providerId: 'openai',
        providerName: 'OpenAI',
        modelId: 'gpt-4o',
        name: 'GPT-4o',
        family: 'gpt-4o',
        canonicalModelId: 'openai/gpt-4o',
        cost: { input: 2.5, output: 10 },
      },
      {
        providerId: 'anthropic',
        providerName: 'Anthropic',
        modelId: 'claude-sonnet-4',
        name: 'Claude Sonnet 4',
      },
    ],
  }

  assert.equal(aiUsagePricingDomain.global.schema.safeParse(legacyWithoutDates).success, true)
  assert.equal(aiUsageDomain.global.schema.safeParse(legacyWithoutDates).success, true)

  const badDateCases: unknown[] = [
    {
      fetchedAt: 1,
      models: [{ providerId: 'p', providerName: 'P', modelId: 'm', name: 'M', releaseDate: 20250101 }],
    },
    {
      fetchedAt: 1,
      models: [{ providerId: 'p', providerName: 'P', modelId: 'm', name: 'M', lastUpdated: null }],
    },
  ]
  for (const invalid of badDateCases) {
    assert.equal(aiUsagePricingDomain.global.schema.safeParse(invalid).success, false)
    assert.equal(aiUsageDomain.global.schema.safeParse(invalid).success, false)
  }
})

test('pricing schemas stay strict and reject unknown fields on model entries', () => {
  const baseEntry = {
    providerId: 'openai',
    providerName: 'OpenAI',
    modelId: 'gpt-4o',
    name: 'GPT-4o',
    releaseDate: '2024-05-13',
    lastUpdated: '2025-03-27',
  }
  const unknownFieldEntries: unknown[] = [
    { ...baseEntry, unexpectedField: 'boom' },
    { ...baseEntry, release_date: '2024-05-13' },
    { ...baseEntry, last_updated: '2025-03-27' },
  ]
  for (const entry of unknownFieldEntries) {
    const candidate = { fetchedAt: 1, models: [entry] }
    assert.equal(aiUsagePricingDomain.global.schema.safeParse(candidate).success, false)
    assert.equal(aiUsageDomain.global.schema.safeParse(candidate).success, false)
  }
})

test('legacy pricing is cleared only after the new-domain copy is durably persisted', async () => {
  const legacy = new MemoryGlobal<LegacyUsageGlobal>(cache())
  const pricing = new MemoryGlobal<PricingCatalogCache>(EMPTY_PRICING_CACHE)
  const gate = deferred()
  const order: string[] = []
  pricing.gate = gate.promise
  pricing.onSet = () => order.push('pricing:set')
  legacy.onSet = () => order.push('legacy:set')

  const migration = migrateLegacyPricing(legacy, pricing)
  assert.deepEqual(order, ['pricing:set'])
  assert.equal(legacy.sets.length, 0)
  assert.deepEqual(legacy.value, cache())
  assert.deepEqual(pricing.value, EMPTY_PRICING_CACHE)

  gate.resolve()
  const result = await migration
  assert.deepEqual(result, { pending: false, migrated: true, cleared: true })
  assert.deepEqual(order, ['pricing:set', 'legacy:set'])
  assert.deepEqual(pricing.value, cache())
  assert.deepEqual(legacy.value, EMPTY_PRICING_CACHE)
})

test('failed copy keeps legacy pricing untouched and retries on the next attempt', async () => {
  const legacy = new MemoryGlobal<LegacyUsageGlobal>(cache())
  const pricing = new MemoryGlobal<PricingCatalogCache>(EMPTY_PRICING_CACHE)
  pricing.failNext = true

  const first = await migrateLegacyPricing(legacy, pricing)
  assert.equal(first.pending, true)
  assert.equal(first.migrated, false)
  assert.equal(first.cleared, false)
  assert.match(first.error instanceof Error ? first.error.message : '', /storage write failed/u)
  assert.deepEqual(legacy.value, cache())
  assert.equal(legacy.sets.length, 0)
  assert.deepEqual(pricing.value, EMPTY_PRICING_CACHE)

  const second = await migrateLegacyPricing(legacy, pricing)
  assert.deepEqual(second, { pending: false, migrated: true, cleared: true })
  assert.deepEqual(pricing.value, cache())
  assert.deepEqual(legacy.value, EMPTY_PRICING_CACHE)
  assert.equal(pricing.sets.length, 2)
  assert.equal(legacy.sets.length, 1)
})

test('failed legacy clear leaves the copy in place and retries without overwriting newer pricing', async () => {
  const legacy = new MemoryGlobal<LegacyUsageGlobal>(cache())
  const pricing = new MemoryGlobal<PricingCatalogCache>(EMPTY_PRICING_CACHE)
  legacy.failNext = true

  const first = await migrateLegacyPricing(legacy, pricing)
  assert.equal(first.pending, true)
  assert.equal(first.migrated, true)
  assert.equal(first.cleared, false)
  assert.deepEqual(pricing.value, cache())
  assert.deepEqual(legacy.value, cache())

  // Pricing independently advances before the retry: the retry must only clear
  // the legacy slot and must not overwrite the newer catalog.
  const newer = newerCache()
  pricing.value = structuredClone(newer)
  const second = await migrateLegacyPricing(legacy, pricing)
  assert.deepEqual(second, { pending: false, migrated: false, cleared: true })
  assert.deepEqual(pricing.value, newer)
  assert.deepEqual(legacy.value, EMPTY_PRICING_CACHE)
  assert.equal(pricing.sets.length, 1)
  assert.equal(legacy.sets.length, 2)
})

test('left-over legacy pricing is cleared without overwriting existing pricing data', async () => {
  const legacy = new MemoryGlobal<LegacyUsageGlobal>(cache())
  const newer = newerCache()
  const pricing = new MemoryGlobal<PricingCatalogCache>(newer)
  const result = await migrateLegacyPricing(legacy, pricing)
  assert.deepEqual(result, { pending: false, migrated: false, cleared: true })
  assert.deepEqual(pricing.value, newer)
  assert.equal(pricing.sets.length, 0)
  assert.deepEqual(legacy.value, EMPTY_PRICING_CACHE)
})

test('an empty legacy global causes no writes', async () => {
  const legacy = new MemoryGlobal<LegacyUsageGlobal>({ ...EMPTY_PRICING_CACHE })
  const pricing = new MemoryGlobal<PricingCatalogCache>(EMPTY_PRICING_CACHE)
  const result = await migrateLegacyPricing(legacy, pricing)
  assert.deepEqual(result, { pending: false, migrated: false, cleared: false })
  assert.equal(legacy.sets.length, 0)
  assert.equal(pricing.sets.length, 0)
})

test('clearing legacy pricing preserves pendingBatch and never copies it into the pricing domain', async () => {
  const legacy = new MemoryGlobal<LegacyUsageGlobal>({ ...cache(), pendingBatch: PENDING })
  const pricing = new MemoryGlobal<PricingCatalogCache>(EMPTY_PRICING_CACHE)
  const result = await migrateLegacyPricing(legacy, pricing)
  assert.deepEqual(result, { pending: false, migrated: true, cleared: true })
  assert.deepEqual(pricing.value, cache())
  assert.equal('pendingBatch' in pricing.value, false)
  assert.deepEqual(legacy.value, {
    fetchedAt: 0,
    models: [],
    pendingBatch: PENDING,
  })
})

test('a legacy global holding only a pendingBatch does not trigger a pricing copy or clear', async () => {
  const legacy = new MemoryGlobal<LegacyUsageGlobal>({
    fetchedAt: 0,
    models: [],
    pendingBatch: PENDING,
  })
  const pricing = new MemoryGlobal<PricingCatalogCache>(EMPTY_PRICING_CACHE)
  const result = await migrateLegacyPricing(legacy, pricing)
  assert.deepEqual(result, { pending: false, migrated: false, cleared: false })
  assert.equal(pricing.sets.length, 0)
  assert.equal(legacy.sets.length, 0)
  assert.deepEqual(legacy.value.pendingBatch, PENDING)
})

test('LegacyGlobalPort serializes pricing clear with batch-log updates without clobbering either', async () => {
  const legacy = new MemoryGlobal<LegacyUsageGlobal>(cache())
  const pricing = new MemoryGlobal<PricingCatalogCache>(EMPTY_PRICING_CACHE)
  const port = new LegacyGlobalPort(legacy)
  const pendingBatch: PendingLedgerBatch = structuredClone(PENDING)

  await Promise.all([
    migrateLegacyPricing(port, pricing),
    port.update(current => ({ ...current, pendingBatch })),
  ])
  assert.deepEqual(port.get(), {
    fetchedAt: 0,
    models: [],
    pendingBatch,
  })
  assert.deepEqual(pricing.get(), cache())

  // Clearing the batch log keeps the (cleared) legacy pricing fields intact.
  await port.update((current) => {
    const { pendingBatch: _dropped, ...rest } = current
    return rest
  })
  assert.deepEqual(port.get(), { fetchedAt: 0, models: [] })
})

test('fallback legacy handle without update still preserves pendingBatch when clearing', async () => {
  let value: LegacyUsageGlobal = { ...cache(), pendingBatch: PENDING }
  const sets: LegacyUsageGlobal[] = []
  const legacy = {
    get: (): LegacyUsageGlobal => value,
    set: async (next: LegacyUsageGlobal): Promise<void> => {
      sets.push(structuredClone(next))
      value = structuredClone(next)
    },
  }
  const pricing = new MemoryGlobal<PricingCatalogCache>(EMPTY_PRICING_CACHE)
  const result = await migrateLegacyPricing(legacy, pricing)
  assert.deepEqual(result, { pending: false, migrated: true, cleared: true })
  assert.equal(sets.length, 1)
  assert.deepEqual(sets[0], { fetchedAt: 0, models: [], pendingBatch: PENDING })
  assert.deepEqual(pricing.get(), cache())
})
