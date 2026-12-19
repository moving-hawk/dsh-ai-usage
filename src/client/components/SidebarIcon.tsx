/**
 * Sidebar entry glyph for the AI usage panel. The sidebar owns the button,
 * label, and active state; this component only renders the trend glyph as a
 * direct child so it inherits the row's `currentColor`.
 */

export interface SidebarIconProps {
  /** Edge length requested by the sidebar. */
  size: number
  /** Whether the AI usage panel is the active panel. */
  active: boolean
}

/**
 * Render the usage trend icon at the requested size.
 * @param props - sidebar icon share.
 * @returns a single SVG element.
 */
export function SidebarIcon({ size, active }: SidebarIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={active ? 2 : 1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M3 4v16h18" />
      <path d="M6.5 15.5 10 11l3.2 2.8L19 7.5" />
      <path d="M15.5 7.5H19V11" />
    </svg>
  )
}
