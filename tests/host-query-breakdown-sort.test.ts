import test from 'node:test'
import assert from 'node:assert/strict'
import { ModelMatcher } from '../src/host/matcher.ts'
import { queryUsage } from '../src/host/query.ts'
import type { HourBucket, PricingModelEntry, UsagePricingMeta } from '../src/shared/types.ts'

const UTC = (year: number, month: number, day: number, hour = 0, minute = 0): number =>
  Date.UTC(year, month - 1, day, hour, minute)

const META: UsagePricingMeta = { fetchedAt: 1, modelCount: 7 }

function priced(providerId: string, modelId: string, input: number, output: number): PricingModelEntry {
  return {
    providerId,
    providerName: providerId,
    modelId,
    name: modelId,
    cost: { input, output },
  }
}

const CATALOG: PricingModelEntry[] = [
  priced('gamma', 'g-model', 1, 0),
  priced('beta', 'm-model', 1, 0),
  priced('alpha', 'z-model', 1, 0),
  priced('alpha', 'a-model', 1, 0),
  priced('delta', 'free-model', 0, 0),
  priced('epsilon', 'free-model', 0, 0),
  priced('zeta', 'z-model', 1, 0),
]

function bucket(
  provider: string,
  model: string,
  tokens: { inputTokens?: number; outputTokens?: number; requests?: number } = {},
): HourBucket {
  return {
    hourEpochMs: UTC(2025, 1, 1, 10),
    provider,
    model,
    inputTokens: tokens.inputTokens ?? 0,
    outputTokens: tokens.outputTokens ?? 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: tokens.requests ?? 1,
    updatedAt: 1,
  }
}

test('breakdown defaults to cost desc, totalTokens desc, provider asc, model asc', () => {
  const buckets = [
    // Cost 5 -> first.
    bucket('gamma', 'g-model', { inputTokens: 5_000_000 }),
    // Three rows tie on cost 2 and totalTokens 2.5M: provider/model asc.
    bucket('beta', 'm-model', { inputTokens: 2_000_000, outputTokens: 500_000 }),
    bucket('alpha', 'z-model', { inputTokens: 2_000_000, outputTokens: 500_000 }),
    bucket('alpha', 'a-model', { inputTokens: 2_000_000, outputTokens: 500_000 }),
    // Cost 0 rows: totalTokens desc decides delta > epsilon > zeta.
    bucket('delta', 'free-model', { inputTokens: 10_000_000 }),
    bucket('epsilon', 'free-model', { inputTokens: 1_000_000 }),
    bucket('zeta', 'z-model', { requests: 1 }),
  ]
  const result = queryUsage(buckets, new ModelMatcher(CATALOG), META, {
    startMs: UTC(2025, 1, 1, 9),
    endMs: UTC(2025, 1, 1, 12),
    granularity: 'hour',
    tzOffsetMinutes: 0,
  })

  assert.deepEqual(
    result.breakdown.map(row => `${row.provider}/${row.model}`),
    [
      'gamma/g-model',
      'alpha/a-model',
      'alpha/z-model',
      'beta/m-model',
      'delta/free-model',
      'epsilon/free-model',
      'zeta/z-model',
    ],
  )
  const sorted = result.breakdown.map(row => ({
    costUsd: row.costUsd,
    totalTokens: row.totalTokens,
    provider: row.provider,
    model: row.model,
  }))
  for (let index = 1; index < sorted.length; index += 1) {
    const left = sorted[index - 1]!
    const right = sorted[index]!
    assert.ok(
      left.costUsd > right.costUsd
      || (
        left.costUsd === right.costUsd
        && (
          left.totalTokens > right.totalTokens
          || (
            left.totalTokens === right.totalTokens
            && (
              left.provider < right.provider
              || (left.provider === right.provider && left.model <= right.model)
            )
          )
        )
      ),
      `rows out of order at index ${index}: ${JSON.stringify(left)} then ${JSON.stringify(right)}`,
    )
  }
})

test('breakdown order is identical across granularities and stays cost-first when pricing changes', () => {
  const buckets = [
    bucket('alpha', 'a-model', { inputTokens: 1_000_000 }),
    bucket('beta', 'm-model', { inputTokens: 1_000_000 }),
  ]
  const day = queryUsage(buckets, new ModelMatcher(CATALOG), META, {
    startMs: UTC(2025, 1, 1, 0),
    endMs: UTC(2025, 1, 1, 23, 59),
    granularity: 'day',
    tzOffsetMinutes: 0,
  })
  const hour = queryUsage(buckets, new ModelMatcher(CATALOG), META, {
    startMs: UTC(2025, 1, 1, 0),
    endMs: UTC(2025, 1, 1, 23, 59),
    granularity: 'hour',
    tzOffsetMinutes: 0,
  })
  assert.deepEqual(
    day.breakdown.map(row => `${row.provider}/${row.model}`),
    ['alpha/a-model', 'beta/m-model'],
  )
  assert.deepEqual(day.breakdown, hour.breakdown)

  // With a different catalog, higher-cost beta moves ahead of alpha.
  const richer: PricingModelEntry[] = [
    priced('alpha', 'a-model', 1, 0),
    priced('beta', 'm-model', 3, 0),
  ]
  const repriced = queryUsage(buckets, new ModelMatcher(richer), META, {
    startMs: UTC(2025, 1, 1, 0),
    endMs: UTC(2025, 1, 1, 23, 59),
    granularity: 'day',
    tzOffsetMinutes: 0,
  })
  assert.deepEqual(
    repriced.breakdown.map(row => `${row.provider}/${row.model}`),
    ['beta/m-model', 'alpha/a-model'],
  )
})
