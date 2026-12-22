/**
 * Display-only ordering for the breakdown table. Rows are shown by estimated
 * cost descending, with deterministic token/provider/model tie-breakers, and
 * the Host result array is never mutated.
 */
import type { UsageBreakdownRow } from '../shared/types.ts'

/**
 * Return a new array sorted by cost descending (then total tokens descending,
 * provider and model ascending).
 * @param rows - Host breakdown rows (never mutated).
 * @returns sorted copy.
 */
export function sortBreakdownRows<
  T extends Pick<UsageBreakdownRow, 'costUsd' | 'totalTokens' | 'provider' | 'model'>,
>(rows: readonly T[]): T[] {
  return [...rows].sort((left, right) => {
    if (left.costUsd !== right.costUsd) return right.costUsd - left.costUsd
    if (left.totalTokens !== right.totalTokens) return right.totalTokens - left.totalTokens
    if (left.provider !== right.provider) return left.provider < right.provider ? -1 : 1
    if (left.model !== right.model) return left.model < right.model ? -1 : 1
    return 0
  })
}
