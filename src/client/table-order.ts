/**
 * Display-only ordering for the breakdown table. The Host returns rows by
 * cost; the dashboard presents them by provider, then model, ascending without
 * mutating the Host result array.
 */
import type { UsageBreakdownRow } from '../shared/types.ts'

/**
 * Return a new array sorted by provider and then model in ascending order.
 * @param rows - Host breakdown rows (never mutated).
 * @returns sorted copy.
 */
export function sortBreakdownRows(rows: readonly UsageBreakdownRow[]): UsageBreakdownRow[] {
  return [...rows].sort((left, right) => {
    if (left.provider !== right.provider) return left.provider < right.provider ? -1 : 1
    if (left.model !== right.model) return left.model < right.model ? -1 : 1
    return 0
  })
}
