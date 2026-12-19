import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateTokenCost } from '../src/host/calculator.ts'
import type { MatchResult, ModelCost, PricingModelEntry, TokenCounts } from '../src/shared/types.ts'

function counts(overrides: Partial<TokenCounts> = {}): TokenCounts {
  return {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 1,
    ...overrides,
  }
}

function matchFor(cost: ModelCost | undefined, overrides: Partial<MatchResult> = {}): MatchResult {
  const entry: PricingModelEntry = {
    providerId: 'openai',
    providerName: 'OpenAI',
    modelId: 'gpt-4o',
    name: 'GPT-4o',
    ...(cost === undefined ? {} : { cost }),
  }
  return { matchType: 'exact', entry, isReferencePrice: false, ...overrides }
}

function assertClose(actual: number, expected: number): void {
  assert.ok(Math.abs(actual - expected) < 1e-12, `expected ${expected}, got ${actual}`)
}

test('computes input, output, cache read, and cache write costs', () => {
  const result = calculateTokenCost(
    counts({ inputTokens: 1_000, outputTokens: 500, cacheReadTokens: 200, cacheWriteTokens: 100 }),
    matchFor({ input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75 }),
  )
  assertClose(result.costUsd, 0.003 + 0.0075 + 0.00006 + 0.000375)
  assert.equal(result.pricingStatus, 'matched')
})

test('cache prices fall back to the input price when omitted', () => {
  const result = calculateTokenCost(
    counts({ inputTokens: 1_000_000, cacheReadTokens: 1_000_000, cacheWriteTokens: 500_000 }),
    matchFor({ input: 2, output: 8 }),
  )
  assertClose(result.costUsd, 2 + 2 + 1)
  assert.equal(result.pricingStatus, 'matched')
})

test('reasoning tokens use cost.reasoning when present', () => {
  const result = calculateTokenCost(
    counts({ outputTokens: 1_000_000, reasoningTokens: 400_000 }),
    matchFor({ input: 1, output: 10, reasoning: 4 }),
  )
  assertClose(result.costUsd, (600_000 * 10 + 400_000 * 4) / 1_000_000)
  assert.equal(result.pricingStatus, 'matched')
})

test('reasoning tokens fold into output when no reasoning price exists', () => {
  const result = calculateTokenCost(
    counts({ outputTokens: 1_000_000, reasoningTokens: 400_000 }),
    matchFor({ input: 1, output: 10 }),
  )
  assertClose(result.costUsd, 10)
})

test('reasoning exceeding output clamps normal output at zero', () => {
  const result = calculateTokenCost(
    counts({ outputTokens: 100, reasoningTokens: 150 }),
    matchFor({ input: 0, output: 10, reasoning: 2 }),
  )
  assertClose(result.costUsd, (150 * 2) / 1_000_000)
  assert.equal(result.pricingStatus, 'matched')
})

test('explicit zero price is reported as free', () => {
  const result = calculateTokenCost(
    counts({ inputTokens: 1_000_000, outputTokens: 1_000_000 }),
    matchFor({ input: 0, output: 0 }),
  )
  assert.equal(result.costUsd, 0)
  assert.equal(result.pricingStatus, 'free')
})

test('zero input price with paid output still charges output', () => {
  const result = calculateTokenCost(
    counts({ outputTokens: 1_000_000 }),
    matchFor({ input: 0, output: 5 }),
  )
  assertClose(result.costUsd, 5)
  assert.equal(result.pricingStatus, 'matched')
})

test('known entry without cost reports no-price', () => {
  const result = calculateTokenCost(counts({ inputTokens: 1_000 }), matchFor(undefined))
  assert.equal(result.costUsd, 0)
  assert.equal(result.pricingStatus, 'no-price')
})

test('missing or unmatched match reports unmatched', () => {
  const unmatched: MatchResult = { matchType: 'unmatched', isReferencePrice: false }
  for (const match of [undefined, null, unmatched]) {
    const result = calculateTokenCost(counts({ inputTokens: 1_000 }), match)
    assert.equal(result.costUsd, 0)
    assert.equal(result.pricingStatus, 'unmatched')
  }
})

test('reference-price matches report reference status', () => {
  const viaFlag = calculateTokenCost(counts({ inputTokens: 1_000_000 }), matchFor({ input: 2, output: 8 }, {
    matchType: 'canonical',
    isReferencePrice: true,
  }))
  assert.equal(viaFlag.pricingStatus, 'reference')
  assertClose(viaFlag.costUsd, 2)

  const keyword = calculateTokenCost(counts({ inputTokens: 1_000_000 }), {
    matchType: 'keyword',
    entry: {
      providerId: 'anthropic',
      providerName: 'Anthropic',
      modelId: 'claude-sonnet-4',
      name: 'Claude Sonnet 4',
      cost: { input: 3, output: 15 },
    },
    isReferencePrice: true,
  })
  assert.equal(keyword.pricingStatus, 'reference')
})

test('negative or non-finite token counts are treated as zero', () => {
  const result = calculateTokenCost(
    counts({
      inputTokens: -100,
      outputTokens: Number.NaN,
      cacheReadTokens: Number.POSITIVE_INFINITY,
      cacheWriteTokens: 1_000_000,
    }),
    matchFor({ input: 2, output: 10 }),
  )
  assertClose(result.costUsd, 2)
})
