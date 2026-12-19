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
import type { ChartMetric } from './chart-scale.ts'
import { formatUsd } from './format.ts'
import { isUnknownPricingStatus, type CostCoverage } from './cost-coverage.ts'

/** One raw provider/model source of a period, as returned by the Host. */
export interface ChartSource extends TokenCounts {
  provider: string
  model: string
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
  provider: string
  model: string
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
}

/** One tooltip/stack group: either a top source or the folded `other` group. */
export interface ChartSourceGroup {
  key: string
  kind: 'source' | 'other'
  provider?: string
  model?: string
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
 * exist. A source entry's `provider` is set only when duplicate short model
 * names need it to disambiguate, so the UI can render it as muted secondary
 * text instead of baking it into the model label.
 */
export interface ChartLegendEntry {
  key: string
  kind: 'source' | 'other'
  provider?: string
  model?: string
  label: string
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

interface SourceAggregate {
  key: string
  provider: string
  model: string
  value: number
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

function sourceMetricValue(source: Pick<ChartSource, 'totalTokens' | 'costUsd'>, metric: ChartMetric): number {
  return finiteNonNegative(metric === 'tokens' ? source.totalTokens : source.costUsd)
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
  if (left.provider !== right.provider) return left.provider < right.provider ? -1 : 1
  return left.model < right.model ? -1 : left.model > right.model ? 1 : 0
}

function compareGroups(left: ChartSourceGroup, right: ChartSourceGroup): number {
  if (left.value !== right.value) return right.value - left.value
  if (left.kind !== right.kind) return left.kind === 'source' ? -1 : 1
  const leftProvider = left.provider ?? ''
  const rightProvider = right.provider ?? ''
  if (leftProvider !== rightProvider) return leftProvider < rightProvider ? -1 : 1
  const leftModel = left.model ?? ''
  const rightModel = right.model ?? ''
  return leftModel < rightModel ? -1 : leftModel > rightModel ? 1 : 0
}

function aggregateSources(points: readonly UsageSeriesPoint[], metric: ChartMetric): SourceAggregate[] {
  const totals = new Map<string, SourceAggregate>()
  for (const point of points) {
    const sources = readSources(point)
    if (sources === undefined) continue
    for (const source of sources) {
      if (!isMeaningfulSource(source)) continue
      const key = sourceKey(source.provider, source.model)
      const existing = totals.get(key)
      const value = sourceMetricValue(source, metric)
      if (existing === undefined) {
        totals.set(key, {
          key,
          provider: source.provider,
          model: source.model,
          value,
        })
      } else {
        existing.value += value
      }
    }
  }
  return [...totals.values()].sort((left, right) => {
    if (left.value !== right.value) return right.value - left.value
    if (left.provider !== right.provider) return left.provider < right.provider ? -1 : 1
    return left.model < right.model ? -1 : left.model > right.model ? 1 : 0
  })
}

function hashString(value: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/**
 * Assign distinct palette slots to the top sources. Slots depend on the set of
 * keys (and their stable hash), not on per-bucket ordering, so a source keeps
 * its color across bars and re-renders.
 */
function assignColorSlots(topKeys: readonly string[]): Map<string, number> {
  const used = new Array<boolean>(SOURCE_COLOR_COUNT).fill(false)
  const slots = new Map<string, number>()
  for (const key of [...topKeys].sort()) {
    let slot = hashString(key) % SOURCE_COLOR_COUNT
    while (used[slot]) slot = (slot + 1) % SOURCE_COLOR_COUNT
    used[slot] = true
    slots.set(key, slot)
  }
  return slots
}

function legendLabels(entries: ReadonlyArray<{ key: string; provider: string; model: string }>): Map<string, {
  label: string
  provider?: string
}> {
  const shortCounts = new Map<string, number>()
  for (const entry of entries) {
    const short = shortModelName(entry.model)
    shortCounts.set(short, (shortCounts.get(short) ?? 0) + 1)
  }
  const labels = new Map<string, { label: string; provider?: string }>()
  for (const entry of entries) {
    const short = shortModelName(entry.model) || entry.model
    // Same short model name across providers: keep the short model label and
    // expose the provider separately so the legend can mute it instead of
    // gluing a slash-qualified string onto the model name.
    labels.set(entry.key, (shortCounts.get(short) ?? 0) > 1
      ? { label: short, provider: entry.provider }
      : { label: short })
  }
  return labels
}

function sourceRow(source: ChartSource, isTop: boolean, colorSlot: SourceColorSlot, metric: ChartMetric): ChartSourceRow {
  const unknown = isUnknownPricingStatus(source.pricingStatus)
  return {
    key: sourceKey(source.provider, source.model),
    provider: source.provider,
    model: source.model,
    totalTokens: finiteNonNegative(source.totalTokens),
    costUsd: finiteNonNegative(source.costUsd),
    pricingStatus: source.pricingStatus,
    isTop,
    colorSlot,
    knownCostUsd: unknown ? 0 : finiteNonNegative(source.costUsd),
    hasKnownCost: !unknown,
    hasUnknownCost: unknown,
    value: sourceMetricValue(source, metric),
  }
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

  const rows = meaningfulSources
    .map(source => {
      const key = sourceKey(source.provider, source.model)
      const isTop = topKeys.has(key)
      const slot = colorByKey.get(key)
      return sourceRow(source, isTop, isTop && slot !== undefined ? slot as SourceColorSlot : 'other', metric)
    })
    .sort(compareRows)

  const groups: ChartSourceGroup[] = []
  const otherRows: ChartSourceRow[] = []
  for (const row of rows) {
    if (row.isTop) {
      groups.push({
        key: row.key,
        kind: 'source',
        provider: row.provider,
        model: row.model,
        totalTokens: row.totalTokens,
        costUsd: row.costUsd,
        pricingStatus: row.pricingStatus,
        knownCostUsd: row.knownCostUsd,
        hasKnownCost: row.hasKnownCost,
        hasUnknownCost: row.hasUnknownCost,
        value: row.value,
        colorSlot: row.colorSlot,
        memberCount: 1,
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
      totalTokens: otherRows.reduce((sum, row) => sum + row.totalTokens, 0),
      costUsd: otherRows.reduce((sum, row) => sum + row.costUsd, 0),
      knownCostUsd,
      hasKnownCost: otherRows.some(row => row.hasKnownCost),
      hasUnknownCost: otherRows.some(row => row.hasUnknownCost),
      value: otherRows.reduce((sum, row) => sum + row.value, 0),
      colorSlot: 'other',
      memberCount: otherRows.length,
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
): ChartSourcePlan {
  const aggregates = aggregateSources(points, metric)
  const topAggregates = aggregates.slice(0, TOP_SOURCE_LIMIT)
  const topKeys = topAggregates.map(entry => entry.key)
  const topKeySet = new Set(topKeys)
  const colorByKey = assignColorSlots(topKeys)
  const labels = legendLabels(topAggregates)

  const legend: ChartLegendEntry[] = topAggregates.map(entry => {
    const slot = colorByKey.get(entry.key)
    const labeled = labels.get(entry.key) ?? { label: shortModelName(entry.model) }
    return {
      key: entry.key,
      kind: 'source',
      provider: labeled.provider,
      model: entry.model,
      label: labeled.label,
      value: entry.value,
      colorSlot: slot === undefined ? 'other' : slot as SourceColorSlot,
    }
  })
  if (aggregates.length > topAggregates.length) {
    legend.push({
      key: 'other',
      kind: 'other',
      label: otherLabel,
      value: aggregates.slice(TOP_SOURCE_LIMIT).reduce((sum, entry) => sum + entry.value, 0),
      colorSlot: 'other',
    })
  }

  return {
    hasSources: aggregates.length > 0,
    topKeys,
    legend,
    buckets: points.map(point => bucketPlan(point, metric, topKeySet, colorByKey)),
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

/** Estimated tooltip height for padding, title, and the two summary rows. */
const TOOLTIP_FIXED_HEIGHT = 90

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

const TOOLTIP_SOURCE_LINE_HEIGHT = 15
const TOOLTIP_SOURCE_MIN_ROW_HEIGHT = 30
/**
 * Horizontal space reserved in a source row for the swatch, gaps, and the two
 * right-aligned numeric values. The model/provider column wraps inside the
 * remaining width.
 */
const TOOLTIP_SOURCE_FIXED_WIDTH = 132

function estimateTooltipRowHeight(row: TooltipSourceEstimate, maxWidth: number): number {
  const modelWidth = Math.max(36, maxWidth - TOOLTIP_SOURCE_FIXED_WIDTH)
  const modelLines = Math.max(1, Math.ceil((row.label.length * 5.8) / modelWidth))
  const providerChars = row.provider?.length ?? 0
  const providerLines = providerChars > 0
    ? Math.max(1, Math.ceil((providerChars * 5.6) / modelWidth))
    : 0
  return Math.max(
    TOOLTIP_SOURCE_MIN_ROW_HEIGHT,
    (modelLines + providerLines) * TOOLTIP_SOURCE_LINE_HEIGHT + 2,
  )
}

function tooltipRowHeights(
  groupCount: number,
  maxWidth: number,
  rows?: readonly TooltipSourceEstimate[],
): number[] {
  const total = Math.max(0, Math.floor(groupCount))
  const fallbackRowHeight = maxWidth >= 240 ? 32 : maxWidth >= 160 ? 38 : 44
  return Array.from({ length: total }, (_, index) => {
    const row = rows?.[index]
    return row === undefined
      ? fallbackRowHeight
      : estimateTooltipRowHeight(row, maxWidth)
  })
}

/**
 * Decide how many tooltip source groups fit inside the chart frame. Each
 * source shows the model and provider in a wrapping left column and two
 * right-aligned numbers; when row estimates are provided, wrapped model and
 * provider lengths are included.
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
): number {
  const heights = tooltipRowHeights(groupCount, maxWidth, rows)
  const visible = heights
    .slice(0, Math.max(0, budget.visibleCount))
    .reduce((sum, height) => sum + height, 0)
  const hint = budget.hiddenCount > 0 ? TOOLTIP_HINT_HEIGHT : 0
  return TOOLTIP_FIXED_HEIGHT + visible + hint
}

/** Preferred maximum tooltip width in pixels. */
export const TOOLTIP_MAX_WIDTH = 280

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
