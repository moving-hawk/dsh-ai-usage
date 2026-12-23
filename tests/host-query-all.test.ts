import test from 'node:test'
import assert from 'node:assert/strict'
import { ModelMatcher } from '../src/host/matcher.ts'
import { queryUsage } from '../src/host/query.ts'
import type { HourBucket, PricingModelEntry, UsagePricingMeta } from '../src/shared/types.ts'

const UTC = (year: number, month: number, day: number, hour = 0, minute = 0): number =>
  Date.UTC(year, month - 1, day, hour, minute)

const META: UsagePricingMeta = { fetchedAt: 123, modelCount: 1 }

const CATALOG: PricingModelEntry[] = [
  {
    providerId: 'openai',
    providerName: 'OpenAI',
    modelId: 'gpt-4o',
    name: 'GPT-4o',
    cost: { input: 2, output: 10 },
  },
]

function bucket(overrides: Partial<HourBucket> & Pick<HourBucket, 'hourEpochMs'>): HourBucket {
  return {
    provider: 'openai',
    model: 'gpt-4o',
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 0,
    updatedAt: 1,
    ...overrides,
  }
}

test('all covers every recorded day from the earliest bucket to now with day granularity by default', () => {
  const buckets = [
    bucket({ hourEpochMs: UTC(2025, 1, 1, 10), inputTokens: 1_000_000, requests: 1 }),
    bucket({ hourEpochMs: UTC(2025, 1, 3, 2), inputTokens: 500_000, requests: 1 }),
  ]
  const now = UTC(2025, 1, 5, 7, 20)
  const result = queryUsage(buckets, new ModelMatcher(CATALOG), META, {
    range: 'all',
    tzOffsetMinutes: 0,
  }, now)

  assert.deepEqual(
    result.series.map(point => point.bucketMs),
    [
      UTC(2025, 1, 1),
      UTC(2025, 1, 2),
      UTC(2025, 1, 3),
      UTC(2025, 1, 4),
      UTC(2025, 1, 5),
    ],
  )
  assert.equal(result.series[0]!.inputTokens, 1_000_000)
  assert.equal(result.series[1]!.inputTokens, 0)
  assert.equal(result.series[1]!.costUsd, 0)
  assert.equal(result.series[2]!.inputTokens, 500_000)
  assert.equal(result.series[3]!.inputTokens, 0)
  assert.equal(result.series[4]!.inputTokens, 0)

  assert.equal(result.summary.inputTokens, 1_500_000)
  assert.equal(result.summary.requests, 2)
  assert.equal(result.summary.totalTokens, 1_500_000)
  assert.equal(result.summary.costUsd, 3)
  assert.equal(result.breakdown.length, 1)
  assert.equal(result.breakdown[0]!.inputTokens, 1_500_000)
  assert.equal(result.breakdown[0]!.costUsd, 3)
  assert.deepEqual(result.breakdown[0]!.unitPricing, { input: 2, output: 10 })
})

test('all respects explicit hour granularity across multiple days', () => {
  const buckets = [
    bucket({ hourEpochMs: UTC(2025, 1, 1, 10), inputTokens: 1_000_000, requests: 1 }),
    bucket({ hourEpochMs: UTC(2025, 1, 3, 2), inputTokens: 500_000, requests: 1 }),
  ]
  const now = UTC(2025, 1, 3, 5, 30)
  const result = queryUsage(buckets, new ModelMatcher(CATALOG), META, {
    range: 'all',
    granularity: 'hour',
    tzOffsetMinutes: 0,
  }, now)

  assert.equal(result.series.length, 44)
  assert.equal(result.series[0]!.bucketMs, UTC(2025, 1, 1, 10))
  assert.equal(result.series[43]!.bucketMs, UTC(2025, 1, 3, 5))
  assert.equal(result.series[0]!.inputTokens, 1_000_000)
  const second = result.series.find(point => point.bucketMs === UTC(2025, 1, 3, 2))
  assert.equal(second?.inputTokens, 500_000)
  assert.equal(result.summary.inputTokens, 1_500_000)
  assert.equal(result.summary.requests, 2)
  assert.equal(result.series.reduce((sum, point) => sum + point.inputTokens, 0), 1_500_000)
})

test('all aligns day buckets to the client timezone offset', () => {
  const buckets = [
    bucket({ hourEpochMs: UTC(2025, 1, 1, 16), inputTokens: 100, requests: 1 }),
  ]
  const now = UTC(2025, 1, 2, 17)
  const result = queryUsage(buckets, new ModelMatcher(CATALOG), META, {
    range: 'all',
    tzOffsetMinutes: 480,
  }, now)

  assert.deepEqual(
    result.series.map(point => point.bucketMs),
    [UTC(2025, 1, 1, 16), UTC(2025, 1, 2, 16)],
  )
  assert.equal(result.series[0]!.inputTokens, 100)
  assert.equal(result.series[1]!.inputTokens, 0)
  assert.equal(result.summary.inputTokens, 100)
})

test('all falls back to today for an empty ledger', () => {
  const now = UTC(2025, 1, 5, 7, 20)
  const matcher = new ModelMatcher([])
  const metadata: UsagePricingMeta = { fetchedAt: null, modelCount: 0 }

  const daily = queryUsage([], matcher, metadata, {
    range: 'all',
    tzOffsetMinutes: 480,
  }, now)
  assert.equal(daily.series.length, 1)
  // Local Jan 5 00:00 at UTC+8 is Jan 4 16:00 UTC.
  assert.equal(daily.series[0]!.bucketMs, UTC(2025, 1, 4, 16))
  assert.equal(daily.series[0]!.totalTokens, 0)
  assert.equal(daily.series[0]!.requests, 0)
  assert.equal(daily.summary.totalTokens, 0)
  assert.equal(daily.summary.costUsd, 0)
  assert.deepEqual(daily.breakdown, [])
  assert.deepEqual(daily.filters, { providers: [], models: [], modelsByProvider: {}, workdirs: [] })

  const hourly = queryUsage([], matcher, metadata, {
    range: 'all',
    granularity: 'hour',
    tzOffsetMinutes: 480,
  }, now)
  assert.equal(hourly.series.length, 16)
  assert.equal(hourly.series[0]!.bucketMs, UTC(2025, 1, 4, 16))
  assert.equal(hourly.series[15]!.bucketMs, UTC(2025, 1, 5, 7))
  assert.ok(hourly.series.every(point => point.totalTokens === 0 && point.requests === 0))
})

test('all ignores supplied bounds and accepts provider/model filters', () => {
  const buckets = [
    bucket({ hourEpochMs: UTC(2025, 1, 1, 10), inputTokens: 100, requests: 1 }),
    bucket({
      hourEpochMs: UTC(2025, 1, 2, 10),
      provider: 'other',
      model: 'other-model',
      inputTokens: 200,
      requests: 1,
    }),
  ]
  const now = UTC(2025, 1, 3, 8)
  const result = queryUsage(buckets, new ModelMatcher(CATALOG), META, {
    range: 'all',
    startMs: 1,
    endMs: 2,
    tzOffsetMinutes: 0,
    provider: 'openai',
  }, now)

  assert.equal(result.summary.inputTokens, 100)
  assert.equal(result.summary.requests, 1)
  assert.deepEqual(
    result.series.map(point => point.bucketMs),
    [UTC(2025, 1, 1), UTC(2025, 1, 2), UTC(2025, 1, 3)],
  )
  assert.deepEqual(result.filters.providers, ['openai', 'other'])
  assert.equal(result.breakdown.length, 1)
  assert.equal(result.breakdown[0]!.provider, 'openai')
})
