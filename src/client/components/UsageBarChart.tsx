/**
 * Native React + SVG bar chart. Each time bucket is one equal-width slot with
 * bars growing upward from the zero baseline. When a point carries `sources`
 * the bar is stacked by the raw provider/model combination (top four sources
 * range-wide plus a folded "other" group); without `sources` the legacy single
 * bar is kept. The whole slot owns brush drag and double-click interaction,
 * while a tight hover rect around each non-zero bar shows the detail tooltip.
 */
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import type { UsageBreakdownRow, UsageGranularity, UsageSeriesPoint } from '../../shared/types.ts'
import type { BreakdownGroupBy } from '../breakdown-group.ts'
import {
  BRUSH_DRAG_THRESHOLD,
  brushSlotIndexAt,
  buildBrushSelection,
  type ChartBrushSelection,
} from '../chart-brush.ts'
import {
  buildChartLegendStats,
  legendBubbleSegments,
  withOtherLegendTotals,
} from '../chart-legend.ts'
import { buildChartTicks, chartHasData, formatChartAxisValue, type ChartMetric } from '../chart-scale.ts'
import {
  buildChartSourcePlan,
  collectChartSources,
  estimateTooltipHeight,
  fitTooltipSources,
  placeSideTooltip,
  sourceCostLabel,
  tooltipTopForBar,
  TOOLTIP_BOTTOM_RESERVE,
  type ChartSourceGroup,
  type SourceColorSlot,
} from '../chart-sources.ts'
import { formatCoverageCost, type CostCoverage } from '../cost-coverage.ts'
import { formatDateTimeLocal, formatTokens } from '../format.ts'
import type { Translate } from '../locales.ts'
import { HintBubble } from './HintBubble.tsx'

export type { ChartBrushSelection } from '../chart-brush.ts'

const CHART_HEIGHT = 260
const DEFAULT_CHART_WIDTH = 720
const MIN_CHART_WIDTH = 280
const PADDING = { top: 16, right: 16, bottom: 28, left: 64 } as const
const MULTILINE_AXIS_EXTRA_HEIGHT = 12
const BAR_WIDTH_RATIO = 0.72
const BAR_MAX_WIDTH = 36
const BAR_MIN_HEIGHT = 1
const TOOLTIP_ID = 'dsh-ai-usage-bar-tooltip'
export const TOOLTIP_HOVER_DELAY_MS = 350
const BRUSH_HANDLE_HIT_WIDTH = 12
const BRUSH_LABEL_CHAR_WIDTH = 6
const BRUSH_LABEL_GAP = 8
const BRUSH_LABEL_EDGE_PADDING = 6

export interface UsageBarChartProps {
  series: readonly UsageSeriesPoint[]
  granularity: UsageGranularity
  /** Controlled chart perspective owned by the page so it survives remounts. */
  metric: ChartMetric
  /** Grouping mode shared with the breakdown table. */
  groupBy?: BreakdownGroupBy
  /** Host breakdown rows used for legend hover totals (same grouping as the table). */
  breakdown?: readonly UsageBreakdownRow[]
  /**
   * Local breakdown rows for legend hover totals while a brush is locked.
   * Omitted when no matched local result exists; legend colors and ordering
   * still come from the outer `series`/`breakdown`.
   */
  legendBreakdown?: readonly UsageBreakdownRow[]
  /** Cost-quote coverage of the visible breakdown. */
  costCoverage: CostCoverage
  /** Called when a daily bucket is double-clicked to drill into its 24 hours. */
  onDayDoubleClick?: (bucketStartMs: number) => void
  /** Called when the plot is double-clicked to exit an active drill-down. */
  onDrilldownBack?: () => void
  /** Active local interval selection, already committed by the page. */
  brushSelection?: ChartBrushSelection | null
  /** Called with the committed drag selection, or `null` when a click clears it. */
  onBrushChange?: (selection: ChartBrushSelection | null) => void
  /** Called when the locked selection itself is double-clicked to zoom to it. */
  onBrushDoubleClick?: (selection: ChartBrushSelection) => void
  t: Translate
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

function formatAxisTimeLines(ms: number, granularity: UsageGranularity, spanMs: number): [string] | [string, string] {
  const date = new Date(ms)
  const day = `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
  if (granularity === 'day') return [day]
  const time = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`
  return spanMs > 24 * 3_600_000 ? [day, time] : [time]
}

function formatPointLabel(ms: number, granularity: UsageGranularity): string {
  return granularity === 'day' ? formatDateTimeLocal(ms).slice(0, 10) : formatDateTimeLocal(ms)
}

function dayKeyOf(ms: number): string {
  const date = new Date(ms)
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

function formatBrushDayLabel(ms: number): string {
  const date = new Date(ms)
  return `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

function formatBrushHourLabel(ms: number): string {
  const date = new Date(ms)
  return `${pad2(date.getHours())}:00`
}

function brushContainsIndex(selection: ChartBrushSelection, index: number): boolean {
  const start = Math.min(selection.startIndex, selection.endIndex)
  const end = Math.max(selection.startIndex, selection.endIndex)
  return index >= start && index <= end
}

function sameBrushSelection(left: ChartBrushSelection, right: ChartBrushSelection): boolean {
  return left.startIndex === right.startIndex
    && left.endIndex === right.endIndex
    && left.startMs === right.startMs
    && left.endMs === right.endMs
}

function matchesPointerId(activePointerId: number | null, event: PointerEvent): boolean {
  if (activePointerId === null || typeof event.pointerId !== 'number') return true
  return event.pointerId === activePointerId
}

function brushEdgeTargetIndex(
  viewBoxX: number,
  plotLeft: number,
  slotWidth: number,
  count: number,
  edge: 'start' | 'end',
): number {
  if (count <= 0 || !(slotWidth > 0)) return 0
  const raw = (viewBoxX - plotLeft) / slotWidth
  const index = edge === 'start' ? Math.floor(raw) : Math.ceil(raw) - 1
  return Math.max(0, Math.min(count - 1, index))
}

function isZeroUsage(point: UsageSeriesPoint): boolean {
  return point.totalTokens === 0 && point.costUsd === 0
}

function buildXTicks(count: number, plotWidth: number): number[] {
  if (count <= 0) return []
  const maxLabels = Math.max(2, Math.floor(plotWidth / 90))
  if (count <= maxLabels) return Array.from({ length: count }, (_, index) => index)
  const indexes = new Set<number>()
  for (let step = 0; step < maxLabels; step += 1) {
    indexes.add(Math.round((step / (maxLabels - 1)) * (count - 1)))
  }
  return [...indexes].sort((left, right) => left - right)
}

function sourceColorClass(slot: SourceColorSlot): string {
  return slot === 'other' ? 'dsh-ai-usage-sourceOther' : `dsh-ai-usage-source${slot}`
}

interface SourceRowProps {
  rowKey?: string
  colorSlot: SourceColorSlot
  label: string
  subtitle?: string
  tokens: string
  cost: string
  metric: ChartMetric
}

function renderSourceRow({
  rowKey,
  colorSlot,
  label,
  subtitle,
  tokens,
  cost,
  metric,
}: SourceRowProps) {
  const tokensFirst = metric === 'tokens'
  return (
    <div key={rowKey} className="dsh-ai-usage-sourceRow">
      <span className={`dsh-ai-usage-sourceSwatch ${sourceColorClass(colorSlot)}`} aria-hidden="true" />
      <span className="dsh-ai-usage-sourceModel">{label}</span>
      {subtitle === undefined
        ? null
        : <span className="dsh-ai-usage-sourceProvider">{subtitle}</span>}
      <span className="dsh-ai-usage-sourceValues">
        {tokensFirst
          ? (
              <>
                <span className="dsh-ai-usage-sourceTokens dsh-ai-usage-sourceValueMain">{tokens}</span>
                <span className="dsh-ai-usage-sourceCost dsh-ai-usage-sourceValueSub">{cost}</span>
              </>
            )
          : (
              <>
                <span className="dsh-ai-usage-sourceCost dsh-ai-usage-sourceValueMain">{cost}</span>
                <span className="dsh-ai-usage-sourceTokens dsh-ai-usage-sourceValueSub">{tokens}</span>
              </>
            )}
      </span>
    </div>
  )
}

/**
 * Render the trend panel for the active query.
 * @param props - series points, granularity, controlled metric, change callback, coverage, translator.
 * @returns chart panel element.
 */
export function UsageBarChart({
  series,
  granularity,
  metric,
  groupBy = 'none',
  breakdown,
  legendBreakdown,
  costCoverage,
  onDayDoubleClick,
  onDrilldownBack,
  brushSelection = null,
  onBrushChange,
  onBrushDoubleClick,
  t,
}: UsageBarChartProps) {
  const [width, setWidth] = useState(DEFAULT_CHART_WIDTH)
  const [actualWidth, setActualWidth] = useState(DEFAULT_CHART_WIDTH)
  const [hoverIndex, setHoverIndex] = useState<number | null>(null)
  const [focusIndex, setFocusIndex] = useState<number | null>(null)
  const [previewBrush, setPreviewBrush] = useState<ChartBrushSelection | null>(null)
  const [activeBrushHandle, setActiveBrushHandle] = useState<'start' | 'end' | null>(null)
  const [legendHoverKey, setLegendHoverKey] = useState<string | null>(null)
  const [legendFocusKey, setLegendFocusKey] = useState<string | null>(null)
  const [rovingIndex, setRovingIndex] = useState(0)
  const frameRef = useRef<HTMLDivElement>(null)
  const slotRefs = useRef<Array<SVGGElement | null>>([])
  const brushDragCleanupRef = useRef<(() => void) | null>(null)
  const activeDragPointerIdRef = useRef<number | null>(null)
  const handleDraggedRef = useRef(false)
  const hoverIndexRef = useRef<number | null>(null)
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingHoverIndexRef = useRef<number | null>(null)
  // A plain click that clears an active brush must not let the trailing
  // dblclick of the same gesture also exit the drill-down.
  const suppressNextDblClickRef = useRef(false)
  const suppressDblClickAtRef = useRef(0)

  const cancelHoverTimer = (): void => {
    if (hoverTimerRef.current !== null) {
      clearTimeout(hoverTimerRef.current)
      hoverTimerRef.current = null
    }
    pendingHoverIndexRef.current = null
  }

  useEffect(() => {
    const node = frameRef.current
    if (node === null) return
    const update = (): void => {
      const measured = Math.round(node.clientWidth)
      const next = Math.max(MIN_CHART_WIDTH, measured > 0 ? measured : DEFAULT_CHART_WIDTH)
      const nextActual = measured > 0 ? Math.max(1, measured) : DEFAULT_CHART_WIDTH
      setWidth(previous => previous === next ? previous : next)
      setActualWidth(previous => previous === nextActual ? previous : nextActual)
    }
    update()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update)
      return () => { window.removeEventListener('resize', update) }
    }
    const observer = new ResizeObserver(update)
    observer.observe(node)
    return () => { observer.disconnect() }
  }, [])

  const setHover = (next: number | null): void => {
    hoverIndexRef.current = next
    setHoverIndex(previous => previous === next ? previous : next)
  }

  useEffect(() => {
    brushDragCleanupRef.current?.()
    cancelHoverTimer()
    setHover(null)
    setFocusIndex(null)
    setPreviewBrush(null)
    setActiveBrushHandle(null)
    setLegendHoverKey(null)
    setLegendFocusKey(null)
    setRovingIndex(0)
    suppressNextDblClickRef.current = false
    handleDraggedRef.current = false
  }, [series, metric, groupBy, granularity])

  useEffect(() => () => {
    cancelHoverTimer()
    brushDragCleanupRef.current?.()
  }, [])

  const values = series.map(point => metric === 'tokens' ? point.totalTokens : point.costUsd)
  const hasData = chartHasData(metric, series.length, costCoverage)
  const sourcePlan = buildChartSourcePlan(
    series,
    metric,
    t('chart.other'),
    groupBy,
    {
      providerCount: count => t('table.group.providerCount', { count }),
      modelCount: count => t('table.group.modelCount', { count }),
    },
  )
  const legendTotals = withOtherLegendTotals(
    buildChartLegendStats(
      legendBreakdown ?? breakdown ?? collectChartSources(series),
      groupBy,
    ),
    sourcePlan.topKeys,
  )
  const activeLegendKey = legendHoverKey ?? legendFocusKey
  const plotWidth = Math.max(1, width - PADDING.left - PADDING.right)
  const plotHeight = CHART_HEIGHT - PADDING.top - PADDING.bottom
  const baseY = PADDING.top + plotHeight
  const maxValue = values.reduce((max, value) => Math.max(max, value), 0)
  const { max: yMax, step: yStep, ticks } = buildChartTicks(maxValue, metric)
  const slotWidth = series.length > 0 ? plotWidth / series.length : plotWidth
  const barWidth = Math.min(BAR_MAX_WIDTH, slotWidth * BAR_WIDTH_RATIO)
  const slotX = (index: number): number => PADDING.left + index * slotWidth
  const barX = (index: number): number => slotX(index) + (slotWidth - barWidth) / 2
  const barHeight = (value: number): number => {
    if (!(value > 0)) return 0
    return Math.max(BAR_MIN_HEIGHT, (value / yMax) * plotHeight)
  }
  const firstPoint = series[0]
  const lastPoint = series[series.length - 1]
  const spanMs = series.length > 1 && firstPoint !== undefined && lastPoint !== undefined
    ? lastPoint.bucketMs - firstPoint.bucketMs
    : 0
  const twoLineAxis = granularity === 'hour' && spanMs > 24 * 3_600_000
  const svgHeight = twoLineAxis ? CHART_HEIGHT + MULTILINE_AXIS_EXTRA_HEIGHT : CHART_HEIGHT
  const xTicks = buildXTicks(series.length, plotWidth)
  const activeIndex = hoverIndex ?? focusIndex
  const activePoint = activeIndex !== null ? series[activeIndex] : undefined
  const showTooltip = activeLegendKey === null
    && activePoint !== undefined
    && !isZeroUsage(activePoint)
    && previewBrush === null
  const dayDrillDown = granularity === 'day' && onDrilldownBack === undefined
    ? onDayDoubleClick
    : undefined
  const plotDoubleClick = onDrilldownBack
  const hoverHitDoubleClick = brushSelection !== null
    || (granularity === 'day' && onDayDoubleClick !== undefined)
    || plotDoubleClick !== undefined
  const activeBucket = activeIndex !== null ? sourcePlan.buckets[activeIndex] : undefined
  const activeCoverage = activeBucket?.coverage ?? costCoverage
  const frameHeight = actualWidth > 0 && width > 0
    ? svgHeight * (actualWidth / width)
    : svgHeight
  const scale = width > 0 ? actualWidth / width : 1
  const activeBarLeft = activeIndex !== null ? barX(activeIndex) * scale : 0
  const activeBarRight = activeIndex !== null ? (barX(activeIndex) + barWidth) * scale : 0
  const activeBarTop = activeIndex !== null
    ? (baseY - barHeight(values[activeIndex] ?? 0)) * scale
    : 0
  const sideTooltip = placeSideTooltip({
    barLeft: activeBarLeft,
    barRight: activeBarRight,
    frameWidth: actualWidth,
  })
  const tooltipSourceRows = activeBucket?.hasSources === true
    ? activeBucket.groups.map(group => ({
        label: group.label,
        provider: group.subtitle,
      }))
    : []
  const tooltipSourceCount = activeBucket?.hasSources === true ? activeBucket.groups.length : 0
  const tooltipSourceBudget = fitTooltipSources(
    tooltipSourceCount,
    sideTooltip.width,
    frameHeight,
    tooltipSourceRows,
  )
  const tooltipHeight = estimateTooltipHeight(
    tooltipSourceCount,
    sideTooltip.width,
    { visibleCount: tooltipSourceBudget.visibleCount, hiddenCount: 0 },
    tooltipSourceRows,
    activeBucket?.hasSources === true ? 0 : 4,
  )
  const tooltipTop = tooltipTopForBar({
    barTop: activeBarTop,
    cardHeight: tooltipHeight,
    frameHeight,
  })
  const activeTokens = activePoint === undefined ? '' : formatTokens(activePoint.totalTokens)
  const activeCost = activePoint === undefined
    ? ''
    : formatCoverageCost(activePoint.costUsd, activeCoverage)
  const tooltipPrimary = metric === 'tokens' ? activeTokens : activeCost
  const tooltipSecondary = metric === 'tokens' ? activeCost : activeTokens
  const lastIndex = Math.max(0, series.length - 1)
  const effectiveRovingIndex = Math.min(rovingIndex, lastIndex)
  const activeBrush = previewBrush ?? brushSelection
  const brushSpan = activeBrush === null || series.length === 0
    ? null
    : {
        start: Math.max(0, Math.min(lastIndex, Math.min(activeBrush.startIndex, activeBrush.endIndex))),
        end: Math.max(0, Math.min(lastIndex, Math.max(activeBrush.startIndex, activeBrush.endIndex))),
      }
  const brushLeft = brushSpan === null ? 0 : PADDING.left + brushSpan.start * slotWidth
  const brushRight = brushSpan === null ? 0 : PADDING.left + (brushSpan.end + 1) * slotWidth
  const brushLabels = (() => {
    if (brushSpan === null) return null
    const startPoint = series[brushSpan.start]
    const endPoint = series[brushSpan.end]
    if (startPoint === undefined || endPoint === undefined) return null
    const count = brushSpan.end - brushSpan.start + 1
    // A single bucket (or a selection too narrow for both edge labels) falls
    // back to a compact interval length like `1h`, `2h`, `1d`, or `3d`.
    const fallback = () => [{
      key: 'single',
      text: `${count}${granularity === 'hour' ? 'h' : 'd'}`,
      className: 'dsh-ai-usage-brushLabel dsh-ai-usage-brushLabelSingle',
    }]
    if (brushSpan.start === brushSpan.end) return fallback()
    const sameDay = dayKeyOf(startPoint.bucketMs) === dayKeyOf(endPoint.bucketMs)
    const crossDay = granularity === 'hour' && !sameDay
    const leftText = granularity === 'day'
      ? formatBrushDayLabel(startPoint.bucketMs)
      : formatBrushHourLabel(startPoint.bucketMs)
    const rightText = granularity === 'day'
      ? formatBrushDayLabel(endPoint.bucketMs)
      : formatBrushHourLabel(endPoint.bucketMs)
    // Cross-day hourly labels stack date above time on each edge, so each
    // side only needs the wider of the two five-character lines.
    const leftChars = crossDay
      ? Math.max(formatBrushDayLabel(startPoint.bucketMs).length, leftText.length)
      : leftText.length
    const rightChars = crossDay
      ? Math.max(formatBrushDayLabel(endPoint.bucketMs).length, rightText.length)
      : rightText.length
    const available = Math.max(0, (brushRight - brushLeft) * scale - BRUSH_LABEL_EDGE_PADDING * 2)
    const needed = (leftChars + rightChars) * BRUSH_LABEL_CHAR_WIDTH + BRUSH_LABEL_GAP
    if (available < needed) return fallback()
    if (crossDay) {
      return [
        {
          key: 'start-date',
          text: formatBrushDayLabel(startPoint.bucketMs),
          className: 'dsh-ai-usage-brushLabel dsh-ai-usage-brushLabelStart',
        },
        {
          key: 'start-time',
          text: leftText,
          className: 'dsh-ai-usage-brushLabel dsh-ai-usage-brushLabelInside dsh-ai-usage-brushLabelStart',
        },
        {
          key: 'end-date',
          text: formatBrushDayLabel(endPoint.bucketMs),
          className: 'dsh-ai-usage-brushLabel dsh-ai-usage-brushLabelEnd',
        },
        {
          key: 'end-time',
          text: rightText,
          className: 'dsh-ai-usage-brushLabel dsh-ai-usage-brushLabelInside dsh-ai-usage-brushLabelEnd',
        },
      ]
    }
    return [
      { key: 'start', text: leftText, className: 'dsh-ai-usage-brushLabel dsh-ai-usage-brushLabelStart' },
      { key: 'end', text: rightText, className: 'dsh-ai-usage-brushLabel dsh-ai-usage-brushLabelEnd' },
    ]
  })()
  const brushLabelContainerStyle = brushSpan === null
    ? undefined
    : {
        left: `${brushLeft * scale}px`,
        top: `${PADDING.top * scale}px`,
        width: `${Math.max(0, (brushRight - brushLeft) * scale)}px`,
        height: `${plotHeight * scale}px`,
      }
  const emptyMessage = metric === 'tokens'
    ? t('chart.empty')
    : costCoverage === 'none'
      ? t('chart.noPricing')
      : t('chart.empty')

  const pointerToViewBoxX = (event: ReactPointerEvent<SVGElement>): ((clientX: number) => number) => {
    const node = event.currentTarget as SVGElement | null | undefined
    const owner = node?.ownerSVGElement ?? null
    const rect = typeof owner?.getBoundingClientRect === 'function'
      ? owner.getBoundingClientRect()
      : null
    const renderedWidth = rect !== null && rect.width > 0 ? rect.width : width
    const viewBoxPerCssPixel = renderedWidth > 0 ? width / renderedWidth : 1
    const svgLeft = rect?.left ?? 0
    return (clientX: number): number => (clientX - svgLeft) * viewBoxPerCssPixel
  }

  const clearHover = (index?: number): void => {
    if (index !== undefined) {
      if (pendingHoverIndexRef.current === index) cancelHoverTimer()
      if (hoverIndexRef.current === index) setHover(null)
      return
    }
    cancelHoverTimer()
    setHover(null)
  }

  const activate = (index: number): void => {
    if (previewBrush !== null) return
    if (hoverIndexRef.current === index) return
    if (pendingHoverIndexRef.current === index) return
    cancelHoverTimer()
    setHover(null)
    pendingHoverIndexRef.current = index
    hoverTimerRef.current = setTimeout(() => {
      hoverTimerRef.current = null
      pendingHoverIndexRef.current = null
      setHover(index)
    }, TOOLTIP_HOVER_DELAY_MS)
  }

  const clearBarSelection = (): void => {
    clearHover()
    setFocusIndex(null)
  }

  const focusSlot = (index: number): void => {
    // Keyboard navigation must not keep a stale pointer hover active: focus
    // highlight, tooltip, and aria-describedby all follow the same slot.
    clearHover()
    setRovingIndex(index)
    setFocusIndex(index)
    const node = slotRefs.current[index]
    if (node !== null && node !== undefined) node.focus()
  }

  const handleSlotKeyDown = (event: ReactKeyboardEvent<SVGGElement>, index: number): void => {
    let next: number
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        next = Math.min(lastIndex, index + 1)
        break
      case 'ArrowLeft':
      case 'ArrowUp':
        next = Math.max(0, index - 1)
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = lastIndex
        break
      default:
        return
    }
    event.preventDefault()
    focusSlot(next)
  }

  const handleDoubleClick = (index: number, bucketMs: number, fromHoverHit: boolean): void => {
    if (suppressNextDblClickRef.current) {
      suppressNextDblClickRef.current = false
      // Only a dblclick following the clearing click within the normal
      // double-click window belongs to that same gesture.
      if (Date.now() - suppressDblClickAtRef.current <= 600) return
    }
    if (brushSelection !== null) {
      if (onBrushDoubleClick !== undefined && brushContainsIndex(brushSelection, index)) {
        onBrushDoubleClick(brushSelection)
      }
      return
    }
    if (previewBrush !== null) return
    // A day bar drill-down beats the temp-range back gesture, so double-clicking
    // the bar hit selects that day's 24 hours while slot blank space restores
    // the pre-drill view. Hourly temp ranges always back out via plotDoubleClick.
    if (fromHoverHit && granularity === 'day' && onDayDoubleClick !== undefined) {
      onDayDoubleClick(bucketMs)
      return
    }
    if (dayDrillDown !== undefined) {
      dayDrillDown(bucketMs)
      return
    }
    plotDoubleClick?.()
  }

  const handleSlotPointerDown = (
    event: ReactPointerEvent<SVGGElement> | undefined,
    index: number,
  ): void => {
    const incomingPointerId = event !== undefined && typeof event.pointerId === 'number'
      ? event.pointerId
      : null
    if (
      brushDragCleanupRef.current !== null
      && incomingPointerId !== null
      && activeDragPointerIdRef.current !== null
      && incomingPointerId !== activeDragPointerIdRef.current
    ) {
      return
    }
    if (event?.button === 0) {
      clearHover()
    }
    if (event === undefined) return
    if (event.button !== 0) return
    if (onBrushChange === undefined || typeof window === 'undefined' || series.length === 0) return
    brushDragCleanupRef.current?.()

    const toViewBoxX = pointerToViewBoxX(event)
    const startClientX = typeof event.clientX === 'number' ? event.clientX : 0
    const activePointerId = incomingPointerId
    const anchorIndex = index
    let moved = false

    const computeSelection = (clientX: number): ChartBrushSelection | null => {
      const viewBoxX = toViewBoxX(clientX)
      const targetIndex = brushSlotIndexAt(viewBoxX, PADDING.left, slotWidth, series.length)
      return buildBrushSelection(series, anchorIndex, targetIndex, granularity)
    }

    const handleMove = (moveEvent: PointerEvent): void => {
      if (!matchesPointerId(activePointerId, moveEvent)) return
      const clientX = typeof moveEvent.clientX === 'number' ? moveEvent.clientX : startClientX
      if (!moved) {
        if (Math.abs(clientX - startClientX) <= BRUSH_DRAG_THRESHOLD) return
        moved = true
        // Hide the hover tooltip and keyboard focus highlight while brushing.
        clearHover()
        setFocusIndex(null)
        if (typeof moveEvent.preventDefault === 'function') moveEvent.preventDefault()
      }
      const selection = computeSelection(clientX)
      if (selection === null) return
      setPreviewBrush(previous => previous !== null && sameBrushSelection(previous, selection)
        ? previous
        : selection)
    }

    const detach = (): void => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
      window.removeEventListener('pointercancel', handleCancel)
      if (brushDragCleanupRef.current === detach) {
        brushDragCleanupRef.current = null
        activeDragPointerIdRef.current = null
      }
    }

    const finish = (upEvent: PointerEvent | null, cancelled: boolean): void => {
      detach()
      setPreviewBrush(null)
      if (cancelled) return
      if (moved && upEvent !== null) {
        const selection = computeSelection(upEvent.clientX)
        if (selection !== null) onBrushChange(selection)
        return
      }
      // A plain click (below the drag threshold) outside an existing brush
      // clears it; a click inside the selection is reserved for a double-click
      // zoom, so it must leave the locked selection untouched.
      if (!moved && brushSelection !== null) {
        if (brushContainsIndex(brushSelection, anchorIndex)) return
        suppressNextDblClickRef.current = true
        suppressDblClickAtRef.current = Date.now()
        onBrushChange(null)
      }
    }

    const handleUp = (upEvent: PointerEvent): void => {
      if (!matchesPointerId(activePointerId, upEvent)) return
      finish(upEvent, false)
    }
    const handleCancel = (cancelEvent: PointerEvent): void => {
      if (!matchesPointerId(activePointerId, cancelEvent)) return
      finish(null, true)
    }

    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
    window.addEventListener('pointercancel', handleCancel)
    brushDragCleanupRef.current = detach
    activeDragPointerIdRef.current = activePointerId
  }

  const handleBrushHandlePointerDown = (
    event: ReactPointerEvent<SVGRectElement>,
    edge: 'start' | 'end',
  ): void => {
    // Handles sit on top of the plot slots; stop propagation so a press never
    // starts a brand-new brush selection on the underlying slot.
    event.stopPropagation()
    if (event.button !== 0) return
    if (onBrushChange === undefined || typeof window === 'undefined' || series.length === 0) return
    if (brushSelection === null) return
    const incomingPointerId = typeof event.pointerId === 'number' ? event.pointerId : null
    if (
      brushDragCleanupRef.current !== null
      && incomingPointerId !== null
      && activeDragPointerIdRef.current !== null
      && incomingPointerId !== activeDragPointerIdRef.current
    ) {
      return
    }
    if (typeof event.preventDefault === 'function') event.preventDefault()
    brushDragCleanupRef.current?.()
    const lockedSelection = brushSelection
    const anchorIndex = edge === 'start' ? lockedSelection.endIndex : lockedSelection.startIndex
    const toViewBoxX = pointerToViewBoxX(event)
    const startClientX = typeof event.clientX === 'number' ? event.clientX : 0
    const activePointerId = incomingPointerId
    let moved = false
    handleDraggedRef.current = false
    setPreviewBrush(null)
    setHoverIndex(null)
    setFocusIndex(null)
    setActiveBrushHandle(edge)

    const computeSelection = (clientX: number): ChartBrushSelection | null => {
      const targetIndex = brushEdgeTargetIndex(
        toViewBoxX(clientX),
        PADDING.left,
        slotWidth,
        series.length,
        edge,
      )
      return buildBrushSelection(series, anchorIndex, targetIndex, granularity)
    }

    const handleMove = (moveEvent: PointerEvent): void => {
      if (!matchesPointerId(activePointerId, moveEvent)) return
      moved = true
      handleDraggedRef.current = true
      setActiveBrushHandle(edge)
      if (typeof moveEvent.preventDefault === 'function') moveEvent.preventDefault()
      const clientX = typeof moveEvent.clientX === 'number' ? moveEvent.clientX : startClientX
      const selection = computeSelection(clientX)
      if (selection === null) return
      setPreviewBrush(previous => previous !== null && sameBrushSelection(previous, selection)
        ? previous
        : selection)
    }

    const detach = (): void => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
      window.removeEventListener('pointercancel', handleCancel)
      if (brushDragCleanupRef.current === detach) {
        brushDragCleanupRef.current = null
        activeDragPointerIdRef.current = null
      }
    }

    const finish = (upEvent: PointerEvent | null, cancelled: boolean): void => {
      detach()
      setPreviewBrush(null)
      setActiveBrushHandle(null)
      if (cancelled || upEvent === null) return
      const upClientX = typeof upEvent.clientX === 'number' ? upEvent.clientX : startClientX
      // A press/release without any horizontal movement is a plain click on the
      // handle: keep the locked selection untouched.
      if (!moved && upClientX === startClientX) return
      const selection = computeSelection(upClientX)
      if (selection === null) return
      if (sameBrushSelection(selection, lockedSelection)) return
      onBrushChange(selection)
    }

    const handleUp = (upEvent: PointerEvent): void => {
      if (!matchesPointerId(activePointerId, upEvent)) return
      finish(upEvent, false)
    }
    const handleCancel = (cancelEvent: PointerEvent): void => {
      if (!matchesPointerId(activePointerId, cancelEvent)) return
      finish(null, true)
    }

    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
    window.addEventListener('pointercancel', handleCancel)
    brushDragCleanupRef.current = detach
    activeDragPointerIdRef.current = activePointerId
  }

  const renderGroupRow = (group: ChartSourceGroup) => renderSourceRow({
    rowKey: group.key,
    colorSlot: group.colorSlot,
    label: group.kind === 'other' ? t('chart.other') : group.label,
    subtitle: group.kind === 'other' ? undefined : group.subtitle,
    tokens: formatTokens(group.totalTokens),
    cost: sourceCostLabel(group),
    metric,
  })

  return (
    <section className="dsh-ai-usage-panel dsh-ai-usage-barChartPanel">
      {hasData && sourcePlan.legend.length > 0
        ? (
            <div className="dsh-ai-usage-panelHead dsh-ai-usage-barChartHead">
              <div
                className="dsh-ai-usage-chartLegend"
                role="list"
                aria-label={t('chart.sources')}
              >
                {sourcePlan.legend.map((entry, index) => {
                  const bubbleId = `dsh-ai-usage-legend-hint-${index}`
                  const segments = legendBubbleSegments(
                    entry,
                    legendTotals.get(entry.key),
                    metric,
                    count => t('chart.legendItems', { count }),
                  )
                  const bubbleLabel = segments.map((segment, segmentIndex) => (
                    <span key={segment.key} className="dsh-ai-usage-chartLegendBubblePart">
                      {segmentIndex > 0
                        ? <span className="dsh-ai-usage-chartLegendBubbleSep" aria-hidden="true"> · </span>
                        : null}
                      <span
                        className={segment.primary
                          ? 'dsh-ai-usage-chartLegendBubblePrimary'
                          : 'dsh-ai-usage-chartLegendBubbleSecondary'}
                      >
                        {segment.text}
                      </span>
                    </span>
                  ))
                  return (
                    <span
                      key={entry.key}
                      role="listitem"
                      className={`dsh-ai-usage-chartLegendItem${
                        activeLegendKey === entry.key ? ' dsh-ai-usage-chartLegendItemActive' : ''}`}
                    >
                      {HintBubble({
                        id: bubbleId,
                        label: bubbleLabel,
                        placement: 'bottom',
                        className: index >= sourcePlan.legend.length - 1
                          ? 'dsh-ai-usage-chartLegendHint dsh-ai-usage-chartLegendHintEnd'
                          : 'dsh-ai-usage-chartLegendHint',
                        bubbleClassName: 'dsh-ai-usage-chartLegendBubble',
                        children: (
                          <span
                            className="dsh-ai-usage-chartLegendTrigger"
                            tabIndex={0}
                            aria-describedby={bubbleId}
                            onPointerEnter={() => {
                              clearBarSelection()
                              setLegendHoverKey(entry.key)
                            }}
                            onPointerDown={() => {
                              clearHover()
                              setLegendHoverKey(entry.key)
                            }}
                            onPointerLeave={() => {
                              setLegendHoverKey(current => current === entry.key ? null : current)
                            }}
                            onPointerCancel={() => {
                              setLegendHoverKey(current => current === entry.key ? null : current)
                            }}
                            onFocus={() => {
                              clearBarSelection()
                              setLegendFocusKey(entry.key)
                            }}
                            onBlur={() => {
                              setLegendFocusKey(current => current === entry.key ? null : current)
                            }}
                          >
                            <span
                              className={`dsh-ai-usage-chartLegendSwatch ${sourceColorClass(entry.colorSlot)}`}
                              aria-hidden="true"
                            />
                            <span className="dsh-ai-usage-chartLegendLabel">
                              <span
                                className="dsh-ai-usage-chartLegendModel"
                                title={entry.fullLabel}
                              >
                                {entry.label}
                              </span>
                              {entry.subtitle === undefined && entry.provider === undefined
                                ? null
                                : (
                                    <span
                                      className="dsh-ai-usage-chartLegendProvider"
                                      title={entry.fullSubLabel}
                                    >
                                      {entry.subtitle ?? entry.provider}
                                    </span>
                                  )}
                            </span>
                          </span>
                        ),
                      })}
                    </span>
                  )
                })}
              </div>
            </div>
          )
        : null}
      <div className="dsh-ai-usage-barChartContainer">
        <div ref={frameRef} className="dsh-ai-usage-barChartFrame">
          {!hasData
            ? <div className="dsh-ai-usage-barChartEmpty">{emptyMessage}</div>
            : (
                <>
                  <svg
                    className="dsh-ai-usage-barChartSvg"
                    role="group"
                    aria-label={t('chart.ariaLabel')}
                    width={width}
                    height={svgHeight}
                    viewBox={`0 0 ${width} ${svgHeight}`}
                    onPointerLeave={() => { clearHover() }}
                  >
                    <g aria-hidden="true">
                      {ticks.map(tick => {
                        const y = PADDING.top + (1 - (yMax > 0 ? tick / yMax : 0)) * plotHeight
                        return (
                          <g key={tick}>
                            <line
                              className="dsh-ai-usage-gridLine"
                              x1={PADDING.left}
                              x2={PADDING.left + plotWidth}
                              y1={y}
                              y2={y}
                            />
                            <text
                              className="dsh-ai-usage-axisText"
                              x={PADDING.left - 8}
                              y={y}
                              textAnchor="end"
                              dominantBaseline="middle"
                            >
                              {formatChartAxisValue(tick, metric, yStep)}
                            </text>
                          </g>
                        )
                      })}
                      {xTicks.map(index => {
                        const point = series[index]
                        if (point === undefined) return null
                        const x = PADDING.left + (index + 0.5) * slotWidth
                        const anchor = index === 0 ? 'start' : index === series.length - 1 ? 'end' : 'middle'
                        const axisLines = formatAxisTimeLines(point.bucketMs, granularity, spanMs)
                        if (axisLines.length === 2) {
                          return (
                            <text
                              key={point.bucketMs}
                              className="dsh-ai-usage-axisText"
                              x={x}
                              y={baseY + 14}
                              textAnchor={anchor}
                            >
                              <tspan x={x}>{axisLines[0]}</tspan>
                              <tspan x={x} dy={13}>{axisLines[1]}</tspan>
                            </text>
                          )
                        }
                        return (
                          <text
                            key={point.bucketMs}
                            className="dsh-ai-usage-axisText"
                            x={x}
                            y={CHART_HEIGHT - 8}
                            textAnchor={anchor}
                          >
                            {axisLines[0]}
                          </text>
                        )
                      })}
                      <line
                        className="dsh-ai-usage-barBaseline"
                        x1={PADDING.left}
                        x2={PADDING.left + plotWidth}
                        y1={baseY}
                        y2={baseY}
                      />
                      {brushSpan === null
                        ? null
                        : (
                            <rect
                              className="dsh-ai-usage-brushOverlay"
                              x={brushLeft}
                              y={PADDING.top}
                              width={Math.max(0, brushRight - brushLeft)}
                              height={plotHeight}
                            />
                          )}
                      {series.map((point, index) => {
                        const value = values[index] ?? 0
                        const height = barHeight(value)
                        if (height <= 0) return null
                        const active = activeIndex === index
                        const isOutsideBrush = brushSpan !== null
                          && (index < brushSpan.start || index > brushSpan.end)
                        const dimmed = isOutsideBrush
                        const bucket = sourcePlan.buckets[index]
                        const groups = bucket?.hasSources === true
                          ? bucket.groups.filter(group => group.value > 0)
                          : []
                        const groupTotal = groups.reduce((sum, group) => sum + group.value, 0)
                        if (groups.length === 0 || groupTotal <= 0) {
                          // Legacy point without sources (also the safe fallback
                          // when a source list is empty while the bucket has data).
                          return (
                            <rect
                              key={point.bucketMs}
                              className={`dsh-ai-usage-bar${active ? ' dsh-ai-usage-barActive' : ''}${dimmed ? ' dsh-ai-usage-barSlotDimmed' : ''}`}
                              x={barX(index)}
                              y={baseY - height}
                              width={barWidth}
                              height={height}
                            />
                          )
                        }
                        let cursor = 0
                        return groups.map(group => {
                          const start = cursor / groupTotal
                          cursor += group.value
                          const end = cursor / groupTotal
                          const bottomY = baseY - start * height
                          const topY = baseY - end * height
                          // Outside an active brush every segment keeps the same
                          // uniform slot dimming, so a legend hover only changes
                          // segments inside the selected range.
                          const legendClass = isOutsideBrush || activeLegendKey === null
                            ? ''
                            : group.key === activeLegendKey
                              ? ' dsh-ai-usage-barSegmentHighlight'
                              : ' dsh-ai-usage-barSegmentDim'
                          return (
                            <rect
                              key={`${point.bucketMs}-${group.key}`}
                              className={`dsh-ai-usage-bar dsh-ai-usage-barSegment ${sourceColorClass(group.colorSlot)}${active ? ' dsh-ai-usage-barActive' : ''}${legendClass}${dimmed ? ' dsh-ai-usage-barSlotDimmed' : ''}`}
                              x={barX(index)}
                              y={topY}
                              width={barWidth}
                              height={Math.max(0, bottomY - topY)}
                              data-source-kind={group.kind}
                            />
                          )
                        })
                      })}
                    </g>
                    {series.map((point, index) => {
                      const active = activeIndex === index
                      const height = barHeight(values[index] ?? 0)
                      const hoverHit = !isZeroUsage(point)
                      const hitWidth = Math.min(slotWidth, barWidth + 12)
                      const hitHeight = Math.min(
                        plotHeight,
                        Math.max(height + 8, 36),
                      )
                      return (
                        <g
                          key={`slot-${point.bucketMs}`}
                          ref={(node) => { slotRefs.current[index] = node }}
                          className="dsh-ai-usage-barSlot"
                          tabIndex={index === effectiveRovingIndex ? 0 : -1}
                          role="img"
                          aria-label={t('chart.slotAria', { time: formatPointLabel(point.bucketMs, granularity) })}
                          aria-describedby={active && showTooltip ? TOOLTIP_ID : undefined}
                          onKeyDown={(event) => { handleSlotKeyDown(event, index) }}
                          onPointerDown={(event) => { handleSlotPointerDown(event, index) }}
                          onDoubleClick={brushSelection !== null
                            || dayDrillDown !== undefined
                            || plotDoubleClick !== undefined
                            ? () => { handleDoubleClick(index, point.bucketMs, false) }
                            : undefined}
                          style={dayDrillDown === undefined ? undefined : { cursor: 'pointer' }}
                          onFocus={() => {
                            clearHover()
                            setFocusIndex(previous => previous === index ? previous : index)
                            setRovingIndex(index)
                          }}
                          onBlur={() => { setFocusIndex(previous => previous === index ? null : previous) }}
                        >
                          <rect
                            className="dsh-ai-usage-barSlotArea"
                            x={slotX(index)}
                            y={PADDING.top}
                            width={slotWidth}
                            height={plotHeight}
                            fill="transparent"
                          />
                          {hoverHit
                            ? (
                                <rect
                                  className="dsh-ai-usage-barHoverHit"
                                  x={barX(index) + (barWidth - hitWidth) / 2}
                                  y={baseY - hitHeight}
                                  width={hitWidth}
                                  height={hitHeight}
                                  fill="transparent"
                                  onPointerEnter={() => { activate(index) }}
                                  onPointerMove={() => { activate(index) }}
                                  onPointerLeave={() => { clearHover(index) }}
                                  onPointerCancel={() => { clearHover(index) }}
                                  onDoubleClick={hoverHitDoubleClick
                                    ? (event) => {
                                        event?.stopPropagation?.()
                                        handleDoubleClick(index, point.bucketMs, true)
                                      }
                                    : undefined}
                                />
                              )
                            : null}
                        </g>
                      )
                    })}
                    {brushSpan === null
                      ? null
                      : (
                          <>
                            <line
                              className={`dsh-ai-usage-brushLine${activeBrushHandle === 'start' ? ' dsh-ai-usage-brushLineActive' : ''}`}
                              x1={brushLeft}
                              x2={brushLeft}
                              y1={PADDING.top}
                              y2={baseY}
                            />
                            <line
                              className={`dsh-ai-usage-brushLine${activeBrushHandle === 'end' ? ' dsh-ai-usage-brushLineActive' : ''}`}
                              x1={brushRight}
                              x2={brushRight}
                              y1={PADDING.top}
                              y2={baseY}
                            />
                            {brushSelection === null
                              ? null
                              : (
                                  <g className="dsh-ai-usage-brushHandles">
                                    {([
                                      { edge: 'start', x: brushLeft },
                                      { edge: 'end', x: brushRight },
                                    ] as const).map(({ edge, x }) => (
                                      <rect
                                        key={edge}
                                        className={`dsh-ai-usage-brushHandle${activeBrushHandle === edge ? ' dsh-ai-usage-brushHandleActive' : ''}`}
                                        x={x - BRUSH_HANDLE_HIT_WIDTH / 2}
                                        y={PADDING.top}
                                        width={BRUSH_HANDLE_HIT_WIDTH}
                                        height={plotHeight}
                                        fill="transparent"
                                        onPointerDown={(event) => { handleBrushHandlePointerDown(event, edge) }}
                                        onDoubleClick={(event) => {
                                          event?.stopPropagation?.()
                                          if (handleDraggedRef.current) {
                                            handleDraggedRef.current = false
                                            return
                                          }
                                          if (brushSelection !== null && onBrushDoubleClick !== undefined) {
                                            onBrushDoubleClick(brushSelection)
                                          }
                                        }}
                                        onPointerEnter={() => { setActiveBrushHandle(edge) }}
                                        onPointerLeave={() => {
                                          setActiveBrushHandle(current => current === edge ? null : current)
                                        }}
                                        onPointerCancel={() => {
                                          setActiveBrushHandle(current => current === edge ? null : current)
                                        }}
                                      />
                                    ))}
                                  </g>
                                )}
                          </>
                        )}
                  </svg>
                  {brushLabels === null || brushLabelContainerStyle === undefined
                    ? null
                    : (
                        <div
                          className="dsh-ai-usage-brushLabels"
                          style={brushLabelContainerStyle}
                          aria-hidden="true"
                        >
                          {brushLabels.map(label => {
                            const selectionLeftPx = brushLeft * scale
                            const selectionRightPx = brushRight * scale
                            let style: { left: string } | undefined
                            if (label.key === 'single') {
                              const half = (label.text.length * BRUSH_LABEL_CHAR_WIDTH) / 2
                              const maxCenter = Math.max(half + 2, actualWidth - half - 2)
                              const targetCenterPx = (selectionLeftPx + selectionRightPx) / 2
                              const clampedCenter = Math.min(
                                maxCenter,
                                Math.max(half + 2, targetCenterPx),
                              )
                              style = { left: `${clampedCenter - selectionLeftPx}px` }
                            }
                            return (
                              <span
                                key={label.key}
                                className={label.className}
                                style={style}
                              >
                                {label.text}
                              </span>
                            )
                          })}
                        </div>
                      )}
                  {showTooltip
                    ? (
                        <div
                          id={TOOLTIP_ID}
                          className="dsh-ai-usage-tooltip"
                          style={{
                            left: `${sideTooltip.left}px`,
                            top: `${tooltipTop}px`,
                            width: `${sideTooltip.width}px`,
                            maxWidth: `${sideTooltip.width}px`,
                            maxHeight: `${Math.max(0, frameHeight - TOOLTIP_BOTTOM_RESERVE - tooltipTop)}px`,
                            minWidth: 0,
                            boxSizing: 'border-box',
                          }}
                          role="tooltip"
                        >
                          <div className="dsh-ai-usage-tooltipHeader">
                            <div className="dsh-ai-usage-tooltipHeaderMeta">
                              <span className="dsh-ai-usage-tooltipHeaderMain">
                                {formatPointLabel(activePoint.bucketMs, granularity)}
                              </span>
                              <span className="dsh-ai-usage-tooltipHeaderSub">
                                {t('table.short.total')}
                              </span>
                            </div>
                            <div className="dsh-ai-usage-tooltipHeaderValues">
                              <span className="dsh-ai-usage-tooltipHeaderMain">{tooltipPrimary}</span>
                              <span className="dsh-ai-usage-tooltipHeaderSub">{tooltipSecondary}</span>
                            </div>
                          </div>
                          {activeBucket?.hasSources === true
                            ? (
                                activeBucket.groups.length > 0
                                  && tooltipSourceBudget.visibleCount > 0
                                  ? (
                                      <div className="dsh-ai-usage-sourceList">
                                        {activeBucket.groups
                                          .slice(0, tooltipSourceBudget.visibleCount)
                                          .map(renderGroupRow)}
                                      </div>
                                    )
                                  : null
                              )
                            : (
                                <>
                                  <div className="dsh-ai-usage-tooltipRow">
                                    <span>{t('summary.input')}</span>
                                    <span className="dsh-ai-usage-tooltipValue">{formatTokens(activePoint.inputTokens)}</span>
                                  </div>
                                  <div className="dsh-ai-usage-tooltipRow">
                                    <span>{t('summary.output')}</span>
                                    <span className="dsh-ai-usage-tooltipValue">{formatTokens(activePoint.outputTokens)}</span>
                                  </div>
                                  <div className="dsh-ai-usage-tooltipRow">
                                    <span>{t('summary.cacheRead')}</span>
                                    <span className="dsh-ai-usage-tooltipValue">{formatTokens(activePoint.cacheReadTokens)}</span>
                                  </div>
                                  <div className="dsh-ai-usage-tooltipRow">
                                    <span>{t('summary.cacheWrite')}</span>
                                    <span className="dsh-ai-usage-tooltipValue">{formatTokens(activePoint.cacheWriteTokens)}</span>
                                  </div>
                                </>
                              )}
                        </div>
                      )
                    : null}
                </>
              )}
          </div>
      </div>
    </section>
  )
}
