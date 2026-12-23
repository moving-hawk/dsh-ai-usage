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
 * Format a local date as the `YYYY-MM-DD` value consumed by the date picker.
 * @param date - local date.
 * @returns date picker value.
 */
export function formatDateInput(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

/**
 * Format a local instant as the `YYYY-MM-DD HH:00` value consumed by hourly inputs.
 * @param date - local date/time.
 * @returns normalized date-hour string.
 */
export function formatDateTimeHourInput(date: Date): string {
  return `${formatDateInput(date)} ${pad2(date.getHours())}:00`
}

/**
 * Split a stored `YYYY-MM-DD` or `YYYY-MM-DD HH:00` value into editable date
 * and two-digit hour segments.
 * @param value - current committed filter value.
 * @param defaultHour - fallback hour (`0` for start, `23` for end).
 * @returns date string and zero-padded hour string.
 */
export function splitDateTimeInput(value: string, defaultHour: number): { date: string; hour: string } {
  const fallbackHour = pad2(Math.min(23, Math.max(0, Math.trunc(defaultHour))))
  const text = value.trim()
  const match = /^(\d{4}-\d{2}-\d{2})(?:\s+(\d{1,2})(?::\d{2})?)?$/.exec(text)
  if (match === null) return { date: '', hour: fallbackHour }
  const hour = match[2] === undefined
    ? fallbackHour
    : pad2(Math.min(23, Math.max(0, Number(match[2]))))
  return { date: match[1]!, hour }
}

/**
 * Convert a custom range value when switching between daily and hourly granularity.
 * @param value - current `startDate` or `endDate` string.
 * @param granularity - target granularity.
 * @param defaultHour - hour to append when switching to hourly (`0` or `23`).
 * @returns converted string, preserving empty or unparseable values as-is.
 */
export function normalizeDateInputForGranularity(
  value: string,
  granularity: UsageGranularity,
  defaultHour: number,
): string {
  const text = value.trim()
  if (text === '') return ''
  const match = /^(\d{4}-\d{2}-\d{2})(?:\s+(\d{1,2})(?::\d{2})?)?$/.exec(text)
  if (match === null) return value
  const date = match[1]!
  if (granularity === 'day') return date
  const hour = match[2] === undefined
    ? pad2(Math.min(23, Math.max(0, Math.trunc(defaultHour))))
    : pad2(Math.min(23, Math.max(0, Number(match[2]))))
  return `${date} ${hour}:00`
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
 * Parse a `YYYY-MM-DD` or `YYYY-MM-DD HH:00` local boundary into epoch milliseconds.
 * For `YYYY-MM-DD`, start is `00:00:00.000` and end is `23:59:59.999`.
 * For `YYYY-MM-DD HH:00`, start is `HH:00:00.000` and end is `HH:59:59.999`.
 * @param value - date or date-hour input string.
 * @param endOfPeriod - pick the last millisecond of the day/hour instead of its start.
 * @returns epoch milliseconds, or `undefined` for a malformed value.
 */
export function parseLocalDate(value: string, endOfPeriod: boolean): number | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):00)?$/.exec(value)
  if (match === null) return undefined
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hourText = match[4]
  let hour: number
  if (hourText !== undefined) {
    hour = Number(hourText)
    if (hour < 0 || hour > 23) return undefined
  } else {
    hour = endOfPeriod ? 23 : 0
  }
  const date = endOfPeriod
    ? new Date(year, month - 1, day, hour, 59, 59, 999)
    : new Date(year, month - 1, day, hour, 0, 0, 0)
  if (
    date.getFullYear() !== year
    || date.getMonth() !== month - 1
    || date.getDate() !== day
    || date.getHours() !== hour
  ) {
    return undefined
  }
  return date.getTime()
}

/**
 * Parse a flexibly typed date string and normalize it to `YYYY-MM-DD`.
 *
 * Supports `YYYY-MM-DD`, `YYYY/MM/DD`, `YYYY.MM.DD`, `YYYYMMDD`, and
 * month-day shorthands (`MM-DD`, `M-D`, `MM/DD`, `M/D`, `MM.DD`, `M.D`) using
 * `fallbackYear`. Valid months (`1..12`) with a day past the month's actual
 * end are clamped to the last day of that month (respecting leap years).
 * Years outside `1970..9999`, invalid months, days `< 1`, or unrecognized
 * text return `null`.
 * @param raw - user-entered text.
 * @param fallbackYear - 4-digit year used when the input omits the year.
 * @returns normalized `YYYY-MM-DD` string, or `null` when unparseable.
 */
export function parseFlexibleDateInput(raw: string, fallbackYear: number): string | null {
  const text = raw.trim()
  if (text === '') return null

  let year: number
  let month: number
  let day: number

  const compactMatch = /^(\d{4})(\d{2})(\d{2})$/.exec(text)
  if (compactMatch !== null) {
    year = Number(compactMatch[1])
    month = Number(compactMatch[2])
    day = Number(compactMatch[3])
  } else {
    const fullMatch = /^(\d{4})([-/\.])(\d{1,2})\2(\d{1,2})$/.exec(text)
    if (fullMatch !== null) {
      year = Number(fullMatch[1])
      month = Number(fullMatch[3])
      day = Number(fullMatch[4])
    } else {
      const shortMatch = /^(\d{1,2})([-/\.])(\d{1,2})$/.exec(text)
      if (shortMatch === null) return null
      year = fallbackYear
      month = Number(shortMatch[1])
      day = Number(shortMatch[3])
    }
  }

  if (!Number.isInteger(year) || year < 1970 || year > 9999) return null
  if (!Number.isInteger(month) || month < 1 || month > 12) return null
  if (!Number.isInteger(day) || day < 1) return null

  const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const clampedDay = Math.min(day, maxDay)
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(clampedDay)}`
}

/**
 * Parse a two-digit (or shorter) hour entry, clamping values above `23` to `'23'`.
 * Non-numeric or empty strings return `null`.
 * @param raw - user-entered hour text.
 * @returns zero-padded `'00'..'23'`, or `null` when invalid.
 */
export function parseFlexibleHourInput(raw: string): string | null {
  const text = raw.trim()
  if (!/^\d+$/.test(text)) return null
  const hour = Number(text)
  if (!Number.isInteger(hour) || hour < 0) return null
  return pad2(Math.min(hour, 23))
}

/**
 * Parse a flexibly typed date or date-hour string and normalize to `YYYY-MM-DD HH:00`.
 *
 * Accepts `YYYY-MM-DD HH:mm`, `YYYY-MM-DD HH`, `YYYY-MM-DD H`, `MM-DD HH`,
 * `YYYYMMDD HH`, and date-only inputs (filling `defaultHour`). Month-end
 * overflow is clamped via `parseFlexibleDateInput`; hours above `23` clamp to `23`.
 * Invalid dates, minutes outside `0..59`, or unrecognized text return `null`.
 * @param raw - user-entered text.
 * @param fallbackYear - 4-digit year used when the input omits the year.
 * @param defaultHour - hour used when the input omits the hour (`0` or `23`).
 * @returns normalized `YYYY-MM-DD HH:00` string, or `null` when unparseable.
 */
export function parseFlexibleDateTimeInput(
  raw: string,
  fallbackYear: number,
  defaultHour: number,
): string | null {
  const text = raw.trim()
  if (text === '') return null
  if (!Number.isInteger(defaultHour) || defaultHour < 0 || defaultHour > 23) return null

  const parts = text.split(/\s+/)
  if (parts.length > 2) return null
  const date = parseFlexibleDateInput(parts[0]!, fallbackYear)
  if (date === null) return null

  if (parts.length === 1) {
    return `${date} ${pad2(defaultHour)}:00`
  }

  const timePart = parts[1]!
  const timeMatch = /^(\d+)(?::(\d{1,2}))?$/.exec(timePart)
  if (timeMatch === null) return null
  if (timeMatch[2] !== undefined) {
    const minute = Number(timeMatch[2])
    if (!Number.isInteger(minute) || minute < 0 || minute > 59) return null
  }
  const hour = parseFlexibleHourInput(timeMatch[1]!)
  if (hour === null) return null
  return `${date} ${hour}:00`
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
