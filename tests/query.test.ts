import test from 'node:test'
import assert from 'node:assert/strict'
import { ModelMatcher } from '../src/host/matcher.ts'
import { queryUsage } from '../src/host/query.ts'
import type {
  HourBucket,
  PricingModelEntry,
  UsagePricingMeta,
  UsageSeriesPoint,
  UsageSource,
} from '../src/shared/types.ts'

const UTC = (year: number, month: number, day: number, hour = 0, minute = 0): number =>
  Date.UTC(year, month - 1, day, hour, minute)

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

function catalog(): PricingModelEntry[] {
  return [
    {
      providerId: 'openai',
      providerName: 'OpenAI',
      modelId: 'gpt-4o',
      name: 'GPT-4o',
      cost: { input: 2, output: 10 },
    },
    {
      providerId: 'anthropic',
      providerName: 'Anthropic',
      modelId: 'claude-sonnet-4-20250514',
      name: 'Claude Sonnet 4',
      cost: { input: 3, output: 15 },
    },
  ]
}

const META: UsagePricingMeta = { fetchedAt: 123_456, modelCount: 2 }

function assertClose(actual: number, expected: number): void {
  assert.ok(Math.abs(actual - expected) < 1e-9, `expected ${expected}, got ${actual}`)
}

test('groups by UTC+8 calendar day and aligns the series start to local midnight', () => {
  const buckets = [
    bucket({ hourEpochMs: UTC(2025, 1, 1, 16), inputTokens: 1_000, outputTokens: 100, requests: 1 }),
    bucket({ hourEpochMs: UTC(2025, 1, 1, 17), inputTokens: 500, outputTokens: 50, requests: 1 }),
  ]
  const matcher = new ModelMatcher(catalog())
  const result = queryUsage(buckets, matcher, META, {
    startMs: UTC(2025, 1, 1, 16),
    endMs: UTC(2025, 1, 2, 15, 59),
    granularity: 'day',
    tzOffsetMinutes: 480,
  })
  assert.equal(result.series.length, 1)
  const point = result.series[0]!
  // Local Jan 2 00:00 (UTC+8) is Jan 1 16:00 UTC.
  assert.equal(point.bucketMs, UTC(2025, 1, 1, 16))
  assert.equal(point.inputTokens, 1_500)
  assert.equal(point.outputTokens, 150)
  assert.equal(point.requests, 2)
  assert.equal(point.totalTokens, 1_650)
  assert.equal(result.summary.totalTokens, 1_650)
  assert.equal(result.summary.requests, 2)
  assert.equal(result.breakdown.length, 1)
})

test('the same instant groups into different buckets under UTC than UTC+8', () => {
  const buckets = [bucket({ hourEpochMs: UTC(2025, 1, 1, 16), inputTokens: 10, requests: 1 })]
  const matcher = new ModelMatcher(catalog())
  const result = queryUsage(buckets, matcher, META, {
    startMs: UTC(2025, 1, 1, 16),
    endMs: UTC(2025, 1, 2, 15, 59),
    granularity: 'day',
    tzOffsetMinutes: 0,
  })
  assert.equal(result.series.length, 2)
  assert.equal(result.series[0]!.bucketMs, UTC(2025, 1, 1))
  assert.equal(result.series[0]!.inputTokens, 10)
  assert.equal(result.series[1]!.bucketMs, UTC(2025, 1, 2))
  assert.equal(result.series[1]!.inputTokens, 0)
})

test('day series zero-fills empty days between populated ones', () => {
  const buckets = [
    bucket({ hourEpochMs: UTC(2025, 1, 1, 10), inputTokens: 100, requests: 1 }),
    bucket({ hourEpochMs: UTC(2025, 1, 3, 2), inputTokens: 200, requests: 1 }),
  ]
  const result = queryUsage(buckets, new ModelMatcher(catalog()), META, {
    startMs: UTC(2025, 1, 1, 0),
    endMs: UTC(2025, 1, 3, 12),
    granularity: 'day',
    tzOffsetMinutes: 0,
  })
  assert.deepEqual(
    result.series.map(point => point.bucketMs),
    [UTC(2025, 1, 1), UTC(2025, 1, 2), UTC(2025, 1, 3)],
  )
  assert.equal(result.series[0]!.inputTokens, 100)
  assert.equal(result.series[1]!.inputTokens, 0)
  assert.equal(result.series[1]!.outputTokens, 0)
  assert.equal(result.series[1]!.cacheReadTokens, 0)
  assert.equal(result.series[1]!.cacheWriteTokens, 0)
  assert.equal(result.series[1]!.reasoningTokens, 0)
  assert.equal(result.series[1]!.requests, 0)
  assert.equal(result.series[1]!.totalTokens, 0)
  assert.equal(result.series[1]!.costUsd, 0)
  assert.equal(result.series[2]!.inputTokens, 200)
  assert.equal(result.summary.inputTokens, 300)
})

test('hour series zero-fills empty hours', () => {
  const buckets = [
    bucket({ hourEpochMs: UTC(2025, 1, 1, 10), inputTokens: 100, requests: 1 }),
    bucket({ hourEpochMs: UTC(2025, 1, 1, 12), inputTokens: 50, requests: 1 }),
  ]
  const result = queryUsage(buckets, new ModelMatcher(catalog()), META, {
    startMs: UTC(2025, 1, 1, 10),
    endMs: UTC(2025, 1, 1, 12, 30),
    granularity: 'hour',
    tzOffsetMinutes: 0,
  })
  assert.deepEqual(
    result.series.map(point => point.bucketMs),
    [UTC(2025, 1, 1, 10), UTC(2025, 1, 1, 11), UTC(2025, 1, 1, 12)],
  )
  assert.equal(result.series[1]!.totalTokens, 0)
  assert.equal(result.series[1]!.requests, 0)
  assert.equal(result.series[0]!.totalTokens, 100)
  assert.equal(result.series[2]!.totalTokens, 50)
})

test('filters by provider/model while keeping full filter options', () => {
  const buckets = [
    bucket({
      hourEpochMs: UTC(2025, 1, 1, 10),
      provider: 'openai',
      model: 'gpt-4o',
      inputTokens: 1_000_000,
      requests: 1,
    }),
    bucket({
      hourEpochMs: UTC(2025, 1, 1, 10),
      provider: 'custom-gateway',
      model: 'claude-sonnet-4',
      inputTokens: 500_000,
      outputTokens: 100_000,
      requests: 1,
    }),
    bucket({
      hourEpochMs: UTC(2025, 1, 1, 10),
      provider: 'mystery',
      model: 'no-such-model',
      inputTokens: 999,
      requests: 1,
    }),
  ]
  const matcher = new ModelMatcher(catalog())
  const base = { startMs: UTC(2025, 1, 1, 9), endMs: UTC(2025, 1, 1, 12), granularity: 'hour' as const, tzOffsetMinutes: 0 }

  const all = queryUsage(buckets, matcher, META, base)
  assert.deepEqual(all.filters.providers, ['custom-gateway', 'mystery', 'openai'])
  assert.deepEqual(all.filters.models, ['claude-sonnet-4', 'gpt-4o', 'no-such-model'])
  assert.deepEqual(all.filters.modelsByProvider, {
    'custom-gateway': ['claude-sonnet-4'],
    mystery: ['no-such-model'],
    openai: ['gpt-4o'],
  })
  assert.equal(all.breakdown.length, 3)
  // Breakdown is sorted by cost descending: reference claude (3.0) > gpt-4o (2.0) > unmatched (0).
  assert.equal(all.breakdown[0]!.provider, 'custom-gateway')
  assert.equal(all.breakdown[0]!.matchType, 'canonical')
  assert.equal(all.breakdown[0]!.isReferencePrice, true)
  assert.equal(all.breakdown[0]!.pricingStatus, 'reference')
  assert.equal(all.breakdown[0]!.matchedProviderId, 'anthropic')
  assert.equal(all.breakdown[0]!.matchedModelId, 'claude-sonnet-4-20250514')
  assertClose(all.breakdown[0]!.costUsd, 3)
  assert.equal(all.breakdown[1]!.provider, 'openai')
  assert.equal(all.breakdown[1]!.matchType, 'exact')
  assert.equal(all.breakdown[1]!.pricingStatus, 'matched')
  assertClose(all.breakdown[1]!.costUsd, 2)
  assert.equal(all.breakdown[2]!.provider, 'mystery')
  assert.equal(all.breakdown[2]!.matchType, 'unmatched')
  assert.equal(all.breakdown[2]!.pricingStatus, 'unmatched')
  assert.equal(all.breakdown[2]!.costUsd, 0)
  assertClose(all.summary.costUsd, 5)
  assert.equal(all.summary.totalTokens, 1_000_000 + 600_000 + 999)

  const filtered = queryUsage(buckets, matcher, META, { ...base, provider: 'openai' })
  assert.equal(filtered.breakdown.length, 1)
  assert.equal(filtered.breakdown[0]!.provider, 'openai')
  assert.equal(filtered.summary.requests, 1)
  assert.equal(filtered.summary.totalTokens, 1_000_000)
  // Filter options still describe the full range.
  assert.deepEqual(filtered.filters.providers, ['custom-gateway', 'mystery', 'openai'])
  assert.equal(filtered.series.reduce((sum, point) => sum + point.requests, 0), 1)

  const filteredModel = queryUsage(buckets, matcher, META, { ...base, model: 'claude-sonnet-4' })
  assert.equal(filteredModel.breakdown.length, 1)
  assert.equal(filteredModel.breakdown[0]!.model, 'claude-sonnet-4')
  assert.equal(filteredModel.summary.requests, 1)
  assert.equal(filteredModel.pricingMeta.fetchedAt, 123_456)
  assert.equal(filteredModel.pricingMeta.modelCount, 2)
})

test('summary computes total tokens, cache hit rate, and cost', () => {
  const buckets = [
    bucket({
      hourEpochMs: UTC(2025, 1, 1, 10),
      inputTokens: 100,
      outputTokens: 50,
      cacheReadTokens: 300,
      cacheWriteTokens: 100,
      reasoningTokens: 20,
      requests: 1,
    }),
  ]
  const result = queryUsage(buckets, new ModelMatcher(catalog()), META, {
    startMs: UTC(2025, 1, 1, 9),
    endMs: UTC(2025, 1, 1, 11),
    granularity: 'hour',
    tzOffsetMinutes: 0,
  })
  // Reasoning is a subset of output and must not be added twice.
  assert.equal(result.summary.totalTokens, 550)
  assert.equal(result.summary.inputTokens, 100)
  assert.equal(result.summary.outputTokens, 50)
  assert.equal(result.summary.cacheReadTokens, 300)
  assert.equal(result.summary.cacheWriteTokens, 100)
  assert.equal(result.summary.reasoningTokens, 20)
  assertClose(result.summary.cacheHitRate, 300 / 500)
  assertClose(
    result.summary.costUsd,
    (100 * 2 + 300 * 2 + 100 * 2 + 50 * 10) / 1_000_000,
  )
  assert.equal(result.series.length, 3)
  assert.equal(result.series[0]!.bucketMs, UTC(2025, 1, 1, 9))
  assert.equal(result.series[1]!.requests, 1)
  assert.equal(result.series[2]!.requests, 0)
})

test('empty input still emits zero-filled series and empty filters', () => {
  const result = queryUsage([], new ModelMatcher([]), { fetchedAt: null, modelCount: 0 }, {
    startMs: UTC(2025, 1, 1, 0),
    endMs: UTC(2025, 1, 1, 2),
    granularity: 'hour',
    tzOffsetMinutes: 0,
  })
  assert.equal(result.series.length, 3)
  assert.ok(result.series.every(point => point.totalTokens === 0 && point.costUsd === 0 && point.requests === 0))
  assert.deepEqual(result.breakdown, [])
  assert.deepEqual(result.filters, { providers: [], models: [], modelsByProvider: {}, workdirs: [] })
  assert.deepEqual(result.pricingMeta, { fetchedAt: null, modelCount: 0 })
  assert.equal(result.summary.totalTokens, 0)
  assert.equal(result.summary.costUsd, 0)
  assert.equal(result.summary.cacheHitRate, 0)
})

test('buckets outside the requested range are excluded', () => {
  const buckets = [
    bucket({ hourEpochMs: UTC(2025, 1, 1, 8), inputTokens: 1, requests: 1 }),
    bucket({ hourEpochMs: UTC(2025, 1, 1, 10), inputTokens: 2, requests: 1 }),
    bucket({ hourEpochMs: UTC(2025, 1, 1, 14), inputTokens: 4, requests: 1 }),
  ]
  const result = queryUsage(buckets, new ModelMatcher(catalog()), META, {
    startMs: UTC(2025, 1, 1, 10),
    endMs: UTC(2025, 1, 1, 11),
    granularity: 'hour',
    tzOffsetMinutes: 0,
  })
  assert.equal(result.summary.inputTokens, 2)
  assert.equal(result.filters.providers.length, 1)
  assert.equal(result.series.length, 2)
})

test('fractional timezone offsets keep summary and series consistent', () => {
  // UTC+5:30: local hours start at :30 UTC. A bucket at 09:00Z is local 14:30,
  // i.e. the 14:00 local hour. The UTC-hour range starts at floorHour(09:30Z)
  // = 09:00Z, so that bucket is included and grouped into the 14:00 local hour.
  const buckets = [
    bucket({ hourEpochMs: UTC(2025, 1, 1, 9), inputTokens: 1, requests: 1 }),
    bucket({ hourEpochMs: UTC(2025, 1, 1, 10), inputTokens: 2, requests: 1 }),
    bucket({ hourEpochMs: UTC(2025, 1, 1, 11), inputTokens: 4, requests: 1 }),
  ]
  const result = queryUsage(buckets, new ModelMatcher(catalog()), META, {
    // Local 15:00 .. 16:30.
    startMs: UTC(2025, 1, 1, 9, 30),
    endMs: UTC(2025, 1, 1, 11),
    granularity: 'hour',
    tzOffsetMinutes: 330,
  })
  assert.deepEqual(
    result.series.map(point => point.bucketMs),
    [UTC(2025, 1, 1, 8, 30), UTC(2025, 1, 1, 9, 30), UTC(2025, 1, 1, 10, 30)],
  )
  assert.equal(result.series[0]!.inputTokens, 1)
  assert.equal(result.series[1]!.inputTokens, 2)
  assert.equal(result.series[2]!.inputTokens, 4)
  assert.equal(result.summary.inputTokens, 7)
  assert.equal(result.series.reduce((sum, point) => sum + point.inputTokens, 0), 7)
})

test('15:xx 24h window filters UTC hours first and keeps day/hour totals equal', () => {
  const endMs = UTC(2025, 1, 2, 15, 20)
  const startMs = endMs - 24 * 60 * 60 * 1000
  const buckets = [
    // 14:00 on Jan 1 is before floorHour(startMs) = 15:00 Jan 1.
    bucket({ hourEpochMs: UTC(2025, 1, 1, 14), inputTokens: 10, requests: 1 }),
    bucket({ hourEpochMs: UTC(2025, 1, 1, 15), inputTokens: 100, outputTokens: 10, requests: 1 }),
    bucket({
      hourEpochMs: UTC(2025, 1, 1, 23),
      provider: 'custom-gateway',
      model: 'claude-sonnet-4',
      inputTokens: 200,
      requests: 1,
    }),
    bucket({ hourEpochMs: UTC(2025, 1, 2, 0), inputTokens: 400, requests: 1 }),
    bucket({ hourEpochMs: UTC(2025, 1, 2, 15), inputTokens: 800, requests: 1 }),
    // 16:00 on Jan 2 is after floorHour(endMs) = 15:00 Jan 2.
    bucket({ hourEpochMs: UTC(2025, 1, 2, 16), inputTokens: 50, requests: 1 }),
  ]
  const matcher = new ModelMatcher(catalog())
  const base = { startMs, endMs, tzOffsetMinutes: 0 }
  const hourly = queryUsage(buckets, matcher, META, { ...base, granularity: 'hour' })
  const daily = queryUsage(buckets, matcher, META, { ...base, granularity: 'day' })

  // Neighboring UTC hours outside the closed [floorHour(start), floorHour(end)] range stay out.
  assert.equal(hourly.summary.inputTokens, 1_500)
  assert.equal(hourly.summary.requests, 4)
  assert.deepEqual(hourly.filters.providers, ['custom-gateway', 'openai'])

  assert.deepEqual(daily.summary, hourly.summary)
  assert.deepEqual(daily.breakdown, hourly.breakdown)
  assert.deepEqual(daily.filters, hourly.filters)
  assert.equal(hourly.series.length, 25)
  assert.equal(hourly.series[0]!.bucketMs, UTC(2025, 1, 1, 15))
  assert.equal(hourly.series[24]!.bucketMs, UTC(2025, 1, 2, 15))
  assert.equal(hourly.series[8]!.inputTokens, 200)
  assert.equal(hourly.series[9]!.inputTokens, 400)
  assert.equal(hourly.series.reduce((sum, point) => sum + point.inputTokens, 0), 1_500)

  assert.deepEqual(
    daily.series.map(point => point.bucketMs),
    [UTC(2025, 1, 1), UTC(2025, 1, 2)],
  )
  assert.equal(daily.series[0]!.inputTokens, 300)
  assert.equal(daily.series[1]!.inputTokens, 1_200)
  assert.equal(daily.series.reduce((sum, point) => sum + point.inputTokens, 0), 1_500)
})

test('UTC+8 15:xx 24h window groups across local days without changing totals', () => {
  // 2025-01-02 15:20 at UTC+8 is 07:20Z; 24 hours earlier is 07:20Z on Jan 1.
  const endMs = UTC(2025, 1, 2, 7, 20)
  const startMs = UTC(2025, 1, 1, 7, 20)
  const buckets = [
    // Local Jan 1 14:00, before floorHour(startMs) = Jan 1 07:00Z (local 15:00).
    bucket({ hourEpochMs: UTC(2025, 1, 1, 6), inputTokens: 10, requests: 1 }),
    // Local Jan 1 15:00.
    bucket({ hourEpochMs: UTC(2025, 1, 1, 7), inputTokens: 100, requests: 1 }),
    // Local Jan 2 00:00 and Jan 2 15:00.
    bucket({ hourEpochMs: UTC(2025, 1, 1, 16), inputTokens: 200, requests: 1 }),
    bucket({ hourEpochMs: UTC(2025, 1, 2, 7), inputTokens: 400, requests: 1 }),
    // Local Jan 2 16:00, after floorHour(endMs) = Jan 2 07:00Z (local 15:00).
    bucket({ hourEpochMs: UTC(2025, 1, 2, 8), inputTokens: 800, requests: 1 }),
  ]
  const matcher = new ModelMatcher(catalog())
  const base = { startMs, endMs, tzOffsetMinutes: 480 }
  const hourly = queryUsage(buckets, matcher, META, { ...base, granularity: 'hour' })
  const daily = queryUsage(buckets, matcher, META, { ...base, granularity: 'day' })

  assert.equal(hourly.summary.inputTokens, 700)
  assert.equal(hourly.summary.requests, 3)
  assert.deepEqual(daily.summary, hourly.summary)
  assert.deepEqual(daily.breakdown, hourly.breakdown)
  assert.deepEqual(daily.filters, hourly.filters)

  assert.equal(hourly.series.length, 25)
  assert.equal(hourly.series[0]!.bucketMs, UTC(2025, 1, 1, 7))
  assert.equal(hourly.series[0]!.inputTokens, 100)
  assert.equal(hourly.series[9]!.bucketMs, UTC(2025, 1, 1, 16))
  assert.equal(hourly.series[9]!.inputTokens, 200)
  assert.equal(hourly.series[24]!.bucketMs, UTC(2025, 1, 2, 7))
  assert.equal(hourly.series[24]!.inputTokens, 400)
  assert.equal(hourly.series.reduce((sum, point) => sum + point.inputTokens, 0), 700)

  // Local calendar days: Jan 1 starts at 16:00Z on Dec 31, Jan 2 at 16:00Z on Jan 1.
  assert.deepEqual(
    daily.series.map(point => point.bucketMs),
    [UTC(2024, 12, 31, 16), UTC(2025, 1, 1, 16)],
  )
  assert.equal(daily.series[0]!.inputTokens, 100)
  assert.equal(daily.series[1]!.inputTokens, 600)
  assert.equal(daily.series.reduce((sum, point) => sum + point.inputTokens, 0), 700)
})

test('UTC+5:30 half-hour offset filters UTC hours first and zero-fills gaps', () => {
  // 2025-01-02 15:20 at UTC+5:30 is 09:50Z; 24 hours earlier is 09:50Z on Jan 1.
  const endMs = UTC(2025, 1, 2, 9, 50)
  const startMs = UTC(2025, 1, 1, 9, 50)
  const buckets = [
    // Local Jan 1 13:30, before floorHour(startMs) = Jan 1 09:00Z.
    bucket({ hourEpochMs: UTC(2025, 1, 1, 8), inputTokens: 10, requests: 1 }),
    // Local Jan 1 14:30 and 23:30.
    bucket({ hourEpochMs: UTC(2025, 1, 1, 9), inputTokens: 100, requests: 1 }),
    bucket({ hourEpochMs: UTC(2025, 1, 1, 18), inputTokens: 200, requests: 1 }),
    // Local Jan 2 00:30 and 14:30.
    bucket({ hourEpochMs: UTC(2025, 1, 1, 19), inputTokens: 400, requests: 1 }),
    bucket({ hourEpochMs: UTC(2025, 1, 2, 9), inputTokens: 800, requests: 1 }),
    // Local Jan 2 15:30, after floorHour(endMs) = Jan 2 09:00Z.
    bucket({ hourEpochMs: UTC(2025, 1, 2, 10), inputTokens: 50, requests: 1 }),
  ]
  const matcher = new ModelMatcher(catalog())
  const base = { startMs, endMs, tzOffsetMinutes: 330 }
  const hourly = queryUsage(buckets, matcher, META, { ...base, granularity: 'hour' })
  const daily = queryUsage(buckets, matcher, META, { ...base, granularity: 'day' })

  assert.equal(hourly.summary.inputTokens, 1_500)
  assert.equal(hourly.summary.requests, 4)
  assert.deepEqual(daily.summary, hourly.summary)
  assert.deepEqual(daily.breakdown, hourly.breakdown)
  assert.deepEqual(daily.filters, hourly.filters)

  // Local hours start at :30 UTC, so the series runs 08:30Z .. 08:30Z next day.
  assert.equal(hourly.series.length, 25)
  assert.equal(hourly.series[0]!.bucketMs, UTC(2025, 1, 1, 8, 30))
  assert.equal(hourly.series[24]!.bucketMs, UTC(2025, 1, 2, 8, 30))
  assert.equal(hourly.series[0]!.inputTokens, 100)
  assert.equal(hourly.series[9]!.inputTokens, 200)
  assert.equal(hourly.series[10]!.inputTokens, 400)
  assert.equal(hourly.series[24]!.inputTokens, 800)
  // Empty hours inside the range are zero-filled.
  assert.equal(hourly.series[1]!.totalTokens, 0)
  assert.equal(hourly.series[1]!.requests, 0)
  assert.equal(hourly.series[23]!.totalTokens, 0)
  assert.equal(hourly.series.reduce((sum, point) => sum + point.inputTokens, 0), 1_500)

  // Local day starts at 18:30Z: Jan 1 = Dec 31 18:30Z, Jan 2 = Jan 1 18:30Z.
  assert.deepEqual(
    daily.series.map(point => point.bucketMs),
    [UTC(2024, 12, 31, 18, 30), UTC(2025, 1, 1, 18, 30)],
  )
  assert.equal(daily.series[0]!.inputTokens, 300)
  assert.equal(daily.series[1]!.inputTokens, 1_200)
  assert.equal(daily.series.reduce((sum, point) => sum + point.inputTokens, 0), 1_500)
})

test('invalid ranges are rejected', () => {
  const matcher = new ModelMatcher([])
  assert.throws(() => queryUsage([], matcher, META, {
    startMs: 10,
    endMs: 5,
    granularity: 'hour',
    tzOffsetMinutes: 0,
  }), RangeError)
  assert.throws(() => queryUsage([], matcher, META, {
    startMs: 0,
    endMs: 10,
    granularity: 'hour',
    tzOffsetMinutes: 9999,
  }), RangeError)
})

function sourceCatalog(): PricingModelEntry[] {
  return [
    {
      providerId: 'openai',
      providerName: 'OpenAI',
      modelId: 'gpt-4o',
      name: 'GPT-4o',
      cost: { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75, reasoning: 20 },
    },
    {
      providerId: 'anthropic',
      providerName: 'Anthropic',
      modelId: 'claude-sonnet-4-20250514',
      name: 'Claude Sonnet 4',
      cost: { input: 3, output: 15 },
    },
    {
      providerId: 'freeco',
      providerName: 'FreeCo',
      modelId: 'free-model',
      name: 'Free Model',
      cost: { input: 0, output: 0 },
    },
    {
      providerId: 'priced-unknown',
      providerName: 'Priced Unknown',
      modelId: 'unknown-price-model',
      name: 'Unknown price',
    },
  ]
}

function sourceBuckets(): HourBucket[] {
  return [
    bucket({
      hourEpochMs: UTC(2025, 1, 1, 10),
      provider: 'openai',
      model: 'gpt-4o',
      inputTokens: 1_000_000,
      outputTokens: 1_000_000,
      cacheReadTokens: 500_000,
      cacheWriteTokens: 200_000,
      reasoningTokens: 400_000,
      requests: 2,
    }),
    bucket({
      hourEpochMs: UTC(2025, 1, 1, 10),
      provider: 'my-gateway',
      model: 'claude-sonnet-4',
      inputTokens: 500_000,
      outputTokens: 100_000,
      requests: 1,
    }),
    bucket({
      hourEpochMs: UTC(2025, 1, 1, 10),
      provider: 'freeco',
      model: 'free-model',
      inputTokens: 10_000,
      outputTokens: 5_000,
      requests: 1,
    }),
    bucket({
      hourEpochMs: UTC(2025, 1, 1, 10),
      provider: 'priced-unknown',
      model: 'unknown-price-model',
      inputTokens: 300,
      outputTokens: 200,
      requests: 1,
    }),
    bucket({
      hourEpochMs: UTC(2025, 1, 1, 10),
      provider: 'mystery',
      model: 'no-such-model',
      inputTokens: 900,
      outputTokens: 99,
      requests: 1,
    }),
    bucket({
      hourEpochMs: UTC(2025, 1, 2, 0),
      provider: 'openai',
      model: 'gpt-4o',
      inputTokens: 2_000_000,
      requests: 1,
    }),
  ]
}

function sumSources(sources: readonly UsageSource[] | undefined): {
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
  reasoningTokens: number
  requests: number
  totalTokens: number
  costUsd: number
} {
  const totals = {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 0,
    totalTokens: 0,
    costUsd: 0,
  }
  for (const source of sources ?? []) {
    totals.inputTokens += source.inputTokens
    totals.outputTokens += source.outputTokens
    totals.cacheReadTokens += source.cacheReadTokens
    totals.cacheWriteTokens += source.cacheWriteTokens
    totals.reasoningTokens += source.reasoningTokens
    totals.requests += source.requests
    totals.totalTokens += source.totalTokens
    totals.costUsd += source.costUsd
  }
  return totals
}

function assertPointReconciles(point: UsageSeriesPoint): void {
  assert.ok(Array.isArray(point.sources), 'every series point carries a sources array')
  const totals = sumSources(point.sources)
  assert.equal(totals.inputTokens, point.inputTokens)
  assert.equal(totals.outputTokens, point.outputTokens)
  assert.equal(totals.cacheReadTokens, point.cacheReadTokens)
  assert.equal(totals.cacheWriteTokens, point.cacheWriteTokens)
  assert.equal(totals.reasoningTokens, point.reasoningTokens)
  assert.equal(totals.requests, point.requests)
  assert.equal(totals.totalTokens, point.totalTokens)
  assertClose(totals.costUsd, point.costUsd)
  for (const source of point.sources ?? []) {
    assert.equal(
      source.totalTokens,
      source.inputTokens + source.outputTokens + source.cacheReadTokens + source.cacheWriteTokens,
    )
    assert.equal('sessionId' in source, false)
    assert.equal('sessions' in source, false)
    if ('canonicalModel' in source) {
      assert.equal(typeof source.canonicalModel, 'string')
      assert.notEqual(source.canonicalModel, '')
    }
    assert.deepEqual(
      Object.keys(source).filter(key => key !== 'canonicalModel').sort(),
      [
        'cacheReadTokens',
        'cacheWriteTokens',
        'costUsd',
        'inputTokens',
        'model',
        'outputTokens',
        'pricingStatus',
        'provider',
        'reasoningTokens',
        'requests',
        'totalTokens',
      ],
    )
  }
}

test('series sources and summary costParts reconcile across days, sources, and granularity', () => {
  const buckets = sourceBuckets()
  const matcher = new ModelMatcher(sourceCatalog())
  const base = {
    startMs: UTC(2025, 1, 1, 0),
    endMs: UTC(2025, 1, 3, 12),
    tzOffsetMinutes: 0,
  }
  const daily = queryUsage(buckets, matcher, META, { ...base, granularity: 'day' })
  const hourly = queryUsage(buckets, matcher, META, { ...base, granularity: 'hour' })

  assert.equal(daily.series.length, 3)
  assert.equal(daily.series[0]!.bucketMs, UTC(2025, 1, 1))
  assert.equal(daily.series[1]!.bucketMs, UTC(2025, 1, 2))
  assert.equal(daily.series[2]!.bucketMs, UTC(2025, 1, 3))
  for (const point of daily.series) assertPointReconciles(point)
  assert.deepEqual(daily.series[2]!.sources, [])
  assert.equal(daily.series[2]!.totalTokens, 0)
  assert.equal(daily.series[2]!.costUsd, 0)

  // Day 1 carries all five raw provider/model sources in the same hour/day.
  const day1Sources = daily.series[0]!.sources as UsageSource[]
  assert.deepEqual(
    day1Sources.map(source => source.provider),
    ['openai', 'my-gateway', 'freeco', 'mystery', 'priced-unknown'],
  )
  const openaiSource = day1Sources.find(source => source.provider === 'openai')!
  assert.equal(openaiSource.model, 'gpt-4o')
  assert.equal(openaiSource.pricingStatus, 'matched')
  assert.equal(openaiSource.requests, 2)
  assert.equal(openaiSource.inputTokens, 1_000_000)
  assert.equal(openaiSource.outputTokens, 1_000_000)
  assert.equal(openaiSource.cacheReadTokens, 500_000)
  assert.equal(openaiSource.cacheWriteTokens, 200_000)
  assert.equal(openaiSource.reasoningTokens, 400_000)
  assert.equal(openaiSource.totalTokens, 2_700_000)
  assertClose(openaiSource.costUsd, 20.9)

  const gatewaySource = day1Sources.find(source => source.provider === 'my-gateway')!
  // Raw provider/model are preserved even when pricing comes from anthropic.
  assert.equal(gatewaySource.model, 'claude-sonnet-4')
  assert.equal(gatewaySource.pricingStatus, 'reference')
  assertClose(gatewaySource.costUsd, 3)

  const freeSource = day1Sources.find(source => source.provider === 'freeco')!
  assert.equal(freeSource.pricingStatus, 'free')
  assert.equal(freeSource.costUsd, 0)
  assert.equal(freeSource.totalTokens, 15_000)

  const noPriceSource = day1Sources.find(source => source.provider === 'priced-unknown')!
  assert.equal(noPriceSource.pricingStatus, 'no-price')
  assert.equal(noPriceSource.costUsd, 0)
  assert.equal(noPriceSource.totalTokens, 500)

  const unmatchedSource = day1Sources.find(source => source.provider === 'mystery')!
  assert.equal(unmatchedSource.pricingStatus, 'unmatched')
  assert.equal(unmatchedSource.costUsd, 0)
  assert.equal(unmatchedSource.totalTokens, 999)

  // Day 2 is sparse: only its own openai source is listed.
  const day2Sources = daily.series[1]!.sources as UsageSource[]
  assert.equal(day2Sources.length, 1)
  assert.equal(day2Sources[0]!.provider, 'openai')
  assert.equal(day2Sources[0]!.model, 'gpt-4o')
  assert.equal(day2Sources[0]!.inputTokens, 2_000_000)
  assert.equal(day2Sources[0]!.pricingStatus, 'matched')
  assertClose(day2Sources[0]!.costUsd, 6)

  // Summary totals and USD cost parts.
  const summary = daily.summary
  assert.equal(summary.inputTokens, 3_511_200)
  assert.equal(summary.outputTokens, 1_105_299)
  assert.equal(summary.cacheReadTokens, 500_000)
  assert.equal(summary.cacheWriteTokens, 200_000)
  assert.equal(summary.reasoningTokens, 400_000)
  assert.equal(summary.requests, 7)
  assert.equal(summary.totalTokens, 5_316_499)
  assertClose(summary.costUsd, 29.9)
  assert.ok(summary.costParts !== undefined)
  assert.deepEqual(Object.keys(summary.costParts).sort(), ['cacheRead', 'cacheWrite', 'input', 'output'])
  assertClose(summary.costParts.input, 10.5)
  assertClose(summary.costParts.output, 18.5) // includes reasoning (8 on openai) + gateway output
  assertClose(summary.costParts.cacheRead, 0.15)
  assertClose(summary.costParts.cacheWrite, 0.75)
  assertClose(
    summary.costParts.input + summary.costParts.output + summary.costParts.cacheRead + summary.costParts.cacheWrite,
    summary.costUsd,
  )
  const summaryFromSources = sumSources(hourly.series.flatMap(point => point.sources ?? []))
  assert.equal(summaryFromSources.inputTokens, summary.inputTokens)
  assert.equal(summaryFromSources.outputTokens, summary.outputTokens)
  assert.equal(summaryFromSources.cacheReadTokens, summary.cacheReadTokens)
  assert.equal(summaryFromSources.cacheWriteTokens, summary.cacheWriteTokens)
  assert.equal(summaryFromSources.reasoningTokens, summary.reasoningTokens)
  assert.equal(summaryFromSources.requests, summary.requests)
  assert.equal(summaryFromSources.totalTokens, summary.totalTokens)
  assertClose(summaryFromSources.costUsd, summary.costUsd)

  // Switching granularity changes grouping only, never totals or cost parts.
  assert.deepEqual(hourly.summary, daily.summary)
  for (const point of hourly.series) assertPointReconciles(point)
  assert.equal(
    hourly.series.reduce((sum, point) => sum + point.totalTokens, 0),
    summary.totalTokens,
  )
  assertClose(hourly.series.reduce((sum, point) => sum + point.costUsd, 0), summary.costUsd)
  assert.deepEqual(
    hourly.series.find(point => point.bucketMs === UTC(2025, 1, 1, 15))?.sources,
    [],
  )
})

test('provider/model filters narrow sources and costParts while keeping range filter options', () => {
  const buckets = sourceBuckets()
  const matcher = new ModelMatcher(sourceCatalog())
  const base = {
    startMs: UTC(2025, 1, 1, 0),
    endMs: UTC(2025, 1, 3, 12),
    granularity: 'day' as const,
    tzOffsetMinutes: 0,
  }

  const openai = queryUsage(buckets, matcher, META, { ...base, provider: 'openai' })
  assert.deepEqual(openai.filters.providers, ['freeco', 'my-gateway', 'mystery', 'openai', 'priced-unknown'])
  for (const point of openai.series) {
    assertPointReconciles(point)
    for (const source of point.sources ?? []) {
      assert.equal(source.provider, 'openai')
      assert.equal(source.model, 'gpt-4o')
    }
  }
  assert.equal(openai.summary.inputTokens, 3_000_000)
  assert.equal(openai.summary.outputTokens, 1_000_000)
  assert.equal(openai.summary.cacheReadTokens, 500_000)
  assert.equal(openai.summary.cacheWriteTokens, 200_000)
  assert.equal(openai.summary.reasoningTokens, 400_000)
  assert.equal(openai.summary.requests, 3)
  assert.equal(openai.summary.totalTokens, 4_700_000)
  assertClose(openai.summary.costUsd, 26.9)
  assertClose(openai.summary.costParts!.input, 9)
  assertClose(openai.summary.costParts!.output, 17)
  assertClose(openai.summary.costParts!.cacheRead, 0.15)
  assertClose(openai.summary.costParts!.cacheWrite, 0.75)
  assert.equal(openai.breakdown.length, 1)
  assert.equal(openai.breakdown[0]!.provider, 'openai')

  const gateway = queryUsage(buckets, matcher, META, { ...base, model: 'claude-sonnet-4' })
  for (const point of gateway.series) assertPointReconciles(point)
  const gatewaySources = gateway.series.flatMap(point => point.sources ?? [])
  assert.equal(gatewaySources.length, 1)
  assert.equal(gatewaySources[0]!.provider, 'my-gateway')
  assert.equal(gatewaySources[0]!.model, 'claude-sonnet-4')
  assert.equal(gatewaySources[0]!.pricingStatus, 'reference')
  assertClose(gatewaySources[0]!.costUsd, 3)
  assert.equal(gateway.summary.totalTokens, 600_000)
  assertClose(gateway.summary.costUsd, 3)
  assertClose(gateway.summary.costParts!.input, 1.5)
  assertClose(gateway.summary.costParts!.output, 1.5)
  assert.equal(gateway.summary.costParts!.cacheRead, 0)
  assert.equal(gateway.summary.costParts!.cacheWrite, 0)
  // Filter options still describe the whole range.
  assert.deepEqual(gateway.filters.models, [
    'claude-sonnet-4',
    'free-model',
    'gpt-4o',
    'no-such-model',
    'unknown-price-model',
  ])
})

test('cache-only, reasoning-only, and zero-usage rates stay non-free in sources and breakdown', () => {
  const catalog: PricingModelEntry[] = [
    {
      providerId: 'write-only',
      providerName: 'Write Only',
      modelId: 'write-model',
      name: 'Write',
      cost: { input: 0, output: 0, cacheWrite: 2 },
    },
    {
      providerId: 'read-only',
      providerName: 'Read Only',
      modelId: 'read-model',
      name: 'Read',
      cost: { input: 0, output: 0, cacheRead: 1.5 },
    },
    {
      providerId: 'reason-only',
      providerName: 'Reason Only',
      modelId: 'reason-model',
      name: 'Reason',
      cost: { input: 0, output: 0, reasoning: 4 },
    },
    {
      providerId: 'zero-usage',
      providerName: 'Zero Usage',
      modelId: 'zero-model',
      name: 'Zero',
      cost: { input: 0, output: 0, cacheWrite: 2 },
    },
    {
      providerId: 'all-free',
      providerName: 'All Free',
      modelId: 'free-model',
      name: 'Free',
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0 },
    },
  ]
  const buckets = [
    bucket({
      hourEpochMs: UTC(2025, 1, 1, 10),
      provider: 'write-only',
      model: 'write-model',
      cacheWriteTokens: 1_000_000,
      requests: 1,
    }),
    bucket({
      hourEpochMs: UTC(2025, 1, 1, 10),
      provider: 'read-only',
      model: 'read-model',
      cacheReadTokens: 1_000_000,
      requests: 1,
    }),
    bucket({
      hourEpochMs: UTC(2025, 1, 1, 10),
      provider: 'reason-only',
      model: 'reason-model',
      outputTokens: 250_000,
      reasoningTokens: 250_000,
      requests: 1,
    }),
    bucket({
      hourEpochMs: UTC(2025, 1, 1, 10),
      provider: 'zero-usage',
      model: 'zero-model',
      requests: 1,
    }),
    bucket({
      hourEpochMs: UTC(2025, 1, 1, 10),
      provider: 'all-free',
      model: 'free-model',
      inputTokens: 100,
      requests: 1,
    }),
  ]
  const result = queryUsage(buckets, new ModelMatcher(catalog), META, {
    startMs: UTC(2025, 1, 1, 9),
    endMs: UTC(2025, 1, 1, 12),
    granularity: 'hour',
    tzOffsetMinutes: 0,
  })

  const rowsByProvider = new Map(result.breakdown.map(row => [row.provider, row]))
  const expectedRows: ReadonlyArray<readonly [string, string, number]> = [
    ['write-only', 'matched', 2],
    ['read-only', 'matched', 1.5],
    ['reason-only', 'matched', 1],
    ['zero-usage', 'matched', 0],
    ['all-free', 'free', 0],
  ]
  for (const [provider, status, cost] of expectedRows) {
    const row = rowsByProvider.get(provider)
    assert.equal(row?.pricingStatus, status, `${provider} breakdown status`)
    assertClose(row?.costUsd ?? Number.NaN, cost)
  }

  const point = result.series.find(item => item.bucketMs === UTC(2025, 1, 1, 10))!
  assertPointReconciles(point)
  const sourcesByProvider = new Map((point.sources ?? []).map(source => [source.provider, source]))
  for (const [provider, status, cost] of expectedRows) {
    const source = sourcesByProvider.get(provider)
    assert.equal(source?.pricingStatus, status, `${provider} source status`)
    assertClose(source?.costUsd ?? Number.NaN, cost)
  }
  assert.equal(sourcesByProvider.get('write-only')?.totalTokens, 1_000_000)
  assert.equal(sourcesByProvider.get('read-only')?.totalTokens, 1_000_000)
  assert.equal(sourcesByProvider.get('reason-only')?.totalTokens, 250_000)
  assert.equal(sourcesByProvider.get('zero-usage')?.requests, 1)
  assert.equal(sourcesByProvider.get('zero-usage')?.totalTokens, 0)
  assert.equal(sourcesByProvider.get('all-free')?.totalTokens, 100)

  assertClose(result.summary.costUsd, 4.5)
  assert.ok(result.summary.costParts !== undefined)
  assertClose(result.summary.costParts.input, 0)
  assertClose(result.summary.costParts.output, 1)
  assertClose(result.summary.costParts.cacheRead, 1.5)
  assertClose(result.summary.costParts.cacheWrite, 2)
})

test('zero-token unknown/unknown buckets are omitted from filter options', () => {
  const buckets = [
    bucket({ hourEpochMs: UTC(2025, 1, 1, 10), provider: 'openai', model: 'gpt-4o', inputTokens: 100, requests: 1 }),
    bucket({ hourEpochMs: UTC(2025, 1, 1, 10), provider: 'unknown', model: 'unknown' }),
  ]
  const result = queryUsage(buckets, new ModelMatcher(catalog()), META, {
    startMs: UTC(2025, 1, 1, 9),
    endMs: UTC(2025, 1, 1, 12),
    granularity: 'hour',
    tzOffsetMinutes: 0,
  })
  assert.deepEqual(result.filters.providers, ['openai'])
  assert.deepEqual(result.filters.models, ['gpt-4o'])
  assert.deepEqual(result.filters.modelsByProvider, { openai: ['gpt-4o'] })
})

test('non-zero unknown/unknown buckets stay in filter options', () => {
  const buckets = [
    bucket({ hourEpochMs: UTC(2025, 1, 1, 10), provider: 'unknown', model: 'unknown', inputTokens: 1, requests: 1 }),
    bucket({ hourEpochMs: UTC(2025, 1, 1, 10), provider: 'unknown', model: 'unknown', reasoningTokens: 1 }),
  ]
  const result = queryUsage(buckets, new ModelMatcher(catalog()), META, {
    startMs: UTC(2025, 1, 1, 9),
    endMs: UTC(2025, 1, 1, 12),
    granularity: 'hour',
    tzOffsetMinutes: 0,
  })
  assert.deepEqual(result.filters.providers, ['unknown'])
  assert.deepEqual(result.filters.models, ['unknown'])
  assert.deepEqual(result.filters.modelsByProvider, { unknown: ['unknown'] })
})
