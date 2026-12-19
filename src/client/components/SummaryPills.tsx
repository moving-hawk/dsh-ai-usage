/**
 * Two compact summary pills for the toolbar. The tokens pill shows total
 * tokens plus cache-hit rate; the cost pill shows estimated cost plus request
 * count. Each opens an anchored popover with its own breakdown, and only one
 * popover can be open at a time (toggle, outside click, or Escape closes it).
 */
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { UsageSummary } from '../../shared/types.ts'
import { formatCoverageCost, type CostCoverage } from '../cost-coverage.ts'
import { formatCompactCount, formatPercent, formatTokens, formatUsd } from '../format.ts'
import type { Translate } from '../locales.ts'

export const TOKENS_POPOVER_ID = 'dsh-ai-usage-tokens-popover'
export const COST_POPOVER_ID = 'dsh-ai-usage-cost-popover'

type OpenPill = 'tokens' | 'cost' | null

export interface SummaryPillsProps {
  summary: UsageSummary
  costCoverage: CostCoverage
  t: Translate
}

interface PopoverRowProps {
  label: string
  value: string
}

function popoverRow({ label, value }: PopoverRowProps) {
  return (
    <div className="dsh-ai-usage-popoverRow">
      <span className="dsh-ai-usage-popoverLabel">{label}</span>
      <span className="dsh-ai-usage-popoverValue">{value}</span>
    </div>
  )
}

const tokenIcon = () => (
  <svg
    className="dsh-ai-usage-pillIcon"
    width="14"
    height="14"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <ellipse cx="8" cy="3.5" rx="4.5" ry="1.8" />
    <path d="M3.5 3.5v9c0 1 2.01 1.8 4.5 1.8s4.5-.8 4.5-1.8v-9" />
    <path d="M3.5 8c0 1 2.01 1.8 4.5 1.8s4.5-.8 4.5-1.8" />
  </svg>
)

const costIcon = () => (
  <svg
    className="dsh-ai-usage-pillIcon"
    width="14"
    height="14"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <circle cx="8" cy="8" r="5.25" />
    <circle cx="8" cy="8" r="1" fill="currentColor" stroke="none" />
  </svg>
)

/**
 * Render the compact summary pills and their mutually exclusive popovers.
 * @param props - query summary, cost coverage, translator.
 * @returns summary pills element.
 */
export function SummaryPills({ summary, costCoverage, t }: SummaryPillsProps) {
  const [open, setOpen] = useState<OpenPill>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open === null || typeof document === 'undefined') return
    const handlePointerDown = (event: Event): void => {
      const root = rootRef.current
      if (root !== null && root.contains(event.target as Node)) return
      setOpen(null)
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(null)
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
  }, [open])

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'Escape') return
    if (open === null) return
    event.stopPropagation()
    setOpen(null)
  }

  const toggle = (pill: Exclude<OpenPill, null>): void => {
    setOpen(previous => previous === pill ? null : pill)
  }

  const hitRateText = formatPercent(summary.cacheHitRate)
  const totalTokensText = formatTokens(summary.totalTokens)
  const costText = formatCoverageCost(summary.costUsd, costCoverage)
  const requestsText = formatCompactCount(summary.requests)

  const tokenPillText = t('summary.pill.tokens', { tokens: totalTokensText, rate: hitRateText })
  const costPillText = t('summary.pill.cost', { cost: costText, requests: requestsText })
  const tokenPillAria = t('summary.pill.tokensAria', { tokens: totalTokensText, rate: hitRateText })
  const costPillAria = t('summary.pill.costAria', { cost: costText, requests: requestsText })

  const costParts = summary.costParts
  const showCostWrite = costParts !== undefined && costParts.cacheWrite > 0

  return (
    <div
      ref={rootRef}
      className="dsh-ai-usage-pills"
      onKeyDown={handleKeyDown}
    >
      <span className="dsh-ai-usage-pillWrap">
        <button
          type="button"
          className={`dsh-ai-usage-pill dsh-ai-usage-pillTokens${open === 'tokens' ? ' dsh-ai-usage-pillOpen' : ''}`}
          aria-expanded={open === 'tokens'}
          aria-controls={TOKENS_POPOVER_ID}
          aria-haspopup="dialog"
          aria-label={tokenPillAria}
          onClick={() => { toggle('tokens') }}
        >
          {tokenIcon()}
          <span className="dsh-ai-usage-pillText">{tokenPillText}</span>
        </button>
        <div
          id={TOKENS_POPOVER_ID}
          role="dialog"
          aria-label={t('summary.tokensTitle')}
          className="dsh-ai-usage-popover dsh-ai-usage-popoverTokens"
          hidden={open !== 'tokens'}
        >
          {open === 'tokens'
            ? (
                <>
                  <div className="dsh-ai-usage-popoverHead">
                    <span className="dsh-ai-usage-popoverTitle">{t('summary.tokensTitle')}</span>
                    <span className="dsh-ai-usage-popoverTotal">{formatTokens(summary.totalTokens)}</span>
                  </div>
                  <div className="dsh-ai-usage-popoverDivider" aria-hidden="true" />
                  {popoverRow({ label: t('summary.cacheHit'), value: hitRateText })}
                  {popoverRow({ label: t('summary.uncachedInput'), value: formatTokens(summary.inputTokens) })}
                  {popoverRow({ label: t('summary.cacheRead'), value: formatTokens(summary.cacheReadTokens) })}
                  {popoverRow({ label: t('summary.output'), value: formatTokens(summary.outputTokens) })}
                  {summary.cacheWriteTokens > 0
                    ? popoverRow({ label: t('summary.cacheWrite'), value: formatTokens(summary.cacheWriteTokens) })
                    : null}
                </>
              )
            : null}
        </div>
      </span>

      <span className="dsh-ai-usage-pillWrap">
        <button
          type="button"
          className={`dsh-ai-usage-pill dsh-ai-usage-pillCost${open === 'cost' ? ' dsh-ai-usage-pillOpen' : ''}`}
          aria-expanded={open === 'cost'}
          aria-controls={COST_POPOVER_ID}
          aria-haspopup="dialog"
          aria-label={costPillAria}
          onClick={() => { toggle('cost') }}
        >
          {costIcon()}
          <span className="dsh-ai-usage-pillText">{costPillText}</span>
        </button>
        <div
          id={COST_POPOVER_ID}
          role="dialog"
          aria-label={t('summary.cost')}
          className="dsh-ai-usage-popover dsh-ai-usage-popoverCost"
          hidden={open !== 'cost'}
        >
          {open === 'cost'
            ? (
                <>
                  <div className="dsh-ai-usage-popoverHead">
                    <span className="dsh-ai-usage-popoverTitle">{t('summary.cost')}</span>
                    <span className="dsh-ai-usage-popoverTotal">{costText}</span>
                  </div>
                  <div className="dsh-ai-usage-popoverDivider" aria-hidden="true" />
                  {costParts === undefined
                    ? null
                    : (
                        <>
                          {popoverRow({ label: t('summary.input'), value: formatUsd(costParts.input) })}
                          {popoverRow({ label: t('summary.output'), value: formatUsd(costParts.output) })}
                          {popoverRow({ label: t('summary.cacheRead'), value: formatUsd(costParts.cacheRead) })}
                          {showCostWrite
                            ? popoverRow({ label: t('summary.cacheWrite'), value: formatUsd(costParts.cacheWrite) })
                            : null}
                        </>
                      )}
                  {popoverRow({ label: t('summary.requests'), value: requestsText })}
                </>
              )
            : null}
        </div>
      </span>
    </div>
  )
}
