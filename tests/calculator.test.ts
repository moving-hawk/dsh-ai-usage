import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateTokenCost, calculateTokenCostBreakdown } from '../src/host/calculator.ts'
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

function partsTotal(parts: { input: number; output: number; cacheRead: number; cacheWrite: number }): number {
  return parts.input + parts.output + parts.cacheRead + parts.cacheWrite
}

test('breakdown exposes USD parts that sum to costUsd and keeps calculateTokenCost shape unchanged', () => {
  const countsValue = counts({
    inputTokens: 1_000_000,
    outputTokens: 1_000_000,
    reasoningTokens: 400_000,
    cacheReadTokens: 2_000_000,
    cacheWriteTokens: 1_000_000,
  })
  const match = matchFor({ input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75, reasoning: 20 })
  const breakdown = calculateTokenCostBreakdown(countsValue, match)
  const total = calculateTokenCost(countsValue, match)

  // The original calculator returns exactly its two-field shape.
  assert.deepEqual(Object.keys(total).sort(), ['costUsd', 'pricingStatus'])
  assert.deepEqual(total, { costUsd: breakdown.costUsd, pricingStatus: breakdown.pricingStatus })
  assert.deepEqual(Object.keys(breakdown.costParts).sort(), ['cacheRead', 'cacheWrite', 'input', 'output'])
  assertClose(breakdown.costParts.input, 3)
  assertClose(breakdown.costParts.output, 17) // 600k normal output + 400k reasoning output
  assertClose(breakdown.costParts.cacheRead, 0.6)
  assertClose(breakdown.costParts.cacheWrite, 3.75)
  assertClose(partsTotal(breakdown.costParts), breakdown.costUsd)
  assertClose(breakdown.costUsd, 3 + 17 + 0.6 + 3.75)
})

test('breakdown output folds reasoning when no reasoning price exists', () => {
  const breakdown = calculateTokenCostBreakdown(
    counts({ outputTokens: 1_000_000, reasoningTokens: 400_000 }),
    matchFor({ input: 1, output: 10 }),
  )
  assertClose(breakdown.costParts.input, 0)
  assertClose(breakdown.costParts.output, 10)
  assertClose(breakdown.costParts.cacheRead, 0)
  assertClose(breakdown.costParts.cacheWrite, 0)
  assertClose(partsTotal(breakdown.costParts), breakdown.costUsd)
})

test('breakdown cache parts fall back to the input rate', () => {
  const breakdown = calculateTokenCostBreakdown(
    counts({ inputTokens: 1_000_000, cacheReadTokens: 1_000_000, cacheWriteTokens: 500_000 }),
    matchFor({ input: 2, output: 8 }),
  )
  assertClose(breakdown.costParts.input, 2)
  assertClose(breakdown.costParts.output, 0)
  assertClose(breakdown.costParts.cacheRead, 2)
  assertClose(breakdown.costParts.cacheWrite, 1)
  assertClose(partsTotal(breakdown.costParts), 5)
})

test('breakdown free, no-price, and unmatched cases contribute zero parts', () => {
  const countsValue = counts({ inputTokens: 1_000_000, outputTokens: 500_000, cacheReadTokens: 100_000 })
  const cases = [
    [matchFor({ input: 0, output: 0 }), 'free'],
    [matchFor(undefined), 'no-price'],
    [{ matchType: 'unmatched', isReferencePrice: false } satisfies MatchResult, 'unmatched'],
    [undefined, 'unmatched'],
  ] as const
  for (const [match, status] of cases) {
    const breakdown = calculateTokenCostBreakdown(countsValue, match)
    assert.equal(breakdown.pricingStatus, status)
    assert.equal(breakdown.costUsd, 0)
    assert.deepEqual(breakdown.costParts, { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 })
    const total = calculateTokenCost(countsValue, match)
    assert.deepEqual(total, { costUsd: 0, pricingStatus: status })
  }
})

test('breakdown marks reference prices while keeping parts consistent', () => {
  const breakdown = calculateTokenCostBreakdown(
    counts({ inputTokens: 1_000_000, outputTokens: 1_000_000 }),
    matchFor({ input: 2, output: 8 }, { matchType: 'canonical', isReferencePrice: true }),
  )
  assert.equal(breakdown.pricingStatus, 'reference')
  assertClose(breakdown.costParts.input, 2)
  assertClose(breakdown.costParts.output, 8)
  assertClose(partsTotal(breakdown.costParts), breakdown.costUsd)
})

test('cache-only and reasoning-only rates are priced and never labeled free', () => {
  const writeOnly = calculateTokenCostBreakdown(
    counts({ cacheWriteTokens: 1_000_000 }),
    matchFor({ input: 0, output: 0, cacheWrite: 2 }),
  )
  assert.equal(writeOnly.pricingStatus, 'matched')
  assertClose(writeOnly.costUsd, 2)
  assert.deepEqual(writeOnly.costParts, { input: 0, output: 0, cacheRead: 0, cacheWrite: 2 })
  assert.deepEqual(
    calculateTokenCost(counts({ cacheWriteTokens: 1_000_000 }), matchFor({ input: 0, output: 0, cacheWrite: 2 })),
    { costUsd: 2, pricingStatus: 'matched' },
  )

  const readOnly = calculateTokenCostBreakdown(
    counts({ cacheReadTokens: 1_000_000 }),
    matchFor({ input: 0, output: 0, cacheRead: 3 }),
  )
  assert.equal(readOnly.pricingStatus, 'matched')
  assertClose(readOnly.costUsd, 3)
  assert.deepEqual(readOnly.costParts, { input: 0, output: 0, cacheRead: 3, cacheWrite: 0 })

  const reasoningOnly = calculateTokenCostBreakdown(
    counts({ outputTokens: 250_000, reasoningTokens: 250_000 }),
    matchFor({ input: 0, output: 0, reasoning: 4 }),
  )
  assert.equal(reasoningOnly.pricingStatus, 'matched')
  assertClose(reasoningOnly.costUsd, 1)
  assert.deepEqual(reasoningOnly.costParts, { input: 0, output: 1, cacheRead: 0, cacheWrite: 0 })
})

test('free is decided by effective rates, not usage (zero usage and all-zero rates)', () => {
  const zeroCounts = counts()
  const cacheRate = matchFor({ input: 0, output: 0, cacheWrite: 2 })
  const zeroUsageCacheRate = calculateTokenCostBreakdown(zeroCounts, cacheRate)
  assert.equal(zeroUsageCacheRate.pricingStatus, 'matched')
  assert.equal(zeroUsageCacheRate.costUsd, 0)
  assert.deepEqual(zeroUsageCacheRate.costParts, { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 })

  const zeroUsageOutputRate = calculateTokenCostBreakdown(zeroCounts, matchFor({ input: 0, output: 5 }))
  assert.equal(zeroUsageOutputRate.pricingStatus, 'matched')
  assert.equal(zeroUsageOutputRate.costUsd, 0)

  const zeroUsageReasoningRate = calculateTokenCostBreakdown(
    zeroCounts,
    matchFor({ input: 0, output: 0, reasoning: 1 }),
  )
  assert.equal(zeroUsageReasoningRate.pricingStatus, 'matched')
  assert.equal(zeroUsageReasoningRate.costUsd, 0)

  // Effective cache rates fall back to input; input=0 makes them zero.
  const allZeroFallback = calculateTokenCostBreakdown(
    counts({ cacheWriteTokens: 1_000_000 }),
    matchFor({ input: 0, output: 0 }),
  )
  assert.equal(allZeroFallback.pricingStatus, 'free')
  assert.equal(allZeroFallback.costUsd, 0)
  assert.deepEqual(allZeroFallback.costParts, { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 })

  // Explicit zero cache and reasoning rates stay free with or without usage.
  const allZeroExplicit = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0 }
  assert.equal(calculateTokenCostBreakdown(zeroCounts, matchFor(allZeroExplicit)).pricingStatus, 'free')
  assert.equal(
    calculateTokenCostBreakdown(
      counts({ inputTokens: 10, cacheReadTokens: 20, cacheWriteTokens: 30, outputTokens: 40, reasoningTokens: 10 }),
      matchFor(allZeroExplicit),
    ).pricingStatus,
    'free',
  )
})
