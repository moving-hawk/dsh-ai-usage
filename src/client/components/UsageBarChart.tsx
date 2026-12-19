/**
 * Native React + SVG bar chart. Each time bucket is one equal-width slot with
 * a single bar growing upward from the zero baseline. The whole slot is a
 * pointer/touch target and a keyboard-focusable element that shows the detail
 * tooltip. The page owns the metric perspective so it survives remounts.
 */
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { UsageGranularity, UsageSeriesPoint } from '../../shared/types.ts'
import { buildChartTicks, chartHasData, formatChartAxisValue, type ChartMetric } from '../chart-scale.ts'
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
  const [hoverIndex, setHoverIndex] = useState<number | null>(null)
  const [focusIndex, setFocusIndex] = useState<number | null>(null)
  const [rovingIndex, setRovingIndex] = useState(0)
  const frameRef = useRef<HTMLDivElement>(null)
  const slotRefs = useRef<Array<SVGRectElement | null>>([])

  useEffect(() => {
    const node = frameRef.current
    if (node === null) return
    const update = (): void => {
      const measured = Math.round(node.clientWidth)
      const next = Math.max(MIN_CHART_WIDTH, measured > 0 ? measured : DEFAULT_CHART_WIDTH)
      setWidth(previous => previous === next ? previous : next)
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
    setRovingIndex(0)
  }, [series, metric])

  const values = series.map(point => metric === 'tokens' ? point.totalTokens : point.costUsd)
  const hasData = chartHasData(metric, series.length, costCoverage)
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
  const activeIndex = hoverIndex ?? focusIndex
  const activePoint = activeIndex !== null ? series[activeIndex] : undefined
  const activeSlotCenter = activeIndex !== null
    ? PADDING.left + (activeIndex + 0.5) * slotWidth
    : 0
  const tooltipX = Math.min(Math.max(activeSlotCenter, 100), Math.max(100, width - 100))
  // Zero estimated cost is labeled neutrally (not assumed to mean free).
  const zeroCost = metric === 'cost'
    && costCoverage === 'full'
    && hasData
    && values.every(value => value <= 0)
  const lastIndex = Math.max(0, series.length - 1)
  const effectiveRovingIndex = Math.min(rovingIndex, lastIndex)
  const emptyMessage = metric === 'tokens'
    ? t('chart.empty')
    : costCoverage === 'none'
      ? t('chart.noPricing')
      : costCoverage === 'empty'
        ? t('chart.empty')
        : t('chart.emptyCost')

  const activate = (index: number): void => {
    setHoverIndex(previous => previous === index ? previous : index)
  }

  const focusSlot = (index: number): void => {
    // Keyboard navigation must not keep a stale pointer hover active: focus
    // highlight, tooltip, and aria-describedby all follow the same slot.
    setHoverIndex(null)
    setRovingIndex(index)
    setFocusIndex(index)
    const node = slotRefs.current[index]
    if (node !== null && node !== undefined) node.focus()
  }

  const handleSlotKeyDown = (event: ReactKeyboardEvent<SVGRectElement>, index: number): void => {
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
      </div>
      <div className="dsh-ai-usage-barChartContainer">
        {metric === 'cost' && costCoverage === 'partial'
          ? <p className="dsh-ai-usage-barChartNote">{t('summary.knownOnly')}</p>
          : null}
        {zeroCost
          ? <p className="dsh-ai-usage-barChartNote">{t('chart.allFree')}</p>
          : null}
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
                        const height = barHeight(values[index] ?? 0)
                        if (height <= 0) return null
                        const active = activeIndex === index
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
                          style={{ left: `${tooltipX}px` }}
                          role="tooltip"
                        >
                          <div className="dsh-ai-usage-tooltipTitle">
                            {formatPointLabel(activePoint.bucketMs, granularity)}
                          </div>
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
                              {formatCoverageCost(activePoint.costUsd, costCoverage)}
                            </span>
                          </div>
                          {costCoverage === 'partial'
                            ? <div className="dsh-ai-usage-tooltipNote">{t('summary.knownOnly')}</div>
                            : null}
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
