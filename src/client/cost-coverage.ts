/**
 * Pure pricing-coverage helpers for the dashboard.
 *
 * A breakdown row's `pricingStatus` tells whether its cost is known:
 * `unmatched` and `no-price` are unknown, while `matched`, `reference`, and
 * `free` are known (an explicit free quote is a known $0, not missing pricing).
 */
import type { PricingStatus, UsageBreakdownRow } from '../shared/types.ts'
import { formatUsd } from './format.ts'

/** Coverage of estimated cost across the visible breakdown. */
export type CostCoverage = 'empty' | 'none' | 'partial' | 'full'

/**
 * Whether a pricing status represents an unknown price.
 * @param status - row pricing status from the Host.
 * @returns true for `unmatched` and `no-price`.
 */
export function isUnknownPricingStatus(status: PricingStatus): boolean {
  return status === 'unmatched' || status === 'no-price'
}

/**
 * Compute cost-quote coverage from breakdown rows. Rows with no requests or
 * tokens are ignored; a free row counts as a known quote.
 * @param rows - breakdown rows for the visible query.
 * @returns `empty` (no usage), `none` (all unknown), `partial` (mixed), or `full` (all known).
 */
export function computeCostCoverage(rows: readonly UsageBreakdownRow[]): CostCoverage {
  let hasKnown = false
  let hasUnknown = false
  for (const row of rows) {
    if (row.requests <= 0 && row.totalTokens <= 0) continue
    if (isUnknownPricingStatus(row.pricingStatus)) hasUnknown = true
    else hasKnown = true
  }
  if (!hasKnown && !hasUnknown) return 'empty'
  if (hasKnown && hasUnknown) return 'partial'
  return hasUnknown ? 'none' : 'full'
}

/**
 * Format a cost total for a coverage state. Fully unknown ranges show a dash
 * rather than a misleading `$0.00`; known and free quotes keep USD formatting.
 * @param costUsd - Host-estimated cost.
 * @param coverage - coverage state of the visible breakdown.
 * @returns display string.
 */
export function formatCoverageCost(costUsd: number, coverage: CostCoverage): string {
  return coverage === 'none' ? '—' : formatUsd(costUsd)
}

/**
 * Format one breakdown row's cost. Unknown quotes show a dash; free rows show
 * `$0.00`.
 * @param row - row cost and pricing status.
 * @returns display string.
 */
export function formatBreakdownCost(
  row: Pick<UsageBreakdownRow, 'costUsd' | 'pricingStatus'>,
): string {
  return isUnknownPricingStatus(row.pricingStatus) ? '—' : formatUsd(row.costUsd)
}
