/**
 * Compact segmented numeric date / date-hour input capsule for the custom range row.
 *
 * - In daily mode, renders `[YYYY]-[MM]-[DD]`.
 * - In hourly mode, renders `[YYYY]-[MM]-[DD] [HH]:00` with a muted static `:00` suffix.
 *
 * Clicking or focusing any segment selects its full text so typing replaces it
 * immediately without deleting first. Non-digits are ignored, filling a segment
 * auto-advances to the next one, and ArrowUp/ArrowDown nudge and normalize the
 * active segment. Leaving the capsule (or pressing Enter) validates and commits;
 * Escape reverts to the last committed value and blurs without committing.
 */
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent as ReactChangeEvent,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react'
import type { UsageGranularity } from '../../shared/types.ts'
import { parseFlexibleHourInput, splitDateTimeInput } from '../range.ts'

export interface DateInputProps {
  /** Stable id for the year segment input (and prefix for other segments). */
  id: string
  /** Accessible name of the date control. */
  ariaLabel: string
  /** Accessible name of the hour segment when `granularity === 'hour'`. */
  hourAriaLabel?: string
  /** Current committed date (`YYYY-MM-DD`) or date-hour (`YYYY-MM-DD HH:00`), or `''`. */
  value: string
  /** Active granularity; `'hour'` shows the two-digit hour segment and static `:00` suffix. */
  granularity?: UsageGranularity
  /** Default hour used when `value` omits one (`0` for start, `23` for end). */
  defaultHour?: number
  /** Called with the normalized `YYYY-MM-DD` or `YYYY-MM-DD HH:00` value when a valid edit commits. */
  onChange: (value: string) => void
  /** Marks the capsule as invalid when the custom range has a problem. */
  invalid?: boolean
}

type SegmentKey = 'year' | 'month' | 'day' | 'hour'

interface SegmentValues {
  year: string
  month: string
  day: string
  hour: string
}

const SEGMENT_MAX_LENGTH: Record<SegmentKey, number> = {
  year: 4,
  month: 2,
  day: 2,
  hour: 2,
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

function splitSegments(value: string, defaultHour: number): SegmentValues {
  const { date, hour } = splitDateTimeInput(value, defaultHour)
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (match === null) {
    return { year: '', month: '', day: '', hour }
  }
  return { year: match[1]!, month: match[2]!, day: match[3]!, hour }
}

function sameSegments(left: SegmentValues, right: SegmentValues): boolean {
  return left.year === right.year
    && left.month === right.month
    && left.day === right.day
    && left.hour === right.hour
}

function formatSegments(segments: SegmentValues, isHourly: boolean): string {
  if (segments.year === '' || segments.month === '' || segments.day === '') return ''
  const date = `${segments.year}-${segments.month}-${segments.day}`
  return isHourly ? `${date} ${segments.hour}:00` : date
}

function normalizeSegments(
  draft: SegmentValues,
  committed: SegmentValues,
  isHourly: boolean,
): SegmentValues {
  const rawYear = draft.year.trim()
  const parsedYear = /^\d{4}$/.test(rawYear) ? Number(rawYear) : NaN
  const yearNum = Number.isInteger(parsedYear) && parsedYear >= 1970 && parsedYear <= 9999
    ? parsedYear
    : (committed.year !== '' ? Number(committed.year) : NaN)

  const rawMonth = draft.month.trim()
  const parsedMonth = /^\d{1,2}$/.test(rawMonth) ? Number(rawMonth) : NaN
  const monthNum = Number.isInteger(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12
    ? parsedMonth
    : (committed.month !== '' ? Number(committed.month) : NaN)

  const rawDay = draft.day.trim()
  const parsedDay = /^\d{1,2}$/.test(rawDay) ? Number(rawDay) : NaN
  const validDayBase = Number.isInteger(parsedDay) && parsedDay >= 1
    ? parsedDay
    : (committed.day !== '' ? Number(committed.day) : NaN)

  let hour = committed.hour
  if (isHourly) {
    const parsedHour = parseFlexibleHourInput(draft.hour)
    if (parsedHour !== null) hour = parsedHour
  }

  if (!Number.isInteger(yearNum) || !Number.isInteger(monthNum) || !Number.isInteger(validDayBase)) {
    return {
      year: committed.year,
      month: committed.month,
      day: committed.day,
      hour,
    }
  }

  const finalDay = Math.min(validDayBase, daysInMonth(yearNum, monthNum))
  return {
    year: String(yearNum).padStart(4, '0'),
    month: pad2(monthNum),
    day: pad2(finalDay),
    hour,
  }
}

function stepSegment(
  draft: SegmentValues,
  committed: SegmentValues,
  key: SegmentKey,
  delta: 1 | -1,
): SegmentValues {
  const now = new Date()
  const fallbackYear = /^\d{4}$/.test(committed.year) ? Number(committed.year) : now.getFullYear()
  const yearBase = /^\d{4}$/.test(draft.year) && Number(draft.year) >= 1970 && Number(draft.year) <= 9999
    ? Number(draft.year)
    : fallbackYear
  const monthBase = /^\d{1,2}$/.test(draft.month) && Number(draft.month) >= 1 && Number(draft.month) <= 12
    ? Number(draft.month)
    : (/^\d{2}$/.test(committed.month) ? Number(committed.month) : now.getMonth() + 1)
  const maxDayForCurrent = daysInMonth(yearBase, monthBase)
  const dayBase = /^\d{1,2}$/.test(draft.day) && Number(draft.day) >= 1
    ? Math.min(Number(draft.day), maxDayForCurrent)
    : (/^\d{2}$/.test(committed.day) ? Math.min(Number(committed.day), maxDayForCurrent) : now.getDate())
  const hourBase = parseFlexibleHourInput(draft.hour) ?? committed.hour

  let nextYear = yearBase
  let nextMonth = monthBase
  let nextDay = dayBase
  let nextHour = Number(hourBase)

  if (key === 'year') {
    nextYear = Math.min(9999, Math.max(1970, yearBase + delta))
    nextDay = Math.min(dayBase, daysInMonth(nextYear, nextMonth))
  } else if (key === 'month') {
    nextMonth = ((monthBase - 1 + delta + 12) % 12) + 1
    nextDay = Math.min(dayBase, daysInMonth(nextYear, nextMonth))
  } else if (key === 'day') {
    nextDay = ((dayBase - 1 + delta + maxDayForCurrent) % maxDayForCurrent) + 1
  } else {
    nextHour = (nextHour + delta + 24) % 24
  }

  return {
    year: String(nextYear).padStart(4, '0'),
    month: pad2(nextMonth),
    day: pad2(nextDay),
    hour: pad2(nextHour),
  }
}

function blurInput(
  ref: { current: HTMLInputElement | null },
  event: ReactKeyboardEvent<HTMLInputElement>,
): void {
  if (ref.current !== null) ref.current.blur()
  else event.currentTarget?.blur?.()
}

/**
 * Render one compact segmented numeric date (or date + hour) capsule.
 * @param props - id, accessible labels, committed value, granularity, change callback, invalid flag.
 * @returns segmented capsule container.
 */
export function DateInput({
  id,
  ariaLabel,
  hourAriaLabel,
  value,
  granularity = 'day',
  defaultHour = 0,
  onChange,
  invalid = false,
}: DateInputProps) {
  const isHourly = granularity === 'hour'
  const committed = splitSegments(value, defaultHour)
  const order: readonly SegmentKey[] = isHourly
    ? ['year', 'month', 'day', 'hour']
    : ['year', 'month', 'day']

  const [draft, setDraft] = useState<SegmentValues>(committed)
  const draftRef = useRef<SegmentValues>(committed)
  const groupRef = useRef<HTMLSpanElement>(null)
  const yearRef = useRef<HTMLInputElement>(null)
  const monthRef = useRef<HTMLInputElement>(null)
  const dayRef = useRef<HTMLInputElement>(null)
  const hourRef = useRef<HTMLInputElement>(null)
  // Escape blurs the active input synchronously in browsers; skip the resulting
  // commit so the stale draft cannot overwrite the revert.
  const skipBlurCommitRef = useRef(false)

  const refFor = (key: SegmentKey): { current: HTMLInputElement | null } => {
    if (key === 'year') return yearRef
    if (key === 'month') return monthRef
    if (key === 'day') return dayRef
    return hourRef
  }

  const updateDraft = (next: SegmentValues): void => {
    draftRef.current = next
    setDraft(next)
  }

  useEffect(() => {
    if (!sameSegments(draftRef.current, committed)) {
      updateDraft(committed)
    }
  }, [committed.year, committed.month, committed.day, committed.hour])

  const commit = (current: SegmentValues): void => {
    const normalized = normalizeSegments(current, committed, isHourly)
    updateDraft(normalized)
    const nextValue = formatSegments(normalized, isHourly)
    if (nextValue === '') return
    if (nextValue !== value) onChange(nextValue)
  }

  const focusSegment = (key: SegmentKey): void => {
    const target = refFor(key).current
    if (target === null) return
    target.focus()
    target.select?.()
  }

  const handleFocus = (event: ReactFocusEvent<HTMLInputElement>): void => {
    skipBlurCommitRef.current = false
    event.currentTarget?.select?.()
  }

  const handleMouseUp = (event: ReactMouseEvent<HTMLInputElement>): void => {
    // Prevent mouseup from clearing the full selection established on focus.
    event.preventDefault()
  }

  const handleSegmentChange = (key: SegmentKey) => (event: ReactChangeEvent<HTMLInputElement>): void => {
    skipBlurCommitRef.current = false
    const raw = event.target.value
    const maxLen = SEGMENT_MAX_LENGTH[key]
    const digits = raw.replace(/\D+/g, '').slice(0, maxLen)
    // Ignore pure non-digit input rather than wiping the existing segment.
    if (raw !== '' && digits === '') return

    const prev = draftRef.current[key]
    const next: SegmentValues = { ...draftRef.current, [key]: digits }
    updateDraft(next)

    if (digits.length === maxLen && digits !== prev) {
      const nextIndex = order.indexOf(key) + 1
      const nextKey = order[nextIndex]
      if (nextKey !== undefined) {
        focusSegment(nextKey)
      }
    }
  }

  const handleSegmentKeyDown = (key: SegmentKey) => (event: ReactKeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      const delta: 1 | -1 = event.key === 'ArrowUp' ? 1 : -1
      const next = stepSegment(draftRef.current, committed, key, delta)
      updateDraft(next)
      event.currentTarget?.select?.()
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      commit(draftRef.current)
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      skipBlurCommitRef.current = true
      updateDraft(committed)
      blurInput(refFor(key), event)
    }
  }

  const handleGroupBlur = (event: ReactFocusEvent<HTMLSpanElement>): void => {
    if (skipBlurCommitRef.current) {
      skipBlurCommitRef.current = false
      return
    }
    const related = event.relatedTarget as Node | null
    if (related !== null && groupRef.current !== null && groupRef.current.contains(related)) {
      return
    }
    commit(draftRef.current)
  }

  const focusHour = (): void => {
    focusSegment('hour')
  }

  const handleSuffixMouseDown = (event: ReactMouseEvent<HTMLSpanElement>): void => {
    event.preventDefault()
    focusHour()
  }

  const commonProps = {
    type: 'text' as const,
    inputMode: 'numeric' as const,
    autoComplete: 'off',
    spellCheck: false,
    'aria-invalid': invalid,
    onFocus: handleFocus,
    onMouseUp: handleMouseUp,
  }

  return (
    <span
      ref={groupRef}
      className="dsh-ai-usage-dateInputGroup"
      data-invalid={invalid ? 'true' : undefined}
      onBlur={handleGroupBlur}
    >
      <input
        {...commonProps}
        ref={yearRef}
        id={id}
        className="dsh-ai-usage-dateSeg dsh-ai-usage-dateSegYear"
        maxLength={4}
        value={draft.year}
        placeholder="YYYY"
        aria-label={ariaLabel}
        onChange={handleSegmentChange('year')}
        onKeyDown={handleSegmentKeyDown('year')}
      />
      <span className="dsh-ai-usage-dateSep" aria-hidden="true">-</span>
      <input
        {...commonProps}
        ref={monthRef}
        id={`${id}-month`}
        className="dsh-ai-usage-dateSeg dsh-ai-usage-dateSegShort"
        maxLength={2}
        value={draft.month}
        placeholder="MM"
        aria-label={`${ariaLabel} MM`}
        onChange={handleSegmentChange('month')}
        onKeyDown={handleSegmentKeyDown('month')}
      />
      <span className="dsh-ai-usage-dateSep" aria-hidden="true">-</span>
      <input
        {...commonProps}
        ref={dayRef}
        id={`${id}-day`}
        className="dsh-ai-usage-dateSeg dsh-ai-usage-dateSegShort"
        maxLength={2}
        value={draft.day}
        placeholder="DD"
        aria-label={`${ariaLabel} DD`}
        onChange={handleSegmentChange('day')}
        onKeyDown={handleSegmentKeyDown('day')}
      />
      {isHourly
        ? (
            <>
              <input
                {...commonProps}
                ref={hourRef}
                id={`${id}-hour`}
                className="dsh-ai-usage-dateSeg dsh-ai-usage-dateSegShort dsh-ai-usage-dateSegHour"
                maxLength={2}
                value={draft.hour}
                placeholder={committed.hour}
                aria-label={hourAriaLabel ?? `${ariaLabel} HH`}
                onChange={handleSegmentChange('hour')}
                onKeyDown={handleSegmentKeyDown('hour')}
              />
              <span
                className="dsh-ai-usage-dateMinuteSuffix"
                aria-hidden="true"
                onMouseDown={handleSuffixMouseDown}
                onClick={focusHour}
              >
                :00
              </span>
            </>
          )
        : null}
    </span>
  )
}
