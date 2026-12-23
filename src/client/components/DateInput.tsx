/**
 * Compact numeric date / date-hour input capsule for the custom range row.
 *
 * - In daily mode, renders one numeric `<input>` editing `YYYY-MM-DD`.
 * - In hourly mode, renders a two-segment capsule: a flexible date `<input>`
 *   on the left, a two-digit hour `<input>` in the middle (00..23, clamping
 *   >23 to 23), and a muted static `:00` suffix on the right (clicking it
 *   focuses the hour input).
 *
 * Pressing Enter or blurring commits the normalized value (or reverts invalid
 * drafts back to the last committed value); Escape discards the draft, reverts,
 * and blurs without committing.
 */
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent as ReactChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react'
import type { UsageGranularity } from '../../shared/types.ts'
import {
  parseFlexibleDateInput,
  parseFlexibleDateTimeInput,
  parseFlexibleHourInput,
  splitDateTimeInput,
} from '../range.ts'

export interface DateInputProps {
  /** Stable id for the input element. */
  id: string
  /** Accessible name of the input. */
  ariaLabel: string
  /** Accessible name of the hour segment when `granularity === 'hour'`. */
  hourAriaLabel?: string
  /** Current committed date (`YYYY-MM-DD`) or date-hour (`YYYY-MM-DD HH:00`), or `''`. */
  value: string
  /** Active granularity; `'hour'` shows the two-digit hour input and static `:00` suffix. */
  granularity?: UsageGranularity
  /** Default hour used when `value` omits one (`0` for start, `23` for end). */
  defaultHour?: number
  /** Called with the normalized `YYYY-MM-DD` or `YYYY-MM-DD HH:00` value when a valid edit commits. */
  onChange: (value: string) => void
  /** Marks the capsule as invalid when the custom range has a problem. */
  invalid?: boolean
}

function fallbackYearOf(value: string): number {
  const match = /^(\d{4})-\d{2}-\d{2}/.exec(value)
  if (match !== null) {
    const year = Number(match[1])
    if (year >= 1970 && year <= 9999) return year
  }
  return new Date().getFullYear()
}

function blurInput(
  ref: { current: HTMLInputElement | null },
  event: ReactKeyboardEvent<HTMLInputElement>,
): void {
  if (ref.current !== null) ref.current.blur()
  else event.currentTarget?.blur?.()
}

/**
 * Render one compact numeric date (or date + hour) capsule.
 * @param props - id, accessible labels, committed value, granularity, change callback, invalid flag.
 * @returns single input for daily mode, or two-segment capsule for hourly mode.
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
  const parts = splitDateTimeInput(value, defaultHour)
  const committedDate = isHourly ? parts.date : value
  const committedHour = parts.hour

  const [dateDraft, setDateDraft] = useState(committedDate)
  const [hourDraft, setHourDraft] = useState(committedHour)
  const dateInputRef = useRef<HTMLInputElement>(null)
  const hourInputRef = useRef<HTMLInputElement>(null)
  // Escape blurs an input synchronously in browsers; skip the resulting blur
  // commit so the stale draft cannot overwrite the revert.
  const skipDateBlurRef = useRef(false)
  const skipHourBlurRef = useRef(false)

  useEffect(() => {
    setDateDraft(committedDate)
    setHourDraft(committedHour)
  }, [committedDate, committedHour])

  const commitDate = (): void => {
    const fallbackYear = fallbackYearOf(committedDate)
    if (!isHourly) {
      const parsed = parseFlexibleDateInput(dateDraft, fallbackYear)
      if (parsed === null) {
        setDateDraft(committedDate)
        return
      }
      setDateDraft(parsed)
      if (parsed !== value) onChange(parsed)
      return
    }

    const parsedDate = parseFlexibleDateInput(dateDraft, fallbackYear)
    if (parsedDate !== null) {
      const nextHour = parseFlexibleHourInput(hourDraft) ?? committedHour
      const nextValue = `${parsedDate} ${nextHour}:00`
      setDateDraft(parsedDate)
      setHourDraft(nextHour)
      if (nextValue !== value) onChange(nextValue)
      return
    }

    const parsedDateTime = parseFlexibleDateTimeInput(dateDraft, fallbackYear, Number(committedHour))
    if (parsedDateTime === null) {
      setDateDraft(committedDate)
      return
    }
    const parsedParts = splitDateTimeInput(parsedDateTime, Number(committedHour))
    setDateDraft(parsedParts.date)
    setHourDraft(parsedParts.hour)
    if (parsedDateTime !== value) onChange(parsedDateTime)
  }

  const commitHour = (): void => {
    const parsed = parseFlexibleHourInput(hourDraft)
    if (parsed === null) {
      setHourDraft(committedHour)
      return
    }
    setHourDraft(parsed)
    if (committedDate === '') return
    const nextValue = `${committedDate} ${parsed}:00`
    if (nextValue !== value) onChange(nextValue)
  }

  const handleDateFocus = (): void => {
    skipDateBlurRef.current = false
  }

  const handleDateChange = (event: ReactChangeEvent<HTMLInputElement>): void => {
    skipDateBlurRef.current = false
    setDateDraft(event.target.value)
  }

  const handleDateBlur = (): void => {
    if (skipDateBlurRef.current) {
      skipDateBlurRef.current = false
      return
    }
    commitDate()
  }

  const handleDateKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter') {
      event.preventDefault()
      commitDate()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      skipDateBlurRef.current = true
      setDateDraft(committedDate)
      blurInput(dateInputRef, event)
    }
  }

  const handleHourFocus = (): void => {
    skipHourBlurRef.current = false
  }

  const handleHourChange = (event: ReactChangeEvent<HTMLInputElement>): void => {
    skipHourBlurRef.current = false
    setHourDraft(event.target.value)
  }

  const handleHourBlur = (): void => {
    if (skipHourBlurRef.current) {
      skipHourBlurRef.current = false
      return
    }
    commitHour()
  }

  const handleHourKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter') {
      event.preventDefault()
      commitHour()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      skipHourBlurRef.current = true
      setHourDraft(committedHour)
      blurInput(hourInputRef, event)
    }
  }

  const focusHourInput = (): void => {
    hourInputRef.current?.focus()
  }

  const handleSuffixMouseDown = (event: ReactMouseEvent<HTMLSpanElement>): void => {
    event.preventDefault()
    focusHourInput()
  }

  if (!isHourly) {
    return (
      <input
        ref={dateInputRef}
        type="text"
        inputMode="numeric"
        id={id}
        className="dsh-ai-usage-dateInput"
        value={dateDraft}
        placeholder="YYYY-MM-DD"
        autoComplete="off"
        spellCheck={false}
        aria-label={ariaLabel}
        aria-invalid={invalid}
        onFocus={handleDateFocus}
        onChange={handleDateChange}
        onBlur={handleDateBlur}
        onKeyDown={handleDateKeyDown}
      />
    )
  }

  return (
    <span
      className="dsh-ai-usage-dateInputGroup"
      data-invalid={invalid ? 'true' : undefined}
    >
      <input
        ref={dateInputRef}
        type="text"
        inputMode="numeric"
        id={id}
        className="dsh-ai-usage-datePartInput"
        value={dateDraft}
        placeholder="YYYY-MM-DD"
        autoComplete="off"
        spellCheck={false}
        aria-label={ariaLabel}
        aria-invalid={invalid}
        onFocus={handleDateFocus}
        onChange={handleDateChange}
        onBlur={handleDateBlur}
        onKeyDown={handleDateKeyDown}
      />
      <input
        ref={hourInputRef}
        type="text"
        inputMode="numeric"
        id={`${id}-hour`}
        className="dsh-ai-usage-dateHourInput"
        maxLength={2}
        value={hourDraft}
        placeholder={committedHour}
        autoComplete="off"
        spellCheck={false}
        aria-label={hourAriaLabel ?? `${ariaLabel} hour`}
        aria-invalid={invalid}
        onFocus={handleHourFocus}
        onChange={handleHourChange}
        onBlur={handleHourBlur}
        onKeyDown={handleHourKeyDown}
      />
      <span
        className="dsh-ai-usage-dateMinuteSuffix"
        aria-hidden="true"
        onMouseDown={handleSuffixMouseDown}
        onClick={focusHourInput}
      >
        :00
      </span>
    </span>
  )
}
