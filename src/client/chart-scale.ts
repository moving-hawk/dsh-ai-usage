/**
 * Pure scale and y-axis formatting helpers for the native SVG trend chart.
 * Cost axes need adaptive decimal places so small estimates keep distinct
 * labels, and token axes stay on whole-number ticks.
 */
import type { CostCoverage } from './cost-coverage.ts'
import { formatTokens } from './format.ts'

export type ChartMetric = 'tokens' | 'cost'

export interface ChartTicks {
  max: number
  step: number
  ticks: number[]
}

function niceStep(span: number): number {
  if (!Number.isFinite(span) || span <= 0) return 1
  const raw = span / 4
  const power = 10 ** Math.floor(Math.log10(raw))
  const fraction = raw / power
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10
  return nice * power
}

/**
 * Build evenly spaced axis ticks and the rounded axis maximum.
 * @param maxValue - largest plotted value.
 * @param metric - token counts or USD cost.
 * @returns axis maximum, tick step, and ascending tick values.
 */
export function buildChartTicks(maxValue: number, metric: ChartMetric): ChartTicks {
  if (!Number.isFinite(maxValue) || maxValue <= 0) {
    return metric === 'tokens'
      ? { max: 1, step: 1, ticks: [0, 1] }
      : { max: 1, step: 0.5, ticks: [0, 0.5, 1] }
  }
  let step = niceStep(maxValue)
  if (metric === 'tokens') step = Math.max(1, Math.ceil(step))
  const count = Math.max(1, Math.ceil(maxValue / step))
  const max = count * step
  return {
    max,
    step,
    ticks: Array.from({ length: count + 1 }, (_, index) => Number((index * step).toPrecision(12))),
  }
}

/**
 * Format one y-axis label, choosing enough USD decimals for the tick step to
 * keep every label distinct (e.g. `$0.002` rather than repeated `<$0.0001`).
 * @param value - tick value.
 * @param metric - token counts or USD cost.
 * @param step - spacing between adjacent ticks.
 * @returns axis label.
 */
export function formatChartAxisValue(value: number, metric: ChartMetric, step: number): string {
  if (metric === 'tokens') return formatTokens(value)
  if (!Number.isFinite(value)) return '$0'
  const safeStep = Number.isFinite(step) && step > 0 ? step : 1
  const decimals = Math.min(12, Math.max(2, Math.ceil(-Math.log10(safeStep)) + 1))
  const raw = value.toFixed(decimals)
  const trimmed = raw.includes('.') ? raw.replace(/0+$/, '').replace(/\.$/, '') : raw
  return `$${trimmed}`
}

/**
 * Whether the chart should plot a line rather than its empty state. Free rows
 * are known quotes, so an all-zero cost with usage still plots a zero line;
 * fully unknown cost ranges show the no-pricing state instead; no requests
 * keep the empty state.
 * @param metric - active chart perspective.
 * @param seriesLength - number of series points in the range.
 * @param coverage - cost-quote coverage of the breakdown.
 * @returns true when the SVG chart should render.
 */
export function chartHasData(metric: ChartMetric, seriesLength: number, coverage: CostCoverage): boolean {
  if (seriesLength === 0 || coverage === 'empty') return false
  if (metric === 'tokens') return true
  return coverage === 'full' || coverage === 'partial'
}
