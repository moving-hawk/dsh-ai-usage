/**
 * Pure time-range helpers for the dashboard filter bar. Dates are interpreted
 * in the browser's local timezone, matching the query's `tzOffsetMinutes`.
 */
import type { UsageGranularity } from '../shared/types.ts'

export type QuickRange = '24h' | '7d' | '30d' | 'all' | 'custom'

export interface QueryRange {
  startMs: number
  endMs: number
}

export type CustomRangeProblem = 'missing' | 'invalid' | 'order'

export type QueryRangeResolution =
  | { ok: true; startMs: number; endMs: number }
  | { ok: false; problem: CustomRangeProblem }

export interface RangeDates {
  startDate: string
  endDate: string
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

/**
 * Format a local date as the `YYYY-MM-DD` value consumed by `<input type="date">`.
 * @param date - local date.
 * @returns date input value.
 */
export function formatDateInput(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

/**
 * Default date inputs for the custom range (the last seven days, inclusive).
 * @param now - reference instant.
 * @returns start and end `YYYY-MM-DD` strings.
 */
export function initialRangeDates(now: Date = new Date()): RangeDates {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 6)
  return { startDate: formatDateInput(start), endDate: formatDateInput(end) }
}

/**
 * Default granularity for a quick range: hourly for the last day, daily otherwise.
 * @param range - selected quick range.
 * @returns granularity to apply when the range is selected.
 */
export function defaultGranularity(range: QuickRange): UsageGranularity {
  return range === '24h' ? 'hour' : 'day'
}

/**
 * Parse a `YYYY-MM-DD` local date into an epoch millisecond boundary.
 * @param value - date input string.
 * @param endOfDay - pick the last millisecond of the day instead of its start.
 * @returns epoch milliseconds, or `undefined` for a malformed date.
 */
export function parseLocalDate(value: string, endOfDay: boolean): number | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (match === null) return undefined
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = endOfDay
    ? new Date(year, month - 1, day, 23, 59, 59, 999)
    : new Date(year, month - 1, day, 0, 0, 0, 0)
  if (
    date.getFullYear() !== year
    || date.getMonth() !== month - 1
    || date.getDate() !== day
  ) {
    return undefined
  }
  return date.getTime()
}

/**
 * Validate the custom range inputs. Missing or reversed dates must not issue
 * a query: the controls would otherwise disagree with the displayed data.
 * @param input - selected range and custom date strings.
 * @returns the problem to show, or `null` when the range is usable.
 */
export function customRangeProblem(input: { range: QuickRange; startDate: string; endDate: string }): CustomRangeProblem | null {
  if (input.range !== 'custom') return null
  const startDate = input.startDate.trim()
  const endDate = input.endDate.trim()
  if (startDate === '' || endDate === '') return 'missing'
  const startMs = parseLocalDate(startDate, false)
  const endMs = parseLocalDate(endDate, true)
  if (startMs === undefined || endMs === undefined) return 'invalid'
  return startMs > endMs ? 'order' : null
}

/**
 * Resolve the active filter into an inclusive query range. Quick ranges end at
 * `now` and cover whole local periods so the series has 24 hourly points or
 * 7/30 daily points. The 24h start is the current UTC hour boundary minus
 * exactly 23 absolute hours: the Host also floors the range to UTC hours before
 * grouping by the client's UTC offset, so this yields 24 hourly buckets even
 * for fractional-hour offsets (Asia/Kolkata) and DST transitions
 * (America/New_York). Custom dates cover their local days and are rejected when
 * missing, malformed, or reversed.
 * @param input - selected range and custom date inputs.
 * @param now - reference instant in epoch milliseconds.
 * @returns inclusive bounds, or the validation problem that blocks the query.
 */
export function resolveQueryRange(
  input: { range: QuickRange; startDate: string; endDate: string },
  now: number = Date.now(),
): QueryRangeResolution {
  if (input.range === 'all') {
    // The Host owns the "all history" bounds (earliest ledger bucket to now),
    // so no client-side numeric bounds exist. Callers use the `range: 'all'`
    // query parameter instead of this placeholder.
    return { ok: true, startMs: 0, endMs: now }
  }
  if (input.range === 'custom') {
    const problem = customRangeProblem(input)
    if (problem !== null) return { ok: false, problem }
    const startMs = parseLocalDate(input.startDate.trim(), false) as number
    const endMs = parseLocalDate(input.endDate.trim(), true) as number
    return { ok: true, startMs, endMs }
  }

  if (input.range === '24h') {
    const hourMs = 3_600_000
    const startMs = Math.floor(now / hourMs) * hourMs - 23 * hourMs
    return { ok: true, startMs, endMs: now }
  }

  const days = input.range === '7d' ? 7 : 30
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - (days - 1))
  return { ok: true, startMs: start.getTime(), endMs: now }
}
