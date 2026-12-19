/**
 * Pure token-cost calculation shared by the query layer.
 *
 * All `cost` fields are USD per 1M tokens. The ledger stores only raw token
 * counts; prices are applied at query time so a catalog refresh re-prices
 * history immediately.
 */

import type { MatchResult, PricingStatus, TokenCounts, UsageCostParts } from '../shared/types.ts'

export interface CostCalculation {
  costUsd: number
  pricingStatus: PricingStatus
}

export interface CostBreakdownCalculation extends CostCalculation {
  /** USD cost split by category; shares the one pricing formula. */
  costParts: UsageCostParts
}

const MILLION = 1_000_000

/**
 * Coerce one count to a finite non-negative number.
 * @param value - count read from a bucket.
 * @returns a safe count.
 */
function safeCount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0
  return value
}

/**
 * Shared pricing implementation behind both public calculators.
 *
 * Rules (docs/DESIGN.md §4.2):
 * - no match or an entry without `cost` yields `0` with `unmatched` / `no-price`;
 * - `cost.input === 0 && cost.output === 0` yields `free`;
 * - cache read/write missing their own price fall back to the input price;
 * - reasoning tokens are billed at `cost.reasoning` when present, otherwise
 *   folded into the normal output price.
 * @param counts - token counts to price.
 * @param match - match result from the current pricing catalog.
 * @returns total cost, status, and per-category USD cost parts.
 */
function computeTokenCost(
  counts: Pick<TokenCounts, 'inputTokens' | 'outputTokens' | 'cacheReadTokens' | 'cacheWriteTokens' | 'reasoningTokens'>,
  match: MatchResult | null | undefined,
): CostBreakdownCalculation {
  const zeroParts = (): UsageCostParts => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 })
  if (match === null || match === undefined || match.matchType === 'unmatched' || match.entry === undefined) {
    return { costUsd: 0, pricingStatus: 'unmatched', costParts: zeroParts() }
  }
  const cost = match.entry.cost
  if (cost === undefined) {
    return { costUsd: 0, pricingStatus: 'no-price', costParts: zeroParts() }
  }

  const costInput = safeCount(cost.input)
  const costOutput = safeCount(cost.output)
  const costCacheRead = safeCount(cost.cacheRead ?? costInput)
  const costCacheWrite = safeCount(cost.cacheWrite ?? costInput)
  const costReasoning = cost.reasoning === undefined ? undefined : safeCount(cost.reasoning)

  const inputTokens = safeCount(counts.inputTokens)
  const outputTokens = safeCount(counts.outputTokens)
  const cacheReadTokens = safeCount(counts.cacheReadTokens)
  const cacheWriteTokens = safeCount(counts.cacheWriteTokens)
  const reasoningTokens = safeCount(counts.reasoningTokens)

  const inputCost = (inputTokens * costInput) / MILLION
  const cacheReadCost = (cacheReadTokens * costCacheRead) / MILLION
  const cacheWriteCost = (cacheWriteTokens * costCacheWrite) / MILLION

  let outputCost: number
  if (costReasoning !== undefined && reasoningTokens > 0) {
    const normalOut = Math.max(0, outputTokens - reasoningTokens)
    outputCost = (normalOut * costOutput + reasoningTokens * costReasoning) / MILLION
  } else {
    outputCost = (outputTokens * costOutput) / MILLION
  }

  const costUsd = inputCost + cacheReadCost + cacheWriteCost + outputCost
  // "Free" describes the price list, not this request's usage or computed
  // amount: every effective rate (including cache and reasoning) must be zero.
  const explicitlyFree = costInput === 0
    && costOutput === 0
    && costCacheRead === 0
    && costCacheWrite === 0
    && (costReasoning === undefined || costReasoning === 0)
  const pricingStatus: PricingStatus = explicitlyFree
    ? 'free'
    : match.isReferencePrice || match.matchType === 'canonical' || match.matchType === 'keyword'
      ? 'reference'
      : 'matched'
  return {
    costUsd,
    pricingStatus,
    costParts: {
      input: inputCost,
      output: outputCost,
      cacheRead: cacheReadCost,
      cacheWrite: cacheWriteCost,
    },
  }
}

/**
 * Estimate the USD cost of one token-count aggregate under a match result.
 * @param counts - token counts to price.
 * @param match - match result from the current pricing catalog.
 * @returns estimated USD cost and the pricing status for UI badges.
 */
export function calculateTokenCost(
  counts: Pick<TokenCounts, 'inputTokens' | 'outputTokens' | 'cacheReadTokens' | 'cacheWriteTokens' | 'reasoningTokens'>,
  match: MatchResult | null | undefined,
): CostCalculation {
  const { costUsd, pricingStatus } = computeTokenCost(counts, match)
  return { costUsd, pricingStatus }
}

/**
 * Same cost calculation as {@link calculateTokenCost}, additionally exposing
 * the USD parts that sum to the total. `output` includes reasoning billing.
 * @param counts - token counts to price.
 * @param match - match result from the current pricing catalog.
 * @returns total cost, status, and USD cost parts.
 */
export function calculateTokenCostBreakdown(
  counts: Pick<TokenCounts, 'inputTokens' | 'outputTokens' | 'cacheReadTokens' | 'cacheWriteTokens' | 'reasoningTokens'>,
  match: MatchResult | null | undefined,
): CostBreakdownCalculation {
  return computeTokenCost(counts, match)
}
