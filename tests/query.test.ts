import test from 'node:test'
import assert from 'node:assert/strict'
import { ModelMatcher } from '../src/host/matcher.ts'
import { queryUsage } from '../src/host/query.ts'
import type { HourBucket, PricingModelEntry, UsagePricingMeta } from '../src/shared/types.ts'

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
  assert.deepEqual(result.filters, { providers: [], models: [], modelsByProvider: {} })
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
