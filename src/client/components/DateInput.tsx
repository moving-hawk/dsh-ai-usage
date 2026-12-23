/**
 * Compact numeric date input capsule for the custom range row.
 *
 * Displays and commits `YYYY-MM-DD` strings while accepting flexible numeric
 * entry (`20261217`, `2026/4/5`, `12-17`, etc.) via `parseFlexibleDateInput`.
 * Pressing Enter or blurring commits the parsed date (or reverts invalid text
 * back to the last committed `value`); Escape discards the draft, reverts to
 * `value`, and blurs the input without committing.
 */
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent as ReactChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import { parseFlexibleDateInput } from '../range.ts'

export interface DateInputProps {
  /** Stable id for the input element. */
  id: string
  /** Accessible name of the input. */
  ariaLabel: string
  /** Current committed date as `YYYY-MM-DD`, or an empty string when unset. */
  value: string
  /** Called with the normalized `YYYY-MM-DD` date when a valid edit commits. */
  onChange: (value: string) => void
  /** Marks the capsule as invalid when the custom range has a problem. */
  invalid?: boolean
}

function fallbackYearOf(value: string): number {
  const match = /^(\d{4})-\d{2}-\d{2}$/.exec(value)
  if (match !== null) {
    const year = Number(match[1])
    if (year >= 1970 && year <= 9999) return year
  }
  return new Date().getFullYear()
}

/**
 * Render one compact numeric date capsule.
 * @param props - id, accessible label, committed value, change callback, invalid flag.
 * @returns text input styled as a filter capsule.
 */
export function DateInput({
  id,
  ariaLabel,
  value,
  onChange,
  invalid = false,
}: DateInputProps) {
  const [draft, setDraft] = useState(value)
  const inputRef = useRef<HTMLInputElement>(null)
  // Escape blurs the input synchronously in browsers; skip the resulting blur
  // commit so the stale draft cannot overwrite the revert.
  const skipBlurCommitRef = useRef(false)

  useEffect(() => {
    setDraft(value)
  }, [value])

  const commit = (): void => {
    const parsed = parseFlexibleDateInput(draft, fallbackYearOf(value))
    if (parsed === null) {
      setDraft(value)
      return
    }
    setDraft(parsed)
    if (parsed !== value) onChange(parsed)
  }

  const handleFocus = (): void => {
    skipBlurCommitRef.current = false
  }

  const handleChange = (event: ReactChangeEvent<HTMLInputElement>): void => {
    skipBlurCommitRef.current = false
    setDraft(event.target.value)
  }

  const handleBlur = (): void => {
    if (skipBlurCommitRef.current) {
      skipBlurCommitRef.current = false
      return
    }
    commit()
  }

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter') {
      event.preventDefault()
      commit()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      skipBlurCommitRef.current = true
      setDraft(value)
      if (inputRef.current !== null) inputRef.current.blur()
      else event.currentTarget?.blur?.()
    }
  }

  return (
    <input
      ref={inputRef}
      type="text"
      inputMode="numeric"
      id={id}
      className="dsh-ai-usage-dateInput"
      value={draft}
      placeholder="YYYY-MM-DD"
      autoComplete="off"
      spellCheck={false}
      aria-label={ariaLabel}
      aria-invalid={invalid}
      onFocus={handleFocus}
      onChange={handleChange}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
    />
  )
}
