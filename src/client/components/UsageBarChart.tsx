/**
 * Native React + SVG bar chart. Each time bucket is one equal-width slot with
 * bars growing upward from the zero baseline. When a point carries `sources`
 * the bar is stacked by the raw provider/model combination (top four sources
 * range-wide plus a folded "other" group); without `sources` the legacy single
 * bar is kept. The whole slot is a pointer/touch target and a keyboard-focusable
 * element that shows the detail tooltip; tapping a slot toggles a compact,
 * scrollable source detail panel below the chart.
 */
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { UsageGranularity, UsageSeriesPoint } from '../../shared/types.ts'
import { buildChartTicks, chartHasData, formatChartAxisValue, type ChartMetric } from '../chart-scale.ts'
import {
  buildChartSourcePlan,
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

const METRICS: readonly ChartMetric[] = ['tokens', 'cost']
const CHART_HEIGHT = 260
const DEFAULT_CHART_WIDTH = 720
const MIN_CHART_WIDTH = 280
const PADDING = { top: 16, right: 16, bottom: 28, left: 64 } as const
const BAR_WIDTH_RATIO = 0.72
const BAR_MAX_WIDTH = 36
const BAR_MIN_HEIGHT = 1
const TOOLTIP_ID = 'dsh-ai-usage-bar-tooltip'

export interface UsageBarChartProps {
  series: readonly UsageSeriesPoint[]
  granularity: UsageGranularity
  /** Controlled chart perspective owned by the page so it survives remounts. */
  metric: ChartMetric
  /** Switch between token and estimated-cost perspectives. */
  onMetricChange: (metric: ChartMetric) => void
  /** Cost-quote coverage of the visible breakdown. */
  costCoverage: CostCoverage
  t: Translate
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

function formatAxisTime(ms: number, granularity: UsageGranularity, spanMs: number): string {
  const date = new Date(ms)
  if (granularity === 'day') return `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
  const time = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`
  return spanMs > 24 * 3_600_000 ? `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${time}` : time
}

function formatPointLabel(ms: number, granularity: UsageGranularity): string {
  return granularity === 'day' ? formatDateTimeLocal(ms).slice(0, 10) : formatDateTimeLocal(ms)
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
  model: string
  provider?: string
  tokens: string
  cost: string
}

function renderSourceRow({ rowKey, colorSlot, model, provider, tokens, cost }: SourceRowProps) {
  return (
    <div key={rowKey} className="dsh-ai-usage-sourceRow">
      <span className={`dsh-ai-usage-sourceSwatch ${sourceColorClass(colorSlot)}`} aria-hidden="true" />
      <span className="dsh-ai-usage-sourceModel">{model}</span>
      {provider === undefined
        ? null
        : <span className="dsh-ai-usage-sourceProvider">{provider}</span>}
      <span className="dsh-ai-usage-sourceTokens">{tokens}</span>
      <span className="dsh-ai-usage-sourceCost">{cost}</span>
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
  onMetricChange,
  costCoverage,
  t,
}: UsageBarChartProps) {
  const [width, setWidth] = useState(DEFAULT_CHART_WIDTH)
  const [actualWidth, setActualWidth] = useState(DEFAULT_CHART_WIDTH)
  const [hoverIndex, setHoverIndex] = useState<number | null>(null)
  const [focusIndex, setFocusIndex] = useState<number | null>(null)
  const [pinnedIndex, setPinnedIndex] = useState<number | null>(null)
  const [rovingIndex, setRovingIndex] = useState(0)
  const frameRef = useRef<HTMLDivElement>(null)
  const slotRefs = useRef<Array<SVGRectElement | null>>([])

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

  useEffect(() => {
    setHoverIndex(null)
    setFocusIndex(null)
    setPinnedIndex(null)
    setRovingIndex(0)
  }, [series, metric])

  const values = series.map(point => metric === 'tokens' ? point.totalTokens : point.costUsd)
  const hasData = chartHasData(metric, series.length, costCoverage)
  const sourcePlan = buildChartSourcePlan(series, metric, t('chart.other'))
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
  const xTicks = buildXTicks(series.length, plotWidth)
  const validPinnedIndex = pinnedIndex !== null && series[pinnedIndex] !== undefined ? pinnedIndex : null
  const activeIndex = validPinnedIndex ?? hoverIndex ?? focusIndex
  const activePoint = activeIndex !== null ? series[activeIndex] : undefined
  const activeBucket = activeIndex !== null ? sourcePlan.buckets[activeIndex] : undefined
  const activeCoverage = activeBucket?.coverage ?? costCoverage
  const pinnedPoint = validPinnedIndex !== null ? series[validPinnedIndex] : undefined
  const pinnedBucket = validPinnedIndex !== null ? sourcePlan.buckets[validPinnedIndex] : undefined
  const frameHeight = actualWidth > 0 && width > 0
    ? CHART_HEIGHT * (actualWidth / width)
    : CHART_HEIGHT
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
        label: group.kind === 'other' ? t('chart.other') : (group.model ?? ''),
        provider: group.kind === 'other' ? undefined : group.provider,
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
    tooltipSourceBudget,
    tooltipSourceRows,
  )
  const tooltipTop = tooltipTopForBar({
    barTop: activeBarTop,
    cardHeight: tooltipHeight,
    frameHeight,
  })
  const lastIndex = Math.max(0, series.length - 1)
  const effectiveRovingIndex = Math.min(rovingIndex, lastIndex)
  const emptyMessage = metric === 'tokens'
    ? t('chart.empty')
    : costCoverage === 'none'
      ? t('chart.noPricing')
      : t('chart.empty')

  const activate = (index: number): void => {
    setHoverIndex(previous => previous === index ? previous : index)
  }

  const bucketHasSources = (index: number): boolean => sourcePlan.buckets[index]?.hasSources === true

  const togglePin = (index: number): void => {
    if (!bucketHasSources(index)) {
      // Empty buckets and legacy points without sources cannot be pinned;
      // closing an existing pin keeps the panel from getting stuck open.
      if (pinnedIndex !== null) setPinnedIndex(null)
      return
    }
    if (pinnedIndex === index) {
      setPinnedIndex(null)
      setHoverIndex(previous => previous === index ? null : previous)
      return
    }
    setPinnedIndex(index)
    setRovingIndex(index)
  }

  const focusSlot = (index: number): void => {
    // Keyboard navigation must not keep a stale pointer hover active: focus
    // highlight, tooltip, and aria-describedby all follow the same slot.
    setHoverIndex(null)
    setRovingIndex(index)
    setFocusIndex(index)
    // A pinned detail panel follows keyboard navigation rather than staying on
    // a bucket the user has moved away from, but never pins a bucket that has
    // no sources (moving onto one closes the panel).
    if (pinnedIndex !== null) setPinnedIndex(bucketHasSources(index) ? index : null)
    const node = slotRefs.current[index]
    if (node !== null && node !== undefined) node.focus()
  }

  const handleSlotKeyDown = (event: ReactKeyboardEvent<SVGRectElement>, index: number): void => {
    let next: number
    switch (event.key) {
      case 'Enter':
      case ' ':
        event.preventDefault()
        togglePin(index)
        return
      case 'Escape':
        if (pinnedIndex !== null) {
          event.preventDefault()
          setPinnedIndex(null)
        }
        return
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

  const renderGroupRow = (group: ChartSourceGroup) => renderSourceRow({
    rowKey: group.key,
    colorSlot: group.colorSlot,
    model: group.kind === 'other' ? t('chart.other') : (group.model ?? ''),
    provider: group.kind === 'other' ? undefined : group.provider,
    tokens: formatTokens(group.totalTokens),
    cost: sourceCostLabel(group),
  })

  return (
    <section className="dsh-ai-usage-panel dsh-ai-usage-barChartPanel">
      <div className="dsh-ai-usage-panelHead dsh-ai-usage-barChartHead">
        <div className="dsh-ai-usage-filterTabs" role="group" aria-label={t('chart.ariaLabel')}>
          {METRICS.map(candidate => (
            <button
              key={candidate}
              type="button"
              className={`dsh-ai-usage-chip${metric === candidate ? ' dsh-ai-usage-chipActive' : ''}`}
              aria-pressed={metric === candidate}
              onClick={() => { onMetricChange(candidate) }}
            >
              {t(candidate === 'tokens' ? 'chart.tokens' : 'chart.cost')}
            </button>
          ))}
        </div>
        {hasData && sourcePlan.legend.length > 0
          ? (
              <div
                className="dsh-ai-usage-chartLegend"
                role="list"
                aria-label={t('chart.sources')}
              >
                {sourcePlan.legend.map(entry => (
                  <span key={entry.key} role="listitem" className="dsh-ai-usage-chartLegendItem">
                    <span
                      className={`dsh-ai-usage-chartLegendSwatch ${sourceColorClass(entry.colorSlot)}`}
                      aria-hidden="true"
                    />
                    <span className="dsh-ai-usage-chartLegendLabel">
                      <span className="dsh-ai-usage-chartLegendModel">{entry.label}</span>
                      {entry.provider === undefined
                        ? null
                        : <span className="dsh-ai-usage-chartLegendProvider">{entry.provider}</span>}
                    </span>
                  </span>
                ))}
              </div>
            )
          : null}
      </div>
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
                    height={CHART_HEIGHT}
                    viewBox={`0 0 ${width} ${CHART_HEIGHT}`}
                    onPointerLeave={() => { setHoverIndex(null) }}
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
                        return (
                          <text
                            key={point.bucketMs}
                            className="dsh-ai-usage-axisText"
                            x={x}
                            y={CHART_HEIGHT - 8}
                            textAnchor={anchor}
                          >
                            {formatAxisTime(point.bucketMs, granularity, spanMs)}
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
                      {series.map((point, index) => {
                        const value = values[index] ?? 0
                        const height = barHeight(value)
                        if (height <= 0) return null
                        const active = activeIndex === index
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
                              className={`dsh-ai-usage-bar${active ? ' dsh-ai-usage-barActive' : ''}`}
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
                          return (
                            <rect
                              key={`${point.bucketMs}-${group.key}`}
                              className={`dsh-ai-usage-bar dsh-ai-usage-barSegment ${sourceColorClass(group.colorSlot)}${active ? ' dsh-ai-usage-barActive' : ''}`}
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
                      return (
                        <rect
                          key={`slot-${point.bucketMs}`}
                          ref={(node) => { slotRefs.current[index] = node }}
                          className="dsh-ai-usage-barSlot"
                          x={slotX(index)}
                          y={PADDING.top}
                          width={slotWidth}
                          height={plotHeight}
                          fill="transparent"
                          tabIndex={index === effectiveRovingIndex ? 0 : -1}
                          role="img"
                          aria-label={t('chart.slotAria', { time: formatPointLabel(point.bucketMs, granularity) })}
                          aria-describedby={active ? TOOLTIP_ID : undefined}
                          onKeyDown={(event) => { handleSlotKeyDown(event, index) }}
                          onPointerEnter={() => { activate(index) }}
                          onPointerMove={() => { activate(index) }}
                          onPointerDown={() => { activate(index) }}
                          onClick={() => { togglePin(index) }}
                          onPointerLeave={() => { setHoverIndex(previous => previous === index ? null : previous) }}
                          onPointerCancel={() => { setHoverIndex(previous => previous === index ? null : previous) }}
                          onFocus={() => {
                            setHoverIndex(null)
                            setFocusIndex(previous => previous === index ? previous : index)
                            setRovingIndex(index)
                          }}
                          onBlur={() => { setFocusIndex(previous => previous === index ? null : previous) }}
                        />
                      )
                    })}
                  </svg>
                  {activePoint !== undefined && activeIndex !== null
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
                          <div className="dsh-ai-usage-tooltipTitle">
                            {formatPointLabel(activePoint.bucketMs, granularity)}
                          </div>
                          {activeBucket?.hasSources === true
                            ? (
                                <>
                                  <div className="dsh-ai-usage-tooltipRow">
                                    <span>{t('chart.totalTokens')}</span>
                                    <span className="dsh-ai-usage-tooltipValue">{formatTokens(activePoint.totalTokens)}</span>
                                  </div>
                                  <div className="dsh-ai-usage-tooltipRow">
                                    <span>{t('chart.tooltipCost')}</span>
                                    <span className="dsh-ai-usage-tooltipValue">
                                      {formatCoverageCost(activePoint.costUsd, activeCoverage)}
                                    </span>
                                  </div>
                                  {activeBucket.groups.length > 0
                                    ? (
                                        <>
                                          {tooltipSourceBudget.visibleCount > 0
                                            ? (
                                                <div className="dsh-ai-usage-sourceList">
                                                  {activeBucket.groups
                                                    .slice(0, tooltipSourceBudget.visibleCount)
                                                    .map(renderGroupRow)}
                                                </div>
                                              )
                                            : null}
                                          {tooltipSourceBudget.hiddenCount > 0
                                            ? (
                                                <div className="dsh-ai-usage-tooltipMore">
                                                  {t('chart.moreSources')}
                                                </div>
                                              )
                                            : null}
                                        </>
                                      )
                                    : null}
                                </>
                              )
                            : (
                                <>
                                  <div className="dsh-ai-usage-tooltipRow">
                                    <span>{t('chart.totalTokens')}</span>
                                    <span className="dsh-ai-usage-tooltipValue">{formatTokens(activePoint.totalTokens)}</span>
                                  </div>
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
                                  <div className="dsh-ai-usage-tooltipRow">
                                    <span>{t('chart.tooltipCost')}</span>
                                    <span className="dsh-ai-usage-tooltipValue">
                                      {formatCoverageCost(activePoint.costUsd, activeCoverage)}
                                    </span>
                                  </div>
                                </>
                              )}
                        </div>
                      )
                    : null}
                </>
              )}
        </div>
        {validPinnedIndex !== null
          && pinnedPoint !== undefined
          && pinnedBucket?.hasSources === true
          ? (
              <div
                className="dsh-ai-usage-sourceDetails"
                role="region"
                aria-label={t('chart.sourceDetails')}
              >
                <div className="dsh-ai-usage-sourceDetailsHead">
                  <p className="dsh-ai-usage-sourceDetailsTitle">
                    {`${t('chart.sourceDetails')} · ${formatPointLabel(pinnedPoint.bucketMs, granularity)}`}
                  </p>
                  <button
                    type="button"
                    className="dsh-ai-usage-sourceClose"
                    aria-label={t('chart.close')}
                    onClick={() => { setPinnedIndex(null) }}
                  >
                    ×
                  </button>
                </div>
                <div className="dsh-ai-usage-sourceDetailsList">
                  {pinnedBucket.rows.map(row => renderSourceRow({
                    rowKey: row.key,
                    colorSlot: row.colorSlot,
                    model: row.model,
                    provider: row.provider,
                    tokens: formatTokens(row.totalTokens),
                    cost: sourceCostLabel(row),
                  }))}
                </div>
              </div>
            )
          : null}
      </div>
    </section>
  )
}
