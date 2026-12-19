/**
 * Custom date picker replicating the DSH menu surface style.
 *
 * The trigger is a 34px bordered button showing the ISO date and a minimal
 * line calendar icon; the panel is a rounded floating surface with month
 * navigation, a seven-column weekday header, and a six-week day grid. Open
 * state is controlled by the parent so only one menu in a filter bar can be
 * open at a time. Clicking a day emits `YYYY-MM-DD` and closes the panel;
 * outside clicks and Escape also close it.
 */
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { Translate } from '../locales.ts'

export interface DatePickerMenuProps {
  /** Stable id prefix used for the trigger and panel ids. */
  id: string
  /** Accessible name of the trigger and panel. */
  ariaLabel: string
  /** Current date as `YYYY-MM-DD`, or an empty string when unset. */
  value: string
  /** Called with the chosen `YYYY-MM-DD` date. */
  onChange: (value: string) => void
  /** Whether the panel is open (controlled by the parent). */
  open: boolean
  /** Requested open-state change from trigger, day, or keyboard. */
  onOpenChange: (open: boolean) => void
  /** Marks the trigger as invalid when the custom range has a problem. */
  invalid?: boolean
  /** Locale translator. */
  t: Translate
}

interface CalendarDay {
  iso: string
  day: number
  outside: boolean
}

interface MonthView {
  year: number
  month: number
}

const FALLBACK_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
]
const FALLBACK_WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

function formatIso(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`
}

/** Parse a strict `YYYY-MM-DD` calendar date; invalid dates return null. */
function parseIsoDate(value: string): MonthView & { day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (match === null) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const date = new Date(year, month - 1, day)
  if (
    date.getFullYear() !== year
    || date.getMonth() !== month - 1
    || date.getDate() !== day
  ) {
    return null
  }
  return { year, month, day }
}

function todayView(): MonthView & { day: number } {
  const now = new Date()
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() }
}

function splitList(value: string, expected: number, fallback: readonly string[]): string[] {
  const parts = value.split(',').map(part => part.trim()).filter(part => part.length > 0)
  return parts.length === expected ? parts : [...fallback]
}

/** Build 42 day cells starting on the Sunday on or before the month's first day. */
function buildCalendar(year: number, month: number): CalendarDay[] {
  const first = new Date(year, month - 1, 1)
  const offset = first.getDay()
  const days: CalendarDay[] = []
  for (let index = 0; index < 42; index += 1) {
    const date = new Date(year, month - 1, 1 - offset + index)
    const cellYear = date.getFullYear()
    const cellMonth = date.getMonth() + 1
    const cellDay = date.getDate()
    days.push({
      iso: formatIso(cellYear, cellMonth, cellDay),
      day: cellDay,
      outside: cellYear !== year || cellMonth !== month,
    })
  }
  return days
}

/**
 * Render one custom date picker.
 * @param props - id, label, value, controlled open callbacks, and translator.
 * @returns date picker trigger and calendar panel.
 */
export function DatePickerMenu({
  id,
  ariaLabel,
  value,
  onChange,
  open,
  onOpenChange,
  invalid = false,
  t,
}: DatePickerMenuProps) {
  const selected = parseIsoDate(value)
  const [view, setView] = useState<MonthView>(() => {
    const initial = selected ?? todayView()
    return { year: initial.year, month: initial.month }
  })
  const rootRef = useRef<HTMLSpanElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  // Re-anchor the visible month to the selected date (or today) whenever the
  // panel opens, while keeping free month navigation inside an open panel.
  useEffect(() => {
    if (!open) return
    const target = parseIsoDate(value) ?? todayView()
    setView(previous => (
      previous.year === target.year && previous.month === target.month
        ? previous
        : { year: target.year, month: target.month }
    ))
  }, [open, value])

  useEffect(() => {
    if (!open || typeof document === 'undefined') return
    const handlePointerDown = (event: Event): void => {
      const root = rootRef.current
      if (root !== null && root.contains(event.target as Node)) return
      onOpenChange(false)
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onOpenChange(false)
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('click', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('click', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, onOpenChange])

  const today = todayView()
  const todayIso = formatIso(today.year, today.month, today.day)
  const selectedIso = selected === null ? '' : formatIso(selected.year, selected.month, selected.day)
  const monthNames = splitList(t('datePicker.monthNames'), 12, FALLBACK_MONTHS)
  const weekdays = splitList(t('datePicker.weekdays'), 7, FALLBACK_WEEKDAYS)
  const monthName = monthNames[view.month - 1] ?? FALLBACK_MONTHS[view.month - 1] ?? String(view.month)
  const monthLabel = t('datePicker.monthLabel', { year: String(view.year), month: monthName })
  const days = open ? buildCalendar(view.year, view.month) : []

  const shiftMonth = (delta: number): void => {
    setView((current) => {
      const total = (current.year * 12 + (current.month - 1)) + delta
      const year = Math.floor(total / 12)
      const month = total - year * 12 + 1
      return { year, month }
    })
  }

  const choose = (iso: string): void => {
    onChange(iso)
    onOpenChange(false)
    triggerRef.current?.focus()
  }

  const handleTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>): void => {
    if (!open && event.key === 'ArrowDown') {
      event.preventDefault()
      onOpenChange(true)
    } else if (open && event.key === 'Escape') {
      event.preventDefault()
      onOpenChange(false)
    }
  }

  const panelId = `${id}-panel`
  const displayValue = value !== '' ? value : t('datePicker.placeholder')

  return (
    <span ref={rootRef} className="dsh-ai-usage-dateWrap">
      <button
        ref={triggerRef}
        type="button"
        id={`${id}-trigger`}
        className="dsh-ai-usage-dateTrigger"
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={panelId}
        aria-invalid={invalid}
        onClick={() => { onOpenChange(!open) }}
        onKeyDown={handleTriggerKeyDown}
      >
        <span className={value !== '' ? 'dsh-ai-usage-dateValue' : 'dsh-ai-usage-dateValue dsh-ai-usage-dateValuePlaceholder'}>
          {displayValue}
        </span>
        <svg
          className="dsh-ai-usage-dateIcon"
          width="14"
          height="14"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          focusable="false"
        >
          <rect x="2.5" y="3.5" width="11" height="10" rx="2" />
          <path d="M2.5 6.5h11M5.5 2v3M10.5 2v3" />
        </svg>
      </button>
      <div
        id={panelId}
        role="dialog"
        aria-label={ariaLabel}
        className="dsh-ai-usage-datePanel"
        hidden={!open}
      >
        {open
          ? (
              <>
                <div className="dsh-ai-usage-dateHead">
                  <button
                    type="button"
                    className="dsh-ai-usage-dateNav"
                    aria-label={t('datePicker.previousMonth')}
                    onClick={() => { shiftMonth(-1) }}
                  >
                    ‹
                  </button>
                  <span className="dsh-ai-usage-dateMonth">{monthLabel}</span>
                  <button
                    type="button"
                    className="dsh-ai-usage-dateNav"
                    aria-label={t('datePicker.nextMonth')}
                    onClick={() => { shiftMonth(1) }}
                  >
                    ›
                  </button>
                </div>
                <div className="dsh-ai-usage-dateGrid dsh-ai-usage-dateWeekdays">
                  {weekdays.map((label, index) => (
                    <span key={`${index}-${label}`} className="dsh-ai-usage-dateWeekday">{label}</span>
                  ))}
                </div>
                <div className="dsh-ai-usage-dateGrid">
                  {days.map((cell) => {
                    const classes = ['dsh-ai-usage-dateDay']
                    if (cell.outside) classes.push('dsh-ai-usage-dateDayOutside')
                    if (cell.iso === selectedIso) classes.push('dsh-ai-usage-dateDaySelected')
                    if (cell.iso === todayIso) classes.push('dsh-ai-usage-dateDayToday')
                    return (
                      <button
                        key={cell.iso}
                        type="button"
                        className={classes.join(' ')}
                        aria-label={t('datePicker.selectDate', { date: cell.iso })}
                        aria-pressed={cell.iso === selectedIso}
                        aria-current={cell.iso === todayIso ? 'date' : undefined}
                        onClick={() => { choose(cell.iso) }}
                      >
                        {cell.day}
                      </button>
                    )
                  })}
                </div>
              </>
            )
          : null}
      </div>
    </span>
  )
}
