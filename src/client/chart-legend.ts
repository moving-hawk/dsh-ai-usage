/**
 * Pure legend-stat helpers: aggregate the same breakdown rows shown in the
 * detail table under the active chart grouping so a legend hover bubble can
 * report total tokens, total known cost, cache-hit rate, and folded item count.
 */
import type { PricingStatus, TokenCounts, UsageBreakdownRow } from '../shared/types.ts'
import { chartGroupKey, type ChartLegendEntry } from './chart-sources.ts'
import type { BreakdownGroupBy } from './breakdown-group.ts'
import type { ChartMetric } from './chart-scale.ts'
import { isUnknownPricingStatus } from './cost-coverage.ts'
import { formatPercent, formatTokens, formatUsd } from './format.ts'

/** Minimal row shape shared by breakdown rows and raw chart sources. */
export interface ChartLegendSourceRow extends TokenCounts {
  provider: string
  model: string
  canonicalModel?: string
  totalTokens: number
  costUsd: number
  pricingStatus: PricingStatus
}

/** Range-wide totals for one chart legend group. */
export interface ChartLegendTotals {
  totalTokens: number
  inputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
  /** Sum of known-quote costs; unknown quotes contribute zero. */
  costUsd: number
  /** Whether at least one member has a known quote (including explicit free). */
  costKnown: boolean
  /** Number of chart groups folded into an `other` entry. */
  itemCount: number
}

/** One formatted segment of a legend hover bubble. */
export interface LegendBubbleSegment {
  key: 'tokens' | 'cost' | 'rate' | 'items'
  text: string
  /** True for the metric currently displayed by the chart. */
  primary: boolean
}

function finiteNonNegative(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0
}

function emptyTotals(): ChartLegendTotals {
  return {
    totalTokens: 0,
    inputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    costUsd: 0,
    costKnown: false,
    itemCount: 0,
  }
}

function addTotals(target: ChartLegendTotals, source: ChartLegendTotals): void {
  target.totalTokens += source.totalTokens
  target.inputTokens += source.inputTokens
  target.cacheReadTokens += source.cacheReadTokens
  target.cacheWriteTokens += source.cacheWriteTokens
  target.costUsd += source.costUsd
  target.costKnown = target.costKnown || source.costKnown
  target.itemCount += source.itemCount
}

/**
 * Aggregate breakdown/source rows into chart legend keys.
 * @param rows - raw breakdown rows or series sources.
 * @param groupBy - active chart grouping mode.
 * @returns totals keyed by the same group key the chart plan uses.
 */
export function buildChartLegendStats(
  rows: readonly (ChartLegendSourceRow | UsageBreakdownRow)[],
  groupBy: BreakdownGroupBy,
): Map<string, ChartLegendTotals> {
  const stats = new Map<string, ChartLegendTotals>()
  for (const row of rows) {
    const totalTokens = finiteNonNegative(row.totalTokens)
    if (totalTokens <= 0 && finiteNonNegative(row.costUsd) <= 0) continue
    const key = chartGroupKey(row, groupBy)
    let current = stats.get(key)
    if (current === undefined) {
      current = emptyTotals()
      stats.set(key, current)
    }
    current.totalTokens += totalTokens
    current.inputTokens += finiteNonNegative(row.inputTokens)
    current.cacheReadTokens += finiteNonNegative(row.cacheReadTokens)
    current.cacheWriteTokens += finiteNonNegative(row.cacheWriteTokens)
    if (!isUnknownPricingStatus(row.pricingStatus)) {
      current.costKnown = true
      current.costUsd += finiteNonNegative(row.costUsd)
    }
  }
  return stats
}

/**
 * Add an `other` totals entry that sums every group outside the active top
 * keys. Its `itemCount` is the number of folded legend groups.
 * @param stats - per-group totals.
 * @param topKeys - keys currently colored as top sources.
 * @returns a copy of `stats` with `other` appended when non-empty.
 */
export function withOtherLegendTotals(
  stats: ReadonlyMap<string, ChartLegendTotals>,
  topKeys: readonly string[],
): Map<string, ChartLegendTotals> {
  const result = new Map(stats)
  const top = new Set(topKeys)
  const other = emptyTotals()
  let itemCount = 0
  for (const [key, totals] of stats) {
    if (top.has(key)) continue
    addTotals(other, totals)
    itemCount += 1
  }
  if (itemCount > 0) {
    other.itemCount = itemCount
    result.set('other', other)
  }
  return result
}

/**
 * Format a legend hover bubble's single-line segments.
 * @param entry - legend entry (`source` or `other`).
 * @param totals - range-wide totals for the entry.
 * @param metric - active chart metric whose segment is highlighted.
 * @param formatItems - localized formatter for the folded item count.
 * @returns ordered bubble segments without separators.
 */
export function legendBubbleSegments(
  entry: Pick<ChartLegendEntry, 'kind'>,
  totals: ChartLegendTotals | undefined,
  metric: ChartMetric,
  formatItems: (count: number) => string,
): LegendBubbleSegment[] {
  const resolved = totals ?? emptyTotals()
  const promptTokens = resolved.inputTokens + resolved.cacheReadTokens + resolved.cacheWriteTokens
  const rate = promptTokens > 0 ? formatPercent(resolved.cacheReadTokens / promptTokens) : '—'
  const segments: LegendBubbleSegment[] = [
    {
      key: 'tokens',
      text: `${formatTokens(resolved.totalTokens)} tok`,
      primary: metric === 'tokens',
    },
    {
      key: 'cost',
      text: resolved.costKnown ? formatUsd(resolved.costUsd) : '—',
      primary: metric === 'cost',
    },
    {
      key: 'rate',
      text: rate,
      primary: false,
    },
  ]
  if (entry.kind === 'other') {
    segments.push({
      key: 'items',
      text: formatItems(resolved.itemCount),
      primary: false,
    })
  }
  return segments
}
