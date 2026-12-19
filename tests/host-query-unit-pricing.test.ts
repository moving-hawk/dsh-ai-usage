import test from 'node:test'
import assert from 'node:assert/strict'
import { ModelMatcher } from '../src/host/matcher.ts'
import { queryUsage } from '../src/host/query.ts'
import type { HourBucket, PricingModelEntry, UsagePricingMeta } from '../src/shared/types.ts'

const UTC = (year: number, month: number, day: number, hour = 0, minute = 0): number =>
  Date.UTC(year, month - 1, day, hour, minute)

const META: UsagePricingMeta = { fetchedAt: 1, modelCount: 7 }

const CATALOG: PricingModelEntry[] = [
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
    cost: { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75 },
  },
  {
    providerId: 'freeco',
    providerName: 'FreeCo',
    modelId: 'free-model',
    name: 'Free Model',
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  },
  {
    providerId: 'freemin',
    providerName: 'Free Minimal',
    modelId: 'free-min',
    name: 'Free Minimal',
    cost: { input: 0, output: 0 },
  },
  {
    providerId: 'zero',
    providerName: 'Zero Usage',
    modelId: 'zero-model',
    name: 'Zero Usage',
    cost: { input: 1, output: 2 },
  },
  {
    providerId: 'priced-unknown',
    providerName: 'Priced Unknown',
    modelId: 'unknown-price-model',
    name: 'Unknown Price',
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
    requests: 1,
    updatedAt: 1,
    ...overrides,
  }
}

function queryWith(overrides: Partial<HourBucket>[]): ReturnType<typeof queryUsage> {
  const buckets = overrides.map(item => bucket({ hourEpochMs: UTC(2025, 1, 1, 10), ...item }))
  return queryUsage(buckets, new ModelMatcher(CATALOG), META, {
    startMs: UTC(2025, 1, 1, 9),
    endMs: UTC(2025, 1, 1, 12),
    granularity: 'hour',
    tzOffsetMinutes: 0,
  })
}

test('unitPricing exposes standard matched prices and omits absent cache prices', () => {
  const result = queryWith([
    { provider: 'openai', model: 'gpt-4o', inputTokens: 1_000_000 },
  ])
  const row = result.breakdown.find(item => item.provider === 'openai')
  assert.ok(row !== undefined)
  assert.equal(row.pricingStatus, 'matched')
  assert.deepEqual(row.unitPricing, { input: 2, output: 10 })
  assert.deepEqual(Object.keys(row.unitPricing!).sort(), ['input', 'output'])
})

test('unitPricing includes cache prices that the quote declares', () => {
  const result = queryWith([
    { provider: 'my-gateway', model: 'claude-sonnet-4', inputTokens: 500_000 },
  ])
  const row = result.breakdown.find(item => item.provider === 'my-gateway')
  assert.ok(row !== undefined)
  assert.equal(row.pricingStatus, 'reference')
  assert.equal(row.isReferencePrice, true)
  // Reference pricing reports the matched official provider's quote.
  assert.equal(row.matchedProviderId, 'anthropic')
  assert.deepEqual(row.unitPricing, { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75 })
})

test('free rows still expose zero unitPricing and keep declared cache fields', () => {
  const result = queryWith([
    { provider: 'freeco', model: 'free-model', inputTokens: 100 },
    { provider: 'freemin', model: 'free-min', inputTokens: 100 },
  ])
  const freeco = result.breakdown.find(item => item.provider === 'freeco')
  const freemin = result.breakdown.find(item => item.provider === 'freemin')
  assert.equal(freeco?.pricingStatus, 'free')
  assert.equal(freemin?.pricingStatus, 'free')
  assert.deepEqual(freeco?.unitPricing, { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 })
  assert.deepEqual(freemin?.unitPricing, { input: 0, output: 0 })
  assert.equal('cacheRead' in (freemin?.unitPricing ?? {}), false)
  assert.equal('cacheWrite' in (freemin?.unitPricing ?? {}), false)
})

test('no-price and unmatched rows omit unitPricing', () => {
  const result = queryWith([
    { provider: 'priced-unknown', model: 'unknown-price-model', inputTokens: 300 },
    { provider: 'mystery', model: 'no-such-model', inputTokens: 900 },
  ])
  const noPrice = result.breakdown.find(item => item.provider === 'priced-unknown')
  const unmatched = result.breakdown.find(item => item.provider === 'mystery')
  assert.equal(noPrice?.pricingStatus, 'no-price')
  assert.equal(unmatched?.pricingStatus, 'unmatched')
  assert.equal(noPrice !== undefined && 'unitPricing' in noPrice, false)
  assert.equal(unmatched !== undefined && 'unitPricing' in unmatched, false)
})

test('unitPricing is populated for matched rows even without token usage', () => {
  const result = queryWith([
    { provider: 'zero', model: 'zero-model', requests: 1 },
  ])
  const row = result.breakdown.find(item => item.provider === 'zero')
  assert.equal(row?.pricingStatus, 'matched')
  assert.equal(row?.costUsd, 0)
  assert.deepEqual(row?.unitPricing, { input: 1, output: 2 })
})

test('series sources keep their existing shape without unitPricing', () => {
  const result = queryWith([
    { provider: 'openai', model: 'gpt-4o', inputTokens: 1_000_000 },
  ])
  const source = result.series
    .flatMap(point => point.sources ?? [])
    .find(item => item.provider === 'openai')
  assert.ok(source !== undefined)
  assert.equal('unitPricing' in source, false)
})

function assertClose(actual: number, expected: number): void {
  assert.ok(Math.abs(actual - expected) < 1e-9, `expected ${expected}, got ${actual}`)
}

test('breakdown rows carry costParts that reconcile with costUsd and the summary', () => {
  const result = queryWith([
    // Two buckets of the same provider/model must accumulate into one row.
    {
      provider: 'openai',
      model: 'gpt-4o',
      inputTokens: 1_000_000,
      outputTokens: 500_000,
      cacheReadTokens: 400_000,
      cacheWriteTokens: 100_000,
      reasoningTokens: 100_000,
    },
    { provider: 'openai', model: 'gpt-4o', inputTokens: 500_000, outputTokens: 250_000 },
    {
      provider: 'my-gateway',
      model: 'claude-sonnet-4',
      inputTokens: 200_000,
      outputTokens: 100_000,
      cacheReadTokens: 100_000,
      cacheWriteTokens: 50_000,
    },
    { provider: 'freeco', model: 'free-model', inputTokens: 100 },
    { provider: 'priced-unknown', model: 'unknown-price-model', inputTokens: 300 },
    { provider: 'mystery', model: 'no-such-model', inputTokens: 900 },
  ])

  const openai = result.breakdown.find(item => item.provider === 'openai')
  assert.ok(openai !== undefined)
  assert.ok(openai.costParts !== undefined)
  assert.deepEqual(Object.keys(openai.costParts).sort(), ['cacheRead', 'cacheWrite', 'input', 'output'])
  assertClose(openai.costParts.input, 3)
  assertClose(openai.costParts.output, 7.5)
  assertClose(openai.costParts.cacheRead, 0.8)
  assertClose(openai.costParts.cacheWrite, 0.2)
  assertClose(openai.costUsd, 11.5)

  const gateway = result.breakdown.find(item => item.provider === 'my-gateway')
  assert.ok(gateway !== undefined)
  assert.ok(gateway.costParts !== undefined)
  assertClose(gateway.costParts.input, 0.6)
  assertClose(gateway.costParts.output, 1.5)
  assertClose(gateway.costParts.cacheRead, 0.03)
  assertClose(gateway.costParts.cacheWrite, 0.1875)
  assertClose(gateway.costUsd, 2.3175)

  // Free rows keep zero parts; unknown pricing also yields zero parts.
  for (const provider of ['freeco', 'priced-unknown', 'mystery']) {
    const row = result.breakdown.find(item => item.provider === provider)
    assert.ok(row !== undefined)
    assert.deepEqual(row.costParts, { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 })
    assert.equal(row.costUsd, 0)
  }

  // Each row's parts sum to its costUsd, and all rows sum to the summary.
  const totalParts = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
  for (const row of result.breakdown) {
    assert.ok(row.costParts !== undefined)
    const parts = row.costParts
    assertClose(parts.input + parts.output + parts.cacheRead + parts.cacheWrite, row.costUsd)
    totalParts.input += parts.input
    totalParts.output += parts.output
    totalParts.cacheRead += parts.cacheRead
    totalParts.cacheWrite += parts.cacheWrite
  }
  const summaryParts = result.summary.costParts
  assert.ok(summaryParts !== undefined)
  assertClose(totalParts.input, summaryParts.input)
  assertClose(totalParts.output, summaryParts.output)
  assertClose(totalParts.cacheRead, summaryParts.cacheRead)
  assertClose(totalParts.cacheWrite, summaryParts.cacheWrite)
  assertClose(summaryParts.input, 3.6)
  assertClose(summaryParts.output, 9)
  assertClose(summaryParts.cacheRead, 0.83)
  assertClose(summaryParts.cacheWrite, 0.3875)
  assertClose(summaryParts.input + summaryParts.output + summaryParts.cacheRead + summaryParts.cacheWrite, result.summary.costUsd)
})
