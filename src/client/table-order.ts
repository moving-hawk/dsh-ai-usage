/**
 * Display-only ordering for the breakdown table. Rows default to most recently
 * used first (`lastUsedAt` descending), falling back to estimated cost
 * descending and the previous token/provider/model tie-breakers. Clicking a
 * numeric header cycles through the explicit sort state; unknown costs and
 * zero-denominator cache rates always sink to the bottom.
 *
 * The Host result array is never mutated and all helpers are pure so ordering
 * can be unit tested without React.
 */
import type { UsageBreakdownRow } from '../shared/types.ts'
import type { ChartMetric } from './chart-scale.ts'
import { isUnknownPricingStatus } from './cost-coverage.ts'

/** Numeric columns that can be sorted by clicking their header. */
export type BreakdownSortColumn =
  | 'requests'
  | 'input'
  | 'output'
  | 'cacheRead'
  | 'cacheHitRate'
  | 'total'

export type BreakdownSortDirection = 'asc' | 'desc'

/** Active header sort; `null`/absent restores the default ordering. */
export interface BreakdownSortState {
  column: BreakdownSortColumn
  direction: BreakdownSortDirection
}

export const BREAKDOWN_SORT_COLUMNS: readonly BreakdownSortColumn[] = [
  'requests',
  'input',
  'output',
  'cacheRead',
  'cacheHitRate',
  'total',
]

export type SortableBreakdownRow = Pick<
  UsageBreakdownRow,
  | 'provider'
  | 'model'
  | 'requests'
  | 'inputTokens'
  | 'outputTokens'
  | 'cacheReadTokens'
  | 'cacheWriteTokens'
  | 'totalTokens'
  | 'costUsd'
  | 'costParts'
  | 'pricingStatus'
  | 'lastUsedAt'
> & {
  /** Grouped rows may override the derived unknown-price flag. */
  costKnown?: boolean
}

/** Next header sort state for a click: default -> desc -> asc -> default. */
export function nextBreakdownSort(
  current: BreakdownSortState | null,
  column: BreakdownSortColumn,
): BreakdownSortState | null {
  if (current === null || current.column !== column) return { column, direction: 'desc' }
  if (current.direction === 'desc') return { column, direction: 'asc' }
  return null
}

function finiteTime(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

/** Previous default order: cost desc, total tokens desc, provider/model asc. */
function compareBaseRows(
  left: SortableBreakdownRow,
  right: SortableBreakdownRow,
): number {
  if (left.costUsd !== right.costUsd) return right.costUsd - left.costUsd
  if (left.totalTokens !== right.totalTokens) return right.totalTokens - left.totalTokens
  if (left.provider !== right.provider) return left.provider < right.provider ? -1 : 1
  if (left.model !== right.model) return left.model < right.model ? -1 : 1
  return 0
}

/**
 * Default order: rows with a valid `lastUsedAt` come before rows without one,
 * newest first among the dated rows; equal or absent timestamps fall back to
 * the base order. Keeping the dated/undated split ahead of the base
 * comparison makes this a strict weak order even for mixed legacy/new rows.
 */
function compareDefaultRows(
  left: SortableBreakdownRow,
  right: SortableBreakdownRow,
): number {
  const leftTime = finiteTime(left.lastUsedAt)
  const rightTime = finiteTime(right.lastUsedAt)
  const leftDated = leftTime !== undefined
  const rightDated = rightTime !== undefined
  if (leftDated !== rightDated) return leftDated ? -1 : 1
  if (leftTime !== undefined && rightTime !== undefined && leftTime !== rightTime) {
    return rightTime - leftTime
  }
  return compareBaseRows(left, right)
}

function costKnownOf(row: SortableBreakdownRow): boolean {
  return row.costKnown ?? !isUnknownPricingStatus(row.pricingStatus)
}

function cacheRateOf(row: SortableBreakdownRow): number | null {
  const denom = row.inputTokens + row.cacheReadTokens + row.cacheWriteTokens
  if (!Number.isFinite(denom) || denom <= 0) return null
  return row.cacheReadTokens / denom
}

function finiteSortValue(value: undefined | number): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function sortValueOf(
  row: SortableBreakdownRow,
  column: BreakdownSortColumn,
  metric: ChartMetric,
): number | null {
  if (column === 'requests') return finiteSortValue(row.requests)
  if (column === 'cacheHitRate') {
    const rate = cacheRateOf(row)
    return rate === null ? null : finiteSortValue(rate)
  }

  if (metric === 'tokens') {
    if (column === 'input') return finiteSortValue(row.inputTokens)
    if (column === 'output') return finiteSortValue(row.outputTokens)
    if (column === 'cacheRead') return finiteSortValue(row.cacheReadTokens)
    return finiteSortValue(row.totalTokens)
  }

  // Cost perspective: an unknown quote (displayed as `—`) has no sort value.
  if (!costKnownOf(row)) return null
  if (column === 'total') return finiteSortValue(row.costUsd)
  const parts = row.costParts
  if (parts === undefined) return null
  if (column === 'input') return finiteSortValue(parts.input)
  if (column === 'output') return finiteSortValue(parts.output)
  return finiteSortValue(parts.cacheRead + parts.cacheWrite)
}

function compareBySort(
  left: SortableBreakdownRow,
  right: SortableBreakdownRow,
  sort: BreakdownSortState,
  metric: ChartMetric,
): number {
  const leftValue = sortValueOf(left, sort.column, metric)
  const rightValue = sortValueOf(right, sort.column, metric)
  // Missing values (`—`) always sink to the bottom in both directions.
  if (leftValue === null && rightValue === null) return compareBaseRows(left, right)
  if (leftValue === null) return 1
  if (rightValue === null) return -1
  if (leftValue !== rightValue) {
    return sort.direction === 'desc' ? rightValue - leftValue : leftValue - rightValue
  }
  return compareBaseRows(left, right)
}

/**
 * Return a sorted copy of the rows.
 * @param rows - breakdown rows (never mutated).
 * @param sort - active header sort; `null` uses the default recent-first order.
 * @param metric - active chart metric; decides which value the double-value columns sort by.
 * @returns sorted copy.
 */
export function sortBreakdownRows<T extends SortableBreakdownRow>(
  rows: readonly T[],
  sort: BreakdownSortState | null = null,
  metric: ChartMetric = 'tokens',
): T[] {
  return [...rows].sort((left, right) => (
    sort === null
      ? compareDefaultRows(left, right)
      : compareBySort(left, right, sort, metric)
  ))
}
