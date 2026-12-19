/**
 * Lightweight hover/focus hint bubble in the Host's compact pill style.
 *
 * The trigger stays fully keyboard accessible; the bubble is a real tooltip
 * element referenced by `aria-describedby` and revealed by CSS on hover or
 * keyboard focus-visible. No native `title` attribute is used anywhere.
 */
import type { ReactNode } from 'react'

export type HintBubblePlacement = 'top' | 'bottom'

export interface HintBubbleProps {
  /** Text shown inside the hint bubble. */
  label: string
  /** Element that triggers the bubble. */
  children: ReactNode
  /** Preferred side of the trigger for the bubble. */
  placement?: HintBubblePlacement
  /** Id of the bubble element, referenced by the trigger's aria-describedby. */
  id: string
  /** Optional extra class on the inline wrapper. */
  className?: string
}

/**
 * Render a trigger with a tooltip bubble anchored beside it.
 * @param props - bubble text, trigger, placement, id, and optional wrapper class.
 * @returns inline wrapper element.
 */
export function HintBubble({ label, children, placement = 'top', id, className }: HintBubbleProps) {
  const placementClass = placement === 'bottom'
    ? 'dsh-ai-usage-hintBubbleBottom'
    : 'dsh-ai-usage-hintBubbleTop'
  return (
    <span className={className === undefined ? 'dsh-ai-usage-hint' : `dsh-ai-usage-hint ${className}`}>
      {children}
      <span
        id={id}
        role="tooltip"
        className={`dsh-ai-usage-hintBubble ${placementClass}`}
      >
        {label}
      </span>
    </span>
  )
}
