import test from 'node:test'
import assert from 'node:assert/strict'
import { parsePricingListParams } from '../src/host/index.ts'
import {
  DEFAULT_PRICING_LIST_LIMIT,
  MAX_PRICING_LIST_LIMIT,
  parseModelsDevPayload,
  queryPricingList,
} from '../src/host/pricing.ts'
import type { PricingModelEntry } from '../src/shared/types.ts'

const NOW = Date.UTC(2026, 5, 1)
const DAY_MS = 24 * 60 * 60 * 1000

function entry(
  providerId: string,
  modelId: string,
  extra: Partial<PricingModelEntry> = {},
): PricingModelEntry {
  return {
    providerId,
    providerName: providerId,
    modelId,
    name: modelId,
    ...extra,
  }
}

function dateOffset(daysAgo: number): string {
  return new Date(NOW - daysAgo * DAY_MS).toISOString().slice(0, 10)
}

test('pricing.list defaults to 100 items sorted by provider then model', () => {
  const entries: PricingModelEntry[] = []
  for (let index = 0; index < 150; index += 1) {
    const id = String(index).padStart(3, '0')
    entries.push(entry(`p${id}`, `m${id}`))
  }
  // Reverse the input to exercise sorting.
  entries.reverse()
  const result = queryPricingList(entries, 1234, {}, { now: NOW })
  assert.equal(result.updatedAt, 1234)
  assert.equal(result.total, 150)
  assert.equal(result.matched, 150)
  assert.equal(result.items.length, DEFAULT_PRICING_LIST_LIMIT)
  assert.deepEqual(result.items[0], {
    provider: 'p000',
    model: 'm000',
    input: null,
    output: null,
    cacheRead: null,
    cacheWrite: null,
  })
  assert.equal(result.items.at(-1)?.provider, 'p099')
  for (let index = 1; index < result.items.length; index += 1) {
    const left = result.items[index - 1]!
    const right = result.items[index]!
    assert.ok(
      left.provider < right.provider
      || (left.provider === right.provider && left.model <= right.model),
      `items out of order at index ${index}`,
    )
  }
})

test('pricing.list maps explicit zero and missing costs to numbers and nulls', () => {
  const entries = [
    entry('openai', 'paid', { cost: { input: 2, output: 8, cacheRead: 1, cacheWrite: 0 } }),
    entry('openai', 'free', { cost: { input: 0, output: 0 } }),
    entry('openai', 'no-cost'),
  ]
  const result = queryPricingList(entries, 5, {}, { now: NOW })
  assert.deepEqual(result.items, [
    { provider: 'openai', model: 'free', input: 0, output: 0, cacheRead: null, cacheWrite: null },
    { provider: 'openai', model: 'no-cost', input: null, output: null, cacheRead: null, cacheWrite: null },
    { provider: 'openai', model: 'paid', input: 2, output: 8, cacheRead: 1, cacheWrite: 0 },
  ])
})

test('pricing.list filters by provider, model, or provider/model ignoring case and whitespace', () => {
  const entries = [
    entry('openai', 'gpt-4o'),
    entry('openai', 'gpt-4o-mini'),
    entry('anthropic', 'claude-sonnet-4'),
    entry('google', 'gemini-2.5-pro'),
  ]
  const byProvider = queryPricingList(entries, 1, { query: '  Anthropic  ' }, { now: NOW })
  assert.equal(byProvider.total, 4)
  assert.equal(byProvider.matched, 1)
  assert.deepEqual(byProvider.items.map(item => `${item.provider}/${item.model}`), ['anthropic/claude-sonnet-4'])

  const byModel = queryPricingList(entries, 1, { query: 'SONNET' }, { now: NOW })
  assert.deepEqual(byModel.items.map(item => item.model), ['claude-sonnet-4'])

  const byJoined = queryPricingList(entries, 1, { query: 'openai/GP' }, { now: NOW })
  assert.deepEqual(byJoined.items.map(item => item.model), ['gpt-4o', 'gpt-4o-mini'])

  const blank = queryPricingList(entries, 1, { query: '   ' }, { now: NOW })
  assert.equal(blank.matched, 4)

  const noMatch = queryPricingList(entries, 1, { query: 'missing' }, { now: NOW })
  assert.equal(noMatch.matched, 0)
  assert.deepEqual(noMatch.items, [])
  assert.equal(noMatch.total, 4)
})

test('pricing.list returns an empty result for an empty catalog', () => {
  assert.deepEqual(queryPricingList([], null, {}, { now: NOW }), {
    updatedAt: null,
    total: 0,
    matched: 0,
    items: [],
  })
})

test('pricing.list clamps limit to 1..500 and defaults to 100', () => {
  const entries = Array.from({ length: 600 }, (_, index) => {
    const id = String(index).padStart(3, '0')
    return entry(`p${id}`, `m${id}`)
  })
  assert.equal(queryPricingList(entries, 1, {}, { now: NOW }).items.length, DEFAULT_PRICING_LIST_LIMIT)
  assert.equal(queryPricingList(entries, 1, { limit: 0 }, { now: NOW }).items.length, 1)
  assert.equal(queryPricingList(entries, 1, { limit: -10 }, { now: NOW }).items.length, 1)
  assert.equal(queryPricingList(entries, 1, { limit: 9999 }, { now: NOW }).items.length, MAX_PRICING_LIST_LIMIT)
  assert.equal(queryPricingList(entries, 1, { limit: 25 }, { now: NOW }).items.length, 25)
  assert.equal(queryPricingList(entries, 1, { limit: 2.9 }, { now: NOW }).items.length, 2)
  assert.equal(queryPricingList(entries, 1, { limit: Number.NaN }, { now: NOW }).items.length, DEFAULT_PRICING_LIST_LIMIT)
})

test('pricing.list only shows models released or updated within the last year', () => {
  const entries = [
    entry('openai', 'recent-release', { releaseDate: dateOffset(30) }),
    entry('openai', 'recent-update', { releaseDate: dateOffset(400), lastUpdated: dateOffset(10) }),
    entry('openai', 'old-release-and-update', { releaseDate: dateOffset(500), lastUpdated: dateOffset(400) }),
    entry('openai', 'old-release-only', { releaseDate: dateOffset(366) }),
    entry('openai', 'boundary', { releaseDate: dateOffset(364) }),
  ]
  const result = queryPricingList(entries, 9, {}, { now: NOW })
  assert.equal(result.total, 5)
  assert.equal(result.matched, 3)
  assert.deepEqual(result.items.map(item => item.model), ['boundary', 'recent-release', 'recent-update'])

  const limited = queryPricingList(entries, 9, { limit: 2 }, { now: NOW })
  assert.equal(limited.matched, 3)
  assert.equal(limited.items.length, 2)
})

test('pricing.list keeps legacy caches without date metadata unfiltered', () => {
  const legacy = [
    entry('openai', 'gpt-4o'),
    entry('anthropic', 'claude-sonnet-4'),
  ]
  const result = queryPricingList(legacy, 1, {}, { now: NOW })
  assert.equal(result.total, 2)
  assert.equal(result.matched, 2)
  assert.equal(result.items.length, 2)

  // Once a catalog carries dates, undated entries are still kept while old dated entries drop.
  const mixed = [
    entry('openai', 'undated'),
    entry('openai', 'old', { releaseDate: dateOffset(500) }),
    entry('openai', 'new', { releaseDate: dateOffset(5) }),
  ]
  assert.deepEqual(
    queryPricingList(mixed, 1, {}, { now: NOW }).items.map(item => item.model),
    ['new', 'undated'],
  )
})

test('pricing.list without a query returns only catalog entries matched by ledger usage', () => {
  const entries = [
    entry('openai', 'gpt-4o', { releaseDate: dateOffset(30) }),
    entry('openai', 'gpt-4o-mini', { releaseDate: dateOffset(30) }),
    entry('anthropic', 'claude-sonnet-4', { releaseDate: dateOffset(30) }),
    entry('openai', 'legacy-model', { releaseDate: dateOffset(500) }),
  ]
  const usedModels = [
    { provider: 'anthropic', model: 'claude-sonnet-4' },
    { provider: 'openai', model: 'gpt-4o' },
    { provider: 'openai', model: 'legacy-model' },
    { provider: 'custom', model: 'not-in-catalog' },
  ]
  const result = queryPricingList(entries, 7, {}, { now: NOW, usedModels })
  assert.equal(result.total, 4)
  assert.equal(result.matched, 3)
  assert.deepEqual(
    result.items.map(item => `${item.provider}/${item.model}`),
    ['anthropic/claude-sonnet-4', 'openai/gpt-4o', 'openai/legacy-model'],
  )

  const limited = queryPricingList(entries, 7, { limit: 1 }, { now: NOW, usedModels })
  assert.equal(limited.matched, 3)
  assert.equal(limited.items.length, 1)
})

test('pricing.list without a query does not fall back when used models match nothing', () => {
  const entries = [
    entry('openai', 'gpt-4o', { releaseDate: dateOffset(30) }),
    entry('anthropic', 'claude-sonnet-4', { releaseDate: dateOffset(30) }),
  ]
  const result = queryPricingList(entries, 1, {}, {
    now: NOW,
    usedModels: [{ provider: 'custom', model: 'mystery' }],
  })
  assert.equal(result.total, 2)
  assert.equal(result.matched, 0)
  assert.deepEqual(result.items, [])
})

test('pricing.list deduplicates ledger pairs that match the same catalog entry', () => {
  const entries = [
    entry('openai', 'gpt-4o', { releaseDate: dateOffset(30) }),
    entry('openai', 'gpt-4o-mini', { releaseDate: dateOffset(30) }),
  ]
  const result = queryPricingList(entries, 1, {}, {
    now: NOW,
    usedModels: [
      { provider: 'openai', model: 'gpt-4o' },
      { provider: 'openai', model: 'gpt-4o' },
    ],
  })
  assert.equal(result.matched, 1)
  assert.deepEqual(result.items.map(item => item.model), ['gpt-4o'])
})

test('pricing.list with a query searches the full recent catalog regardless of ledger usage', () => {
  const entries = [
    entry('openai', 'gpt-4o', { releaseDate: dateOffset(30) }),
    entry('anthropic', 'claude-sonnet-4', { releaseDate: dateOffset(30) }),
    entry('openai', 'old-model', { releaseDate: dateOffset(500) }),
  ]
  const usedModels = [{ provider: 'openai', model: 'gpt-4o' }]
  const result = queryPricingList(entries, 1, { query: 'sonnet' }, { now: NOW, usedModels })
  assert.equal(result.total, 3)
  assert.equal(result.matched, 1)
  assert.deepEqual(result.items.map(item => item.model), ['claude-sonnet-4'])

  const old = queryPricingList(entries, 1, { query: 'old' }, { now: NOW, usedModels })
  assert.equal(old.matched, 0)
})

test('pricing.list with an empty ledger and empty query falls back to the recent catalog', () => {
  const entries = [
    entry('openai', 'old-model', { releaseDate: dateOffset(500) }),
    entry('openai', 'b-model', { releaseDate: dateOffset(30) }),
    entry('anthropic', 'a-model', { releaseDate: dateOffset(30) }),
  ]
  for (const usedModels of [undefined, []]) {
    const result = queryPricingList(entries, 3, { limit: 2 }, { now: NOW, usedModels })
    assert.equal(result.total, 3)
    assert.equal(result.matched, 2)
    assert.deepEqual(
      result.items.map(item => `${item.provider}/${item.model}`),
      ['anthropic/a-model', 'openai/b-model'],
    )
  }
})

test('parseModelsDevPayload extracts release_date and last_updated when present', () => {
  const entries = parseModelsDevPayload({
    openai: {
      name: 'OpenAI',
      models: {
        dated: { name: 'Dated', release_date: '2025-01-02', last_updated: '2025-03-04' },
        undated: { name: 'Undated' },
      },
    },
  })
  const dated = entries.find(item => item.modelId === 'dated')
  assert.equal(dated?.releaseDate, '2025-01-02')
  assert.equal(dated?.lastUpdated, '2025-03-04')
  const undated = entries.find(item => item.modelId === 'undated')
  assert.equal(undated?.releaseDate, undefined)
  assert.equal(undated?.lastUpdated, undefined)
  assert.ok('releaseDate' in (undated ?? {}) === false)
  assert.ok('lastUpdated' in (undated ?? {}) === false)
})

test('parsePricingListParams defaults empty payloads and validates field types', () => {
  assert.deepEqual(parsePricingListParams(undefined), {})
  assert.deepEqual(parsePricingListParams(null), {})
  assert.deepEqual(parsePricingListParams({}), {})
  assert.deepEqual(parsePricingListParams({ query: 'gpt', limit: 10 }), { query: 'gpt', limit: 10 })
  assert.throws(() => parsePricingListParams('nope'), /object payload/u)
  assert.throws(() => parsePricingListParams({ query: 1 }), /query/u)
  assert.throws(() => parsePricingListParams({ limit: '10' }), /limit/u)
  assert.throws(() => parsePricingListParams({ limit: Number.POSITIVE_INFINITY }), /limit/u)
})
