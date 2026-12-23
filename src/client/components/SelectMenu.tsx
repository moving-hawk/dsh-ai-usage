/**
 * Custom compact dropdown replicating the Host's select menu style.
 *
 * The trigger is a small bordered button with a down caret; the panel is a
 * rounded floating surface with rounded option rows and a check mark on the
 * selected row. Open state is controlled by the parent so only one menu in a
 * filter bar can be open at a time. Keyboard support covers open/close,
 * arrow/home/end navigation, Enter/Space selection, Escape, and Tab close.
 */
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'

export interface SelectOption {
  value: string
  label: string
  /** Optional hover tooltip (e.g. the full workdir path). */
  title?: string
}

export interface SelectMenuProps {
  /** Stable id prefix used for the trigger, listbox, and option ids. */
  id: string
  /** Accessible name of the trigger and listbox. */
  ariaLabel: string
  /** Currently selected value. */
  value: string
  /** Available choices; an option matching `value` shows the check mark. */
  options: readonly SelectOption[]
  /** Called when the user chooses an option. */
  onChange: (value: string) => void
  /** Whether the panel is open (controlled by the parent). */
  open: boolean
  /** Requested open-state change from trigger, option, or keyboard. */
  onOpenChange: (open: boolean) => void
  /** Side of the trigger the option panel opens on; defaults to `down`. */
  placement?: 'down' | 'up'
  /** Edge of the trigger the option panel aligns to; defaults to `left`. */
  align?: 'left' | 'right'
  /** Optional extra class on the inline wrapper. */
  className?: string
  /** Optional text shown instead of the selected option label (e.g. drill-down date). */
  displayValue?: string
  /** Hide the dropdown caret while keeping the trigger and menu keyboard operable. */
  hideCaret?: boolean
}

/**
 * Render one custom select dropdown.
 * @param props - id, label, value, options, and controlled open callbacks.
 * @returns select menu wrapper element.
 */
export function SelectMenu({
  id,
  ariaLabel,
  value,
  options,
  onChange,
  open,
  onOpenChange,
  placement = 'down',
  align = 'left',
  className,
  displayValue,
  hideCaret = false,
}: SelectMenuProps) {
  const selectedIndex = options.findIndex(option => option.value === value)
  const [activeIndex, setActiveIndex] = useState(() => (selectedIndex >= 0 ? selectedIndex : 0))
  const rootRef = useRef<HTMLSpanElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([])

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

  const active = activeIndex >= 0 && activeIndex < options.length
    ? activeIndex
    : (selectedIndex >= 0 ? selectedIndex : 0)

  useEffect(() => {
    if (!open) return
    optionRefs.current.length = options.length
    const node = optionRefs.current[active]
    node?.scrollIntoView?.({ block: 'nearest' })
  }, [open, active, options.length])
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined
  const triggerText = displayValue ?? (selected === undefined ? value : selected.label)
  const listboxId = `${id}-listbox`

  const openAt = (index: number): void => {
    setActiveIndex(index)
    onOpenChange(true)
  }

  const choose = (nextValue: string): void => {
    onChange(nextValue)
    onOpenChange(false)
    triggerRef.current?.focus()
  }

  const moveActive = (delta: number): void => {
    if (options.length === 0) return
    const next = (active + delta + options.length) % options.length
    setActiveIndex(next)
  }

  const handleTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>): void => {
    if (!open) {
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        openAt(selectedIndex >= 0 ? selectedIndex : 0)
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        openAt(options.length > 0 ? options.length - 1 : 0)
      } else if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        openAt(selectedIndex >= 0 ? selectedIndex : 0)
      }
      return
    }
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        moveActive(1)
        break
      case 'ArrowUp':
        event.preventDefault()
        moveActive(-1)
        break
      case 'Home':
        event.preventDefault()
        setActiveIndex(0)
        break
      case 'End':
        event.preventDefault()
        setActiveIndex(options.length > 0 ? options.length - 1 : 0)
        break
      case 'Enter':
      case ' ':
        event.preventDefault()
        if (options[active] !== undefined) choose(options[active]!.value)
        break
      case 'Escape':
        event.preventDefault()
        onOpenChange(false)
        break
      case 'Tab':
        onOpenChange(false)
        break
      default:
        break
    }
  }

  const handleTriggerClick = (): void => {
    if (open) {
      onOpenChange(false)
      return
    }
    openAt(selectedIndex >= 0 ? selectedIndex : 0)
  }

  return (
    <span
      ref={rootRef}
      className={className === undefined
        ? 'dsh-ai-usage-selectWrap'
        : `dsh-ai-usage-selectWrap ${className}`}
    >
      <button
        ref={triggerRef}
        type="button"
        id={`${id}-trigger`}
        className="dsh-ai-usage-selectTrigger"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        title={selected?.title}
        onClick={handleTriggerClick}
        onKeyDown={handleTriggerKeyDown}
      >
        <span className="dsh-ai-usage-selectValue">{triggerText}</span>
        {hideCaret
          ? null
          : (
              <svg
                className="dsh-ai-usage-selectCaret"
                width="12"
                height="12"
                viewBox="1 1 14 14"
                fill="none"
                stroke="currentColor"
                strokeWidth="1"
                aria-hidden="true"
                focusable="false"
              >
                <path d="M4 6L7.29289 9.29289C7.68342 9.68342 8.31658 9.68342 8.70711 9.29289L12 6" />
              </svg>
            )}
      </button>
      <div
        className="dsh-ai-usage-selectMenu"
        data-placement={placement}
        data-align={align}
        hidden={!open}
      >
        <div
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          aria-activedescendant={open && options.length > 0 ? `${id}-option-${active}` : undefined}
          className="dsh-ai-usage-selectMenuList"
        >
          {open
            ? options.map((option, index) => {
                const isActive = index === active
                const isSelected = option.value === value
                return (
                  <button
                    key={option.value}
                    ref={(node) => { optionRefs.current[index] = node }}
                    type="button"
                    id={`${id}-option-${index}`}
                    role="option"
                    aria-selected={isSelected}
                    title={option.title}
                    tabIndex={-1}
                    className={`dsh-ai-usage-selectOption${isActive ? ' dsh-ai-usage-selectOptionActive' : ''}`}
                    onClick={() => { choose(option.value) }}
                  >
                    <span className="dsh-ai-usage-selectOptionLabel">{option.label}</span>
                    {isSelected
                      ? <span className="dsh-ai-usage-selectCheck" aria-hidden="true">✓</span>
                      : null}
                  </button>
                )
              })
            : null}
        </div>
      </div>
    </span>
  )
}
