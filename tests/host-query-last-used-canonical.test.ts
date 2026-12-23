import test from 'node:test'
import assert from 'node:assert/strict'
import { ModelMatcher } from '../src/host/matcher.ts'
import { queryUsage } from '../src/host/query.ts'
import type { HourBucket, PricingModelEntry, UsagePricingMeta } from '../src/shared/types.ts'

const UTC = (year: number, month: number, day: number, hour = 0, minute = 0): number =>
  Date.UTC(year, month - 1, day, hour, minute)

const META: UsagePricingMeta = { fetchedAt: 1, modelCount: 4 }

const CATALOG: PricingModelEntry[] = [
  {
    providerId: 'deepseek',
    providerName: 'DeepSeek',
    modelId: 'deepseek-v4.1-flash',
    name: 'DeepSeek V4.1 Flash',
    canonicalModelId: 'deepseek/deepseek-v4.1-flash',
    cost: { input: 1, output: 2 },
  },
  {
    providerId: 'fireworks',
    providerName: 'Fireworks',
    modelId: 'accounts/fireworks/models/deepseek-v4.1-flash',
    name: 'DeepSeek V4.1 Flash (Fireworks)',
    canonicalModelId: 'deepseek/deepseek-v4.1-flash',
    cost: { input: 1, output: 2 },
  },
  {
    providerId: 'openai',
    providerName: 'OpenAI',
    modelId: 'gpt-4o',
    name: 'GPT-4o',
    cost: { input: 2, output: 10 },
  },
  {
    providerId: 'mystery',
    providerName: 'Mystery',
    modelId: 'mystery-model',
    name: 'Mystery Model',
    cost: { input: 1, output: 1 },
  },
]

function bucket(
  provider: string,
  model: string,
  hourEpochMs: number,
  overrides: Partial<HourBucket> = {},
): HourBucket {
  return {
    provider,
    model,
    hourEpochMs,
    inputTokens: 100,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 1,
    updatedAt: 1,
    ...overrides,
  }
}

function query(buckets: readonly HourBucket[]) {
  return queryUsage(buckets, new ModelMatcher(CATALOG), META, {
    startMs: UTC(2025, 1, 1, 9),
    endMs: UTC(2025, 1, 1, 13),
    granularity: 'hour',
    tzOffsetMinutes: 0,
  })
}

test('breakdown lastUsedAt is the maximum updatedAt of the row buckets inside the range', () => {
  const hour10 = UTC(2025, 1, 1, 10)
  const hour11 = UTC(2025, 1, 1, 11)
  const buckets = [
    bucket('openai', 'gpt-4o', hour10, { updatedAt: 777 }),
    bucket('openai', 'gpt-4o', hour11, { updatedAt: 555 }),
    // A bucket outside the queried closed hour range must never win.
    bucket('openai', 'gpt-4o', UTC(2025, 1, 1, 14), { updatedAt: 9_999_999 }),
    bucket('mystery', 'mystery-model', hour10, { updatedAt: 42 }),
    bucket('mystery', 'mystery-model', hour11, { updatedAt: 900 }),
  ]
  const result = query(buckets)
  const gpt = result.breakdown.find(row => row.model === 'gpt-4o')
  assert.ok(gpt !== undefined)
  assert.equal(gpt.lastUsedAt, 777)
  const mystery = result.breakdown.find(row => row.model === 'mystery-model')
  assert.equal(mystery?.lastUsedAt, 900)
})

test('breakdown lastUsedAt falls back to hourEpochMs when updatedAt is missing', () => {
  const hour10 = UTC(2025, 1, 1, 10)
  const hour11 = UTC(2025, 1, 1, 11)
  const missingUpdatedAt = bucket('openai', 'gpt-4o', hour11, { updatedAt: 1 })
  delete (missingUpdatedAt as Partial<HourBucket>).updatedAt
  const result = query([
    bucket('openai', 'gpt-4o', hour10, { updatedAt: 1_000 }),
    missingUpdatedAt,
  ])
  const row = result.breakdown.find(item => item.model === 'gpt-4o')
  assert.ok(row !== undefined)
  assert.equal(row.lastUsedAt, hour11, 'the missing timestamp falls back to the bucket hour start')
})

test('breakdown canonicalModel uses the matched canonical model name and is omitted when unmatched', () => {
  const hour10 = UTC(2025, 1, 1, 10)
  const result = query([
    bucket('deepseek', 'deepseek-v4.1-flash', hour10),
    bucket('fireworks', 'accounts/fireworks/models/deepseek-v4.1-flash', hour10),
    bucket('openai', 'gpt-4o', hour10),
    bucket('local-gateway', 'totally-unknown-model', hour10),
  ])
  const deepseek = result.breakdown.find(row => row.provider === 'deepseek')
  const fireworks = result.breakdown.find(row => row.provider === 'fireworks')
  const openai = result.breakdown.find(row => row.provider === 'openai')
  const unmatched = result.breakdown.find(row => row.provider === 'local-gateway')
  assert.equal(deepseek?.canonicalModel, 'deepseek-v4.1-flash')
  assert.equal(fireworks?.canonicalModel, 'deepseek-v4.1-flash')
  assert.equal(openai?.canonicalModel, 'gpt-4o')
  assert.equal(unmatched?.canonicalModel, undefined)
  assert.equal('canonicalModel' in (unmatched ?? {}), false)

  const sources = result.series.flatMap(point => point.sources ?? [])
  const deepseekSource = sources.find(source => source.provider === 'deepseek')
  const fireworksSource = sources.find(source => source.provider === 'fireworks')
  const openaiSource = sources.find(source => source.provider === 'openai')
  const unmatchedSource = sources.find(source => source.provider === 'local-gateway')
  assert.equal(deepseekSource?.canonicalModel, 'deepseek-v4.1-flash')
  assert.equal(fireworksSource?.canonicalModel, 'deepseek-v4.1-flash')
  assert.equal(openaiSource?.canonicalModel, 'gpt-4o')
  assert.equal(unmatchedSource?.canonicalModel, undefined)
  assert.equal('canonicalModel' in (unmatchedSource ?? {}), false)
})
