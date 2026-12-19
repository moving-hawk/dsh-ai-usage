/**
 * Native React + SVG trend chart. It measures its frame to stay fluid, plots
 * either token consumption or estimated cost, and exposes a hover tooltip with
 * the full breakdown for the selected point.
 */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { UsageGranularity, UsageSeriesPoint } from '../../shared/types.ts'
import { buildChartTicks, formatChartAxisValue, type ChartMetric } from '../chart-scale.ts'
import { formatDateTimeLocal, formatTokens, formatUsd } from '../format.ts'
import type { Translate } from '../locales.ts'

const METRICS: readonly ChartMetric[] = ['tokens', 'cost']
const CHART_HEIGHT = 260
const DEFAULT_CHART_WIDTH = 720
const MIN_CHART_WIDTH = 280
const PADDING = { top: 16, right: 16, bottom: 28, left: 64 } as const

export interface UsageLineChartProps {
  series: readonly UsageSeriesPoint[]
  granularity: UsageGranularity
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
 * @param props - series points, granularity, translator.
 * @returns chart panel element.
 */
export function UsageLineChart({ series, granularity, t }: UsageLineChartProps) {
  const [metric, setMetric] = useState<ChartMetric>('tokens')
  const [width, setWidth] = useState(DEFAULT_CHART_WIDTH)
  const [hoverIndex, setHoverIndex] = useState<number | null>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)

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
  }, [series, metric])

  const values = series.map(point => metric === 'tokens' ? point.totalTokens : point.costUsd)
  const hasData = series.length > 0 && values.some(value => value > 0)
  const plotWidth = Math.max(1, width - PADDING.left - PADDING.right)
  const plotHeight = CHART_HEIGHT - PADDING.top - PADDING.bottom
  const baseY = PADDING.top + plotHeight
  const maxValue = values.reduce((max, value) => Math.max(max, value), 0)
  const { max: yMax, step: yStep, ticks } = buildChartTicks(maxValue, metric)
  const pointX = (index: number): number => series.length <= 1
    ? PADDING.left + plotWidth / 2
    : PADDING.left + (index / (series.length - 1)) * plotWidth
  const pointY = (value: number): number => PADDING.top + (1 - value / yMax) * plotHeight
  const coords = values.map((value, index) => ({ x: pointX(index), y: pointY(value) }))
  const linePath = coords
    .map((coord, index) => `${index === 0 ? 'M' : 'L'} ${coord.x.toFixed(2)} ${coord.y.toFixed(2)}`)
    .join(' ')
  const firstCoord = coords[0]
  const lastCoord = coords[coords.length - 1]
  const areaPath = coords.length > 1 && firstCoord !== undefined && lastCoord !== undefined
    ? `${linePath} L ${lastCoord.x.toFixed(2)} ${baseY.toFixed(2)} L ${firstCoord.x.toFixed(2)} ${baseY.toFixed(2)} Z`
    : ''
  const firstPoint = series[0]
  const lastPoint = series[series.length - 1]
  const spanMs = series.length > 1 && firstPoint !== undefined && lastPoint !== undefined
    ? lastPoint.bucketMs - firstPoint.bucketMs
    : 0
  const xTicks = buildXTicks(series.length, plotWidth)
  const hoverPoint = hoverIndex !== null ? series[hoverIndex] : undefined
  const hoverCoord = hoverIndex !== null ? coords[hoverIndex] : undefined
  const hoverX = hoverCoord === undefined
    ? 0
    : Math.min(Math.max(hoverCoord.x, 100), Math.max(100, width - 100))

  const handlePointerMove = (event: ReactPointerEvent<SVGSVGElement>): void => {
    if (!hasData || series.length === 0) return
    const svg = svgRef.current
    if (svg === null) return
    const rect = svg.getBoundingClientRect()
    if (rect.width <= 0) return
    const localX = (event.clientX - rect.left) * (width / rect.width)
    const ratio = Math.min(1, Math.max(0, (localX - PADDING.left) / plotWidth))
    const index = series.length === 1 ? 0 : Math.round(ratio * (series.length - 1))
    setHoverIndex(previous => previous === index ? previous : index)
  }

  return (
    <section className="dsh-ai-usage-panel dsh-ai-usage-chartPanel">
      <div className="dsh-ai-usage-panelHead">
        <h2 className="dsh-ai-usage-panelTitle">{t('chart.title')}</h2>
        <div className="dsh-ai-usage-filterTabs" role="group" aria-label={t('chart.title')}>
          {METRICS.map(candidate => (
            <button
              key={candidate}
              type="button"
              className={`dsh-ai-usage-chip${metric === candidate ? ' dsh-ai-usage-chipActive' : ''}`}
              aria-pressed={metric === candidate}
              onClick={() => { setMetric(candidate) }}
            >
              {t(candidate === 'tokens' ? 'chart.tokens' : 'chart.cost')}
            </button>
          ))}
        </div>
      </div>
      <div className="dsh-ai-usage-chartContainer">
        <div ref={frameRef} className="dsh-ai-usage-chartFrame">
          {!hasData
            ? (
                <div className="dsh-ai-usage-chartEmpty">
                  {metric === 'tokens' ? t('chart.empty') : t('chart.emptyCost')}
                </div>
              )
            : (
                <>
                  <svg
                    ref={svgRef}
                    className="dsh-ai-usage-chartSvg"
                    role="img"
                    aria-label={t('chart.ariaLabel')}
                    width={width}
                    height={CHART_HEIGHT}
                    viewBox={`0 0 ${width} ${CHART_HEIGHT}`}
                    onPointerMove={handlePointerMove}
                    onPointerLeave={() => { setHoverIndex(null) }}
                  >
                    <g aria-hidden="true">
                      {ticks.map(tick => {
                        const y = pointY(tick)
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
                        const x = pointX(index)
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
                      {areaPath !== '' ? <path className="dsh-ai-usage-area" d={areaPath} /> : null}
                      {linePath !== '' ? <path className="dsh-ai-usage-line" d={linePath} /> : null}
                      {series.length === 1 && firstCoord !== undefined
                        ? <circle className="dsh-ai-usage-hoverDot" cx={firstCoord.x} cy={firstCoord.y} r={3} />
                        : null}
                      {hoverCoord !== undefined
                        ? (
                            <g>
                              <line
                                className="dsh-ai-usage-hoverLine"
                                x1={hoverCoord.x}
                                x2={hoverCoord.x}
                                y1={PADDING.top}
                                y2={baseY}
                              />
                              <circle className="dsh-ai-usage-hoverDot" cx={hoverCoord.x} cy={hoverCoord.y} r={4} />
                            </g>
                          )
                        : null}
                    </g>
                  </svg>
                  {hoverPoint !== undefined && hoverCoord !== undefined
                    ? (
                        <div
                          className="dsh-ai-usage-tooltip"
                          style={{ left: `${hoverX}px` }}
                        >
                          <div className="dsh-ai-usage-tooltipTitle">
                            {formatPointLabel(hoverPoint.bucketMs, granularity)}
                          </div>
                          <div className="dsh-ai-usage-tooltipRow">
                            <span>{t('chart.totalTokens')}</span>
                            <span className="dsh-ai-usage-tooltipValue">{formatTokens(hoverPoint.totalTokens)}</span>
                          </div>
                          <div className="dsh-ai-usage-tooltipRow">
                            <span>{t('summary.input')}</span>
                            <span className="dsh-ai-usage-tooltipValue">{formatTokens(hoverPoint.inputTokens)}</span>
                          </div>
                          <div className="dsh-ai-usage-tooltipRow">
                            <span>{t('summary.output')}</span>
                            <span className="dsh-ai-usage-tooltipValue">{formatTokens(hoverPoint.outputTokens)}</span>
                          </div>
                          <div className="dsh-ai-usage-tooltipRow">
                            <span>{t('summary.cacheRead')}</span>
                            <span className="dsh-ai-usage-tooltipValue">{formatTokens(hoverPoint.cacheReadTokens)}</span>
                          </div>
                          <div className="dsh-ai-usage-tooltipRow">
                            <span>{t('summary.cacheWrite')}</span>
                            <span className="dsh-ai-usage-tooltipValue">{formatTokens(hoverPoint.cacheWriteTokens)}</span>
                          </div>
                          <div className="dsh-ai-usage-tooltipRow">
                            <span>{t('chart.tooltipCost')}</span>
                            <span className="dsh-ai-usage-tooltipValue">{formatUsd(hoverPoint.costUsd)}</span>
                          </div>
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
