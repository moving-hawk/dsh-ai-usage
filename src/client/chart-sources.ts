/**
 * Pure source-stacking helpers for the trend chart.
 *
 * A series point may carry `sources` (one entry per raw `(provider, model)`
 * combination active in that period). When absent, the chart falls back to the
 * legacy single-bar rendering. The helpers here only compute groupings,
 * ordering, labels, and stable color slots; they never mutate their inputs and
 * never introduce non-zero height for zero or unknown-priced usage.
 */
import type { PricingStatus, TokenCounts, UsageSeriesPoint } from '../shared/types.ts'
import {
  displayModelName,
  modelMergeKey,
  type BreakdownGroupBy,
} from './breakdown-group.ts'
import type { ChartMetric } from './chart-scale.ts'
import { formatUsd } from './format.ts'
import { isUnknownPricingStatus, type CostCoverage } from './cost-coverage.ts'
import { modelDisplayName } from './model-display.ts'

/** One raw provider/model source of a period, as returned by the Host. */
export interface ChartSource extends TokenCounts {
  provider: string
  model: string
  /** Matched clean canonical model name; omitted for unmatched sources. */
  canonicalModel?: string
  totalTokens: number
  costUsd: number
  pricingStatus: PricingStatus
}

/** A series point with optional per-source breakdown. */
export type ChartPoint = UsageSeriesPoint & { sources?: readonly ChartSource[] }

/** Number of sources given their own color/legend entry. */
export const TOP_SOURCE_LIMIT = 4

/** Number of distinct host-theme palette slots. */
export const SOURCE_COLOR_COUNT = 4

/** Palette slot for a labeled source, or `other` for the folded remainder. */
export type SourceColorSlot = 0 | 1 | 2 | 3 | 'other'

/** One source row in the detail panel. */
export interface ChartSourceRow {
  key: string
  provider?: string
  model: string
  /** Primary display line for the active grouping mode. */
  label: string
  /** Muted second line (provider / model count subtitle). */
  subtitle?: string
  totalTokens: number
  costUsd: number
  pricingStatus: PricingStatus
  /** Whether the source is one of the range-wide top sources. */
  isTop: boolean
  colorSlot: SourceColorSlot
  /** Sum of known cost; unknown quotes contribute zero. */
  knownCostUsd: number
  hasKnownCost: boolean
  hasUnknownCost: boolean
  /** Active-metric value used for ordering and stacking. */
  value: number
  /** Number of raw sources aggregated into this row. */
  memberCount: number
}

/** One tooltip/stack group: either a top source or the folded `other` group. */
export interface ChartSourceGroup {
  key: string
  kind: 'source' | 'other'
  provider?: string
  model?: string
  /** Primary display line for the active grouping mode. */
  label: string
  /** Muted second line, e.g. the provider or a provider/model count. */
  subtitle?: string
  totalTokens: number
  costUsd: number
  pricingStatus?: PricingStatus
  knownCostUsd: number
  hasKnownCost: boolean
  hasUnknownCost: boolean
  /** Active-metric value used for ordering and stacking. */
  value: number
  colorSlot: SourceColorSlot
  /** Number of raw sources folded into this group (1 for a top source). */
  memberCount: number
}

/**
 * One legend entry; `other` is present only when more than the top sources
 * exist. Every source entry exposes its `provider` separately so the UI can
 * always render it as a muted second line instead of baking it into the model
 * label; the folded `other` entry has no provider.
 */
export interface ChartLegendEntry {
  key: string
  kind: 'source' | 'other'
  provider?: string
  model?: string
  label: string
  /** Muted second line, e.g. the provider or a provider/model count. */
  subtitle?: string
  /** Raw model id when the primary label shortened it (for a title hint). */
  fullLabel?: string
  /** Raw single-model id when a provider-group subtitle shortened it. */
  fullSubLabel?: string
  value: number
  colorSlot: SourceColorSlot
}

/** Per-bucket plan; `hasSources` is false for legacy points without `sources`. */
export interface ChartBucketPlan {
  hasSources: boolean
  /** All source rows, sorted by active metric descending (for the detail panel). */
  rows: readonly ChartSourceRow[]
  /** Top sources present in the bucket plus one folded `other` group. */
  groups: readonly ChartSourceGroup[]
  /**
   * Cost-quote coverage of this bucket's source rows when the point supplies
   * `sources` (including an empty array). Absent for legacy points without the
   * field, where the caller falls back to the range-wide coverage.
   */
  coverage?: CostCoverage
}

/** Range-wide plan shared by the legend, bars, tooltip, and detail panel. */
export interface ChartSourcePlan {
  hasSources: boolean
  topKeys: readonly string[]
  legend: readonly ChartLegendEntry[]
  buckets: readonly ChartBucketPlan[]
}

/** Localized count labels for grouped chart sources. */
export interface ChartGroupLabelForms {
  providerCount?: (count: number) => string
  modelCount?: (count: number) => string
}

interface SourceAggregate {
  key: string
  provider: string
  model: string
  totalTokens: number
  costUsd: number
  knownCostUsd: number
  hasKnownCost: boolean
  hasUnknownCost: boolean
  pricingStatus: PricingStatus
  providers: Set<string>
  /** Distinct aligned model keys mapped to the first raw model id seen. */
  models: Map<string, string>
  displayFallback: string
  displayCanonical?: string
  memberCount: number
}

const PRICING_STATUS_RANK: Record<PricingStatus, number> = {
  free: 0,
  matched: 1,
  reference: 2,
  'no-price': 3,
  unmatched: 4,
}

function weakerPricingStatus(left: PricingStatus, right: PricingStatus): PricingStatus {
  return PRICING_STATUS_RANK[left] >= PRICING_STATUS_RANK[right] ? left : right
}

function finiteNonNegative(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0
}

/**
 * Whether a source carries any token or cost activity. Empty placeholders
 * (`totalTokens === 0 && costUsd === 0`) are filtered out of bars, legends,
 * and tooltip rows so they never create a hollow "Other" entry.
 * @param source - raw provider/model source.
 * @returns true when the source has tokens or recorded cost.
 */
export function isMeaningfulSource(
  source: Pick<ChartSource, 'totalTokens' | 'costUsd'>,
): boolean {
  return finiteNonNegative(source.totalTokens) > 0 || finiteNonNegative(source.costUsd) > 0
}

/**
 * Stable key for a raw provider/model pair.
 * @param provider - raw provider name.
 * @param model - raw model id.
 * @returns collision-free key.
 */
export function sourceKey(provider: string, model: string): string {
  return `${provider}\u0000${model}`
}

/**
 * Stable aggregation key for one source under the active chart grouping mode.
 * `model` previews the same alignment as the breakdown table (`canonicalModel`
 * first, otherwise normalized path/channel-suffix cleanup); `provider` folds
 * every model of a provider together.
 * @param source - raw provider/model source.
 * @param groupBy - breakdown grouping mode mirrored by the chart.
 * @returns aggregation key.
 */
export function chartGroupKey(
  source: Pick<ChartSource, 'provider' | 'model' | 'canonicalModel'>,
  groupBy: BreakdownGroupBy,
): string {
  if (groupBy === 'model') return `model\u0000${modelMergeKey(source)}`
  if (groupBy === 'provider') return `provider\u0000${source.provider}`
  return sourceKey(source.provider, source.model)
}

function formatProviderCount(count: number, labels?: ChartGroupLabelForms): string {
  return labels?.providerCount?.(count) ?? `${count} providers`
}

function formatModelCount(count: number, labels?: ChartGroupLabelForms): string {
  return labels?.modelCount?.(count) ?? `${count} models`
}

/**
 * Compact model label for legends and tooltips: the segment after the last
 * `/` (e.g. `deepseek/deepseek-chat` -> `deepseek-chat`), falling back to the
 * full id when stripping would leave nothing.
 * @param model - raw model id.
 * @returns short model name.
 */
export function shortModelName(model: string): string {
  const trimmed = model.trim()
  if (trimmed === '') return model
  const slash = trimmed.lastIndexOf('/')
  const short = slash >= 0 ? trimmed.slice(slash + 1) : trimmed
  return short === '' ? trimmed : short
}

/**
 * Read the optional source array from a series point. An absent or empty array
 * means the point is rendered with the legacy single-bar fallback.
 * @param point - series point from the query.
 * @returns source list, or undefined for a legacy point.
 */
export function readSources(point: UsageSeriesPoint | ChartPoint): readonly ChartSource[] | undefined {
  const sources = (point as ChartPoint).sources
  return Array.isArray(sources) && sources.length > 0 ? sources : undefined
}

function compareRows(left: ChartSourceRow, right: ChartSourceRow): number {
  if (left.value !== right.value) return right.value - left.value
  const leftProvider = left.provider ?? ''
  const rightProvider = right.provider ?? ''
  if (leftProvider !== rightProvider) return leftProvider < rightProvider ? -1 : 1
  if (left.model !== right.model) return left.model < right.model ? -1 : 1
  return left.key < right.key ? -1 : left.key > right.key ? 1 : 0
}

function compareGroups(left: ChartSourceGroup, right: ChartSourceGroup): number {
  if (left.value !== right.value) return right.value - left.value
  if (left.kind !== right.kind) return left.kind === 'source' ? -1 : 1
  const leftProvider = left.provider ?? ''
  const rightProvider = right.provider ?? ''
  if (leftProvider !== rightProvider) return leftProvider < rightProvider ? -1 : 1
  const leftModel = left.model ?? ''
  const rightModel = right.model ?? ''
  if (leftModel !== rightModel) return leftModel < rightModel ? -1 : 1
  if (left.label !== right.label) return left.label < right.label ? -1 : 1
  return left.key < right.key ? -1 : left.key > right.key ? 1 : 0
}

function createAggregate(key: string, source: ChartSource): SourceAggregate {
  return {
    key,
    provider: source.provider,
    model: source.model,
    totalTokens: 0,
    costUsd: 0,
    knownCostUsd: 0,
    hasKnownCost: false,
    hasUnknownCost: false,
    pricingStatus: source.pricingStatus,
    providers: new Set(),
    models: new Map(),
    displayFallback: '',
    memberCount: 0,
  }
}

function addSourceToAggregate(aggregate: SourceAggregate, source: ChartSource): void {
  const totalTokens = finiteNonNegative(source.totalTokens)
  const costUsd = finiteNonNegative(source.costUsd)
  const unknown = isUnknownPricingStatus(source.pricingStatus)
  aggregate.totalTokens += totalTokens
  aggregate.costUsd += costUsd
  if (unknown) {
    aggregate.hasUnknownCost = true
  } else {
    aggregate.knownCostUsd += costUsd
    aggregate.hasKnownCost = true
  }
  aggregate.pricingStatus = aggregate.memberCount === 0
    ? source.pricingStatus
    : weakerPricingStatus(aggregate.pricingStatus, source.pricingStatus)
  aggregate.providers.add(source.provider)
  const modelKey = modelMergeKey(source)
  if (!aggregate.models.has(modelKey)) aggregate.models.set(modelKey, source.model)
  const display = displayModelName(source)
  if (typeof source.canonicalModel === 'string' && source.canonicalModel.trim() !== '') {
    if (aggregate.displayCanonical === undefined) aggregate.displayCanonical = display
  } else if (aggregate.displayFallback === '') {
    aggregate.displayFallback = display
  }
  aggregate.memberCount += 1
}

interface AggregateView {
  /** Tooltip/detail primary line. */
  label: string
  /** Legend primary line (short model name in the ungrouped view). */
  legendLabel: string
  subtitle?: string
  /** Raw model id when the primary label was shortened. */
  fullLabel?: string
  /** Raw model id when the provider-mode single-model subtitle was shortened. */
  fullSubLabel?: string
  provider?: string
  model?: string
}

function viewOf(
  aggregate: SourceAggregate,
  groupBy: BreakdownGroupBy,
  labels?: ChartGroupLabelForms,
): AggregateView {
  if (groupBy === 'none') {
    const shortModel = modelDisplayName(aggregate.model)
    return {
      label: shortModel,
      legendLabel: shortModel,
      subtitle: aggregate.provider,
      ...(shortModel === aggregate.model ? {} : { fullLabel: aggregate.model }),
      provider: aggregate.provider,
      model: aggregate.model,
    }
  }
  if (groupBy === 'model') {
    const display = aggregate.displayCanonical ?? aggregate.displayFallback
    const providers = [...aggregate.providers].sort()
    const count = providers.length
    const single = count === 1 ? providers[0] : undefined
    const subtitle = count === 0
      ? undefined
      : count === 1
        ? single
        : formatProviderCount(count, labels)
    return {
      label: display,
      legendLabel: display,
      subtitle,
      provider: single,
      model: display,
    }
  }
  const provider = aggregate.provider
  const count = aggregate.models.size
  const rawSingleModel = count === 1 ? aggregate.models.values().next().value as string | undefined : undefined
  const singleModel = rawSingleModel === undefined ? undefined : modelDisplayName(rawSingleModel)
  const fullSubLabel = rawSingleModel !== undefined && rawSingleModel !== singleModel
    ? rawSingleModel
    : undefined
  const subtitle = count === 0
    ? undefined
    : count === 1
      ? singleModel
      : formatModelCount(count, labels)
  return {
    label: provider,
    legendLabel: provider,
    subtitle,
    ...(fullSubLabel === undefined ? {} : { fullSubLabel }),
    provider,
    model: singleModel,
  }
}

/**
 * Aggregate range-wide totals without depending on the active metric, so the
 * top-four set and their color slots stay stable when switching Token/金额.
 */
function aggregateSources(
  points: readonly UsageSeriesPoint[],
  groupBy: BreakdownGroupBy,
): SourceAggregate[] {
  const totals = new Map<string, SourceAggregate>()
  for (const point of points) {
    const sources = readSources(point)
    if (sources === undefined) continue
    for (const source of sources) {
      if (!isMeaningfulSource(source)) continue
      const key = chartGroupKey(source, groupBy)
      const existing = totals.get(key)
      if (existing === undefined) {
        const created = createAggregate(key, source)
        addSourceToAggregate(created, source)
        totals.set(key, created)
      } else {
        addSourceToAggregate(existing, source)
      }
    }
  }
  return [...totals.values()].sort((left, right) => {
    if (left.totalTokens !== right.totalTokens) return right.totalTokens - left.totalTokens
    if (left.knownCostUsd !== right.knownCostUsd) return right.knownCostUsd - left.knownCostUsd
    return left.key < right.key ? -1 : left.key > right.key ? 1 : 0
  })
}

function aggregateMetricValue(
  aggregate: SourceAggregate,
  metric: ChartMetric,
  groupBy: BreakdownGroupBy,
): number {
  if (metric === 'tokens') return aggregate.totalTokens
  // Grouped sources (like breakdown rows) sum only known quotes; unknown
  // pricing never inflates a merged cost bucket.
  return groupBy === 'none' ? aggregate.costUsd : aggregate.knownCostUsd
}

function compareCostAggregates(left: SourceAggregate, right: SourceAggregate): number {
  if (left.knownCostUsd !== right.knownCostUsd) return right.knownCostUsd - left.knownCostUsd
  if (left.totalTokens !== right.totalTokens) return right.totalTokens - left.totalTokens
  return left.key < right.key ? -1 : left.key > right.key ? 1 : 0
}

/**
 * Select the active metric's top sources and their color slots.
 *
 * The token top four always anchor slots `0..3` in token-rank order. Under the
 * cost metric the top four are re-selected by known cost, but any entry that
 * also belongs to the token anchors keeps its original slot; only the slots
 * freed by dropped token anchors are handed to new cost entrants in ascending
 * order. This surfaces the biggest spenders without ever recoloring a shared
 * model.
 */
function selectTopSources(
  aggregates: readonly SourceAggregate[],
  metric: ChartMetric,
  groupBy: BreakdownGroupBy,
): { topAggregates: SourceAggregate[]; colorByKey: Map<string, number> } {
  const tokenTop = aggregates.slice(0, TOP_SOURCE_LIMIT)
  const anchorSlots = new Map<string, number>()
  tokenTop.forEach((entry, index) => { anchorSlots.set(entry.key, index) })
  if (metric === 'tokens') {
    return { topAggregates: tokenTop, colorByKey: anchorSlots }
  }

  const costCandidates = aggregates.filter(entry => (
    entry.knownCostUsd > 0 || aggregateMetricValue(entry, 'cost', groupBy) > 0
  ))
  const topAggregates = [...costCandidates].sort(compareCostAggregates).slice(0, TOP_SOURCE_LIMIT)
  const colorByKey = new Map<string, number>()
  const usedSlots = new Set<number>()
  for (const entry of topAggregates) {
    const anchor = anchorSlots.get(entry.key)
    if (anchor === undefined) continue
    colorByKey.set(entry.key, anchor)
    usedSlots.add(anchor)
  }
  let nextFreeSlot = 0
  for (const entry of topAggregates) {
    if (colorByKey.has(entry.key)) continue
    while (usedSlots.has(nextFreeSlot)) nextFreeSlot += 1
    colorByKey.set(entry.key, nextFreeSlot)
    usedSlots.add(nextFreeSlot)
  }
  return { topAggregates, colorByKey }
}

/** Flatten every raw source present in a series (used for legend stats fallbacks). */
export function collectChartSources(points: readonly UsageSeriesPoint[]): ChartSource[] {
  const sources: ChartSource[] = []
  for (const point of points) {
    const raw = readSources(point)
    if (raw === undefined) continue
    for (const source of raw) sources.push(source)
  }
  return sources
}

function sourceCoverage(sources: readonly ChartSource[]): CostCoverage {
  let hasKnown = false
  let hasUnknown = false
  for (const source of sources) {
    if (source.requests <= 0 && source.totalTokens <= 0) continue
    if (isUnknownPricingStatus(source.pricingStatus)) hasUnknown = true
    else hasKnown = true
  }
  if (!hasKnown && !hasUnknown) return 'empty'
  if (hasKnown && hasUnknown) return 'partial'
  return hasUnknown ? 'none' : 'full'
}

function bucketPlan(
  point: UsageSeriesPoint,
  metric: ChartMetric,
  topKeys: ReadonlySet<string>,
  colorByKey: ReadonlyMap<string, number>,
  groupBy: BreakdownGroupBy,
  labels: ChartGroupLabelForms | undefined,
  otherLabel: string,
): ChartBucketPlan {
  const rawSources = (point as ChartPoint).sources
  const hasSourceField = Array.isArray(rawSources)
  const sources = readSources(point)
  if (sources === undefined) {
    // Legacy points (no `sources` field) keep the range-wide coverage; a new
    // point with an empty source list has its own `empty` bucket coverage.
    return hasSourceField
      ? { hasSources: false, rows: [], groups: [], coverage: 'empty' }
      : { hasSources: false, rows: [], groups: [] }
  }

  const meaningfulSources = sources.filter(isMeaningfulSource)
  if (meaningfulSources.length === 0) {
    return { hasSources: false, rows: [], groups: [], coverage: 'empty' }
  }

  const grouped = new Map<string, SourceAggregate>()
  for (const source of meaningfulSources) {
    const key = chartGroupKey(source, groupBy)
    const existing = grouped.get(key)
    if (existing === undefined) {
      const created = createAggregate(key, source)
      addSourceToAggregate(created, source)
      grouped.set(key, created)
    } else {
      addSourceToAggregate(existing, source)
    }
  }

  const rows = [...grouped.values()]
    .map((aggregate) => {
      const view = viewOf(aggregate, groupBy, labels)
      const isTop = topKeys.has(aggregate.key)
      const slot = colorByKey.get(aggregate.key)
      return {
        key: aggregate.key,
        provider: view.provider ?? '',
        model: view.model ?? '',
        label: view.label,
        subtitle: view.subtitle,
        totalTokens: aggregate.totalTokens,
        costUsd: aggregate.costUsd,
        pricingStatus: aggregate.pricingStatus,
        isTop,
        colorSlot: isTop && slot !== undefined ? slot as SourceColorSlot : 'other',
        knownCostUsd: aggregate.knownCostUsd,
        hasKnownCost: aggregate.hasKnownCost,
        hasUnknownCost: aggregate.hasUnknownCost,
        value: metric === 'tokens'
          ? aggregate.totalTokens
          : (groupBy === 'none' ? aggregate.costUsd : aggregate.knownCostUsd),
        memberCount: aggregate.memberCount,
      } satisfies ChartSourceRow
    })
    .sort(compareRows)

  const groups: ChartSourceGroup[] = []
  const otherRows: ChartSourceRow[] = []
  for (const row of rows) {
    if (row.isTop) {
      groups.push({
        key: row.key,
        kind: 'source',
        provider: row.provider === '' ? undefined : row.provider,
        model: row.model === '' ? undefined : row.model,
        label: row.label,
        subtitle: row.subtitle,
        totalTokens: row.totalTokens,
        costUsd: row.costUsd,
        pricingStatus: row.pricingStatus,
        knownCostUsd: row.knownCostUsd,
        hasKnownCost: row.hasKnownCost,
        hasUnknownCost: row.hasUnknownCost,
        value: row.value,
        colorSlot: row.colorSlot,
        memberCount: row.memberCount,
      })
    } else {
      otherRows.push(row)
    }
  }
  if (otherRows.length > 0) {
    const knownCostUsd = otherRows.reduce((sum, row) => sum + row.knownCostUsd, 0)
    groups.push({
      key: 'other',
      kind: 'other',
      label: otherLabel,
      totalTokens: otherRows.reduce((sum, row) => sum + row.totalTokens, 0),
      costUsd: otherRows.reduce((sum, row) => sum + row.costUsd, 0),
      knownCostUsd,
      hasKnownCost: otherRows.some(row => row.hasKnownCost),
      hasUnknownCost: otherRows.some(row => row.hasUnknownCost),
      value: otherRows.reduce((sum, row) => sum + row.value, 0),
      colorSlot: 'other',
      memberCount: otherRows.reduce((sum, row) => sum + row.memberCount, 0),
    })
  }
  groups.sort(compareGroups)
  return { hasSources: true, rows, groups, coverage: sourceCoverage(meaningfulSources) }
}

/**
 * Build the range-wide source plan for one metric perspective.
 * @param points - series points of the current query.
 * @param metric - active chart metric.
 * @param otherLabel - localized label for the folded `other` legend entry.
 * @returns top source keys, legend entries, and per-bucket rows/groups.
 */
export function buildChartSourcePlan(
  points: readonly UsageSeriesPoint[],
  metric: ChartMetric,
  otherLabel: string,
  groupBy: BreakdownGroupBy = 'none',
  labels?: ChartGroupLabelForms,
): ChartSourcePlan {
  const aggregates = aggregateSources(points, groupBy)
  const { topAggregates, colorByKey } = selectTopSources(aggregates, metric, groupBy)
  const topKeys = topAggregates.map(entry => entry.key)
  const topKeySet = new Set(topKeys)
  const foldedAggregates = aggregates.filter(entry => !topKeySet.has(entry.key))

  const legend: ChartLegendEntry[] = topAggregates.map(entry => {
    const slot = colorByKey.get(entry.key)
    const view = viewOf(entry, groupBy, labels)
    return {
      key: entry.key,
      kind: 'source',
      provider: view.provider,
      model: view.model,
      label: view.legendLabel,
      subtitle: view.subtitle,
      ...(view.fullLabel === undefined ? {} : { fullLabel: view.fullLabel }),
      ...(view.fullSubLabel === undefined ? {} : { fullSubLabel: view.fullSubLabel }),
      value: aggregateMetricValue(entry, metric, groupBy),
      colorSlot: slot === undefined ? 'other' : slot as SourceColorSlot,
    }
  })
  if (foldedAggregates.length > 0) {
    legend.push({
      key: 'other',
      kind: 'other',
      label: otherLabel,
      value: foldedAggregates.reduce(
        (sum, entry) => sum + aggregateMetricValue(entry, metric, groupBy),
        0,
      ),
      colorSlot: 'other',
    })
  }

  return {
    hasSources: aggregates.length > 0,
    topKeys,
    legend,
    buckets: points.map(point => bucketPlan(
      point,
      metric,
      topKeySet,
      colorByKey,
      groupBy,
      labels,
      otherLabel,
    )),
  }
}

/**
 * Format a source row's cost: unknown quotes show a dash, while fully known
 * quotes (including explicit free) show USD. A folded `other` group that mixes
 * known and unknown prices also shows a dash instead of an unqualified
 * subtotal; the click-through source list keeps each row's own value.
 * @param row - source or group cost fields.
 * @returns display string.
 */
export function sourceCostLabel(row: {
  hasKnownCost: boolean
  hasUnknownCost?: boolean
  knownCostUsd: number
}): string {
  if (!row.hasKnownCost || row.hasUnknownCost === true) return '—'
  return formatUsd(row.knownCostUsd)
}

/** Minimum gap between a tooltip and the chart's top/bottom edges. */
export const TOOLTIP_EDGE_MARGIN_VERTICAL = 8

/**
 * Height reserved under the tooltip card for the X-axis baseline and its time
 * labels. A tooltip's bottom edge stops above this band so it never covers
 * labels such as `05:00` or `08:00`.
 */
export const TOOLTIP_BOTTOM_RESERVE = 36

/**
 * Estimated tooltip height for compact padding, border, the two-line
 * date/total header, and the source-list separator.
 */
const TOOLTIP_FIXED_HEIGHT = 52

/** Estimated height reserved for the "click to see all" hint row. */
const TOOLTIP_HINT_HEIGHT = 20

export interface TooltipSourceBudget {
  /** How many leading source groups fit in the tooltip. */
  visibleCount: number
  /** Remaining groups available by clicking the chart for the full list. */
  hiddenCount: number
}

export interface TooltipSourceEstimate {
  /** First-line model label (or the localized folded-other label). */
  label: string
  /** Second-line provider name, absent for the folded-other group. */
  provider?: string
}

/** Main/sub line heights of a compact two-line source row. */
const TOOLTIP_SOURCE_MAIN_LINE_HEIGHT = 14
const TOOLTIP_SOURCE_SUB_LINE_HEIGHT = 13
const TOOLTIP_SOURCE_MIN_ROW_HEIGHT = 27
/**
 * Horizontal space reserved in a source row for the swatch, gaps, and the
 * single right-aligned column that stacks the two numeric values. The
 * model/provider column wraps inside the remaining width.
 */
const TOOLTIP_SOURCE_FIXED_WIDTH = 88
/** Height of one compact single-line row in the legacy token breakdown. */
const TOOLTIP_STATIC_ROW_HEIGHT = 14

function estimateTooltipRowHeight(row: TooltipSourceEstimate, maxWidth: number): number {
  const modelWidth = Math.max(36, maxWidth - TOOLTIP_SOURCE_FIXED_WIDTH)
  const modelLines = Math.max(1, Math.ceil((row.label.length * 5.8) / modelWidth))
  const providerChars = row.provider?.length ?? 0
  const providerLines = providerChars > 0
    ? Math.max(1, Math.ceil((providerChars * 5.6) / modelWidth))
    : 0
  return Math.max(
    TOOLTIP_SOURCE_MIN_ROW_HEIGHT,
    modelLines * TOOLTIP_SOURCE_MAIN_LINE_HEIGHT
      + providerLines * TOOLTIP_SOURCE_SUB_LINE_HEIGHT
      + 2,
  )
}

function tooltipRowHeights(
  groupCount: number,
  maxWidth: number,
  rows?: readonly TooltipSourceEstimate[],
): number[] {
  const total = Math.max(0, Math.floor(groupCount))
  const fallbackRowHeight = maxWidth >= 232 ? 29 : maxWidth >= 160 ? 34 : 40
  return Array.from({ length: total }, (_, index) => {
    const row = rows?.[index]
    return row === undefined
      ? fallbackRowHeight
      : estimateTooltipRowHeight(row, maxWidth)
  })
}

/**
 * Decide how many tooltip source groups fit inside the chart frame. Each
 * source shows the primary/subtitle lines in a wrapping left column and the
 * two right-aligned values stacked on the right; when row estimates are
 * provided, wrapped label and subtitle lengths are included.
 * The estimate uses the tooltip's clamped max width and the frame's real
 * height. When the full list does not fit, leading groups are kept and one
 * hint row is reserved for the click-through full source panel.
 * @param groupCount - number of source groups available for the bucket.
 * @param maxWidth - tooltip max width already clamped to the chart frame.
 * @param frameHeight - rendered chart frame height in CSS pixels.
 * @param rows - optional labels/providers used to estimate wrapped row heights.
 * @returns visible source count and hidden leftover count.
 */
export function fitTooltipSources(
  groupCount: number,
  maxWidth: number,
  frameHeight: number,
  rows?: readonly TooltipSourceEstimate[],
): TooltipSourceBudget {
  const total = Math.max(0, Math.floor(groupCount))
  if (total === 0) return { visibleCount: 0, hiddenCount: 0 }
  const availableHeight = Math.max(0, frameHeight - 2 * TOOLTIP_EDGE_MARGIN_VERTICAL)
  const room = Math.max(0, availableHeight - TOOLTIP_FIXED_HEIGHT)
  const heights = tooltipRowHeights(total, maxWidth, rows)
  const totalHeight = heights.reduce((sum, height) => sum + height, 0)
  if (totalHeight <= room) return { visibleCount: total, hiddenCount: 0 }
  // Reserve the full click-through hint first; rows get only what remains.
  // If even the first row does not fit, show zero rows and keep the hint.
  const limit = Math.max(0, room - TOOLTIP_HINT_HEIGHT)
  let used = 0
  let visibleCount = 0
  while (visibleCount < total - 1 && used + heights[visibleCount]! <= limit) {
    used += heights[visibleCount]!
    visibleCount += 1
  }
  return { visibleCount, hiddenCount: total - visibleCount }
}

/**
 * Estimate the rendered height of the tooltip card for one source budget, so
 * vertical placement can clamp the card inside the frame without waiting for
 * a browser layout pass.
 * @param groupCount - number of source groups available for the bucket.
 * @param maxWidth - tooltip width in CSS pixels.
 * @param budget - visible/hidden source counts from `fitTooltipSources`.
 * @param rows - optional labels/providers used to estimate wrapped heights.
 * @returns estimated card height in CSS pixels.
 */
export function estimateTooltipHeight(
  groupCount: number,
  maxWidth: number,
  budget: TooltipSourceBudget,
  rows?: readonly TooltipSourceEstimate[],
  staticRowCount = 0,
): number {
  const heights = tooltipRowHeights(groupCount, maxWidth, rows)
  const visible = heights
    .slice(0, Math.max(0, budget.visibleCount))
    .reduce((sum, height) => sum + height, 0)
  const hint = budget.hiddenCount > 0 ? TOOLTIP_HINT_HEIGHT : 0
  const staticRows = Math.max(0, Math.floor(staticRowCount)) * TOOLTIP_STATIC_ROW_HEIGHT
  return TOOLTIP_FIXED_HEIGHT + visible + hint + staticRows
}

/** Preferred maximum tooltip width in pixels (compact two-line value layout). */
export const TOOLTIP_MAX_WIDTH = 204

/** Minimum gap between a tooltip and the chart's left/right edge. */
export const TOOLTIP_EDGE_MARGIN = 8

/** Horizontal gap between a bar and the beside-it tooltip. */
export const TOOLTIP_BAR_GAP = 12

export interface SideTooltipLayout {
  /** Side of the bar the card is placed on. */
  side: 'left' | 'right'
  /** Left edge of the card in CSS pixels, clamped inside the frame. */
  left: number
  /** Card width in CSS pixels, clamped to the available side space. */
  width: number
}

export interface SideTooltipInput {
  /** Bar left edge in CSS pixels. */
  barLeft: number
  /** Bar right edge in CSS pixels. */
  barRight: number
  /** Measured frame width in CSS pixels. */
  frameWidth: number
  /** Maximum card width; defaults to `TOOLTIP_MAX_WIDTH`. */
  maxWidth?: number
  /** Horizontal gap from the bar; defaults to `TOOLTIP_BAR_GAP`. */
  gap?: number
  /** Minimum distance from the frame edges; defaults to `TOOLTIP_EDGE_MARGIN`. */
  margin?: number
}

/**
 * Place the tooltip horizontally beside the active bar: to its right when the
 * bar is in the left half of the frame, to its left otherwise. The width is
 * clamped to the space on that side and the card never crosses the frame.
 * @param input - bar bounds, frame width, and optional gap/margin overrides.
 * @returns chosen side, left edge, and width in CSS pixels.
 */
export function placeSideTooltip(input: SideTooltipInput): SideTooltipLayout {
  const margin = input.margin ?? TOOLTIP_EDGE_MARGIN
  const gap = input.gap ?? TOOLTIP_BAR_GAP
  const frameWidth = Math.max(0, input.frameWidth)
  const center = (input.barLeft + input.barRight) / 2
  const side: 'left' | 'right' = center <= frameWidth / 2 ? 'right' : 'left'
  const available = side === 'right'
    ? frameWidth - margin - (input.barRight + gap)
    : (input.barLeft - gap) - margin
  const maxWidth = input.maxWidth ?? TOOLTIP_MAX_WIDTH
  const width = Math.max(0, Math.min(maxWidth, available))
  const unclampedLeft = side === 'right'
    ? input.barRight + gap
    : input.barLeft - gap - width
  const left = Math.min(
    Math.max(unclampedLeft, margin),
    Math.max(margin, frameWidth - margin - width),
  )
  return {
    side,
    left: Math.round(left * 100) / 100,
    width: Math.round(width * 100) / 100,
  }
}

export interface TooltipTopInput {
  /** Bar top in CSS pixels. */
  barTop: number
  /** Estimated tooltip height in CSS pixels. */
  cardHeight: number
  /** Frame height in CSS pixels. */
  frameHeight: number
  /** Minimum distance from the frame edges; defaults to `TOOLTIP_EDGE_MARGIN`. */
  margin?: number
  /** Preferred offset above the bar top; defaults to 6px. */
  offset?: number
  /** Bottom band kept clear of the card; defaults to `TOOLTIP_BOTTOM_RESERVE`. */
  bottomReserve?: number
}

/**
 * Place the tooltip vertically near the top / upper-middle of the active bar
 * and clamp it inside the frame's safe vertical band. The card's bottom edge
 * always stays above the X-axis baseline and its time labels (the bottom
 * reserve), and short bars pull the card down until it rests just above that
 * baseline instead of covering the axis.
 * @param input - bar top, card height, frame height, and optional overrides.
 * @returns top edge in CSS pixels.
 */
export function tooltipTopForBar(input: TooltipTopInput): number {
  const margin = input.margin ?? TOOLTIP_EDGE_MARGIN
  const offset = input.offset ?? 6
  const bottomReserve = Math.max(0, input.bottomReserve ?? TOOLTIP_BOTTOM_RESERVE)
  const preferred = input.barTop - offset
  const bottomLimit = input.frameHeight - bottomReserve
  const maxTop = Math.max(0, bottomLimit - Math.max(0, input.cardHeight))
  const minTop = Math.min(margin, maxTop)
  const top = Math.min(Math.max(preferred, minTop), maxTop)
  return Math.round(top * 100) / 100
}

export interface TooltipLayout {
  /** Center position of the tooltip, already clamped to the container. */
  x: number
  /** Maximum width that keeps the tooltip inside both container edges. */
  maxWidth: number
}

/**
 * Clamp a tooltip center and width to the chart's actual available width so
 * the absolutely positioned, non-interactive tooltip never crosses an edge.
 * @param center - desired center x (the active slot center).
 * @param containerWidth - measured chart frame width.
 * @returns clamped center and maximum width.
 */
export function tooltipLayout(center: number, containerWidth: number): TooltipLayout {
  const width = Math.max(0, containerWidth)
  const maxWidth = Math.max(0, Math.min(TOOLTIP_MAX_WIDTH, width - 2 * TOOLTIP_EDGE_MARGIN))
  const half = maxWidth / 2
  const minX = TOOLTIP_EDGE_MARGIN + half
  const maxX = Math.max(minX, width - TOOLTIP_EDGE_MARGIN - half)
  const x = Math.min(Math.max(center, minX), maxX)
  return { x, maxWidth }
}

/**
 * Project a tooltip center from the SVG viewBox width into the frame's real
 * CSS width, then clamp it there. The SVG has a 280px minimum viewBox width
 * but scales down with `width: 100%`, so positioning must use the measured
 * frame width rather than the virtual width.
 * @param viewCenter - slot center in viewBox coordinates.
 * @param viewWidth - SVG viewBox width used for layout (at least the minimum).
 * @param actualWidth - measured CSS width of the chart frame.
 * @returns tooltip layout in real CSS pixels.
 */
export function projectTooltipLayout(
  viewCenter: number,
  viewWidth: number,
  actualWidth: number,
): TooltipLayout {
  const width = Math.max(0, actualWidth)
  const scale = viewWidth > 0 ? width / viewWidth : 1
  return tooltipLayout(viewCenter * scale, width)
}
