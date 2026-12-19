/**
 * Compact, tappable summary strip. Four equal-width cells (button) show only a
 * short label and primary value; selecting one highlights the whole cell and
 * opens a single shared full-width expansion below. Selecting the active cell
 * again collapses it. The expansion shows token parts for Token, USD parts
 * (or a by-model fallback for old Hosts) for Cost, provider distribution for
 * Requests, and hit/miss/total prompt tokens for Hit rate.
 */
import { useState, type ReactNode } from 'react'
import type { UsageBreakdownRow, UsageSummary } from '../../shared/types.ts'
import { formatBreakdownCost, formatCoverageCost, type CostCoverage } from '../cost-coverage.ts'
import { formatInteger, formatPercent, formatTokens, formatUsd } from '../format.ts'
import type { Translate } from '../locales.ts'
import { cacheSplit, modelCostLines, requestsByProvider } from '../summary-detail.ts'

export type SummaryPanel = 'tokens' | 'cost' | 'requests' | 'cache'

export interface SummaryCardsProps {
  summary: UsageSummary
  breakdown: readonly UsageBreakdownRow[]
  costCoverage: CostCoverage
  t: Translate
}

const EXPANSION_ID = 'dsh-ai-usage-summary-expansion'

interface ExpansionItem {
  label: string
  value: string
  title?: string
}

function expansionGrid(items: readonly ExpansionItem[]) {
  return (
    <dl className="dsh-ai-usage-expansionGrid">
      {items.map(item => (
        <div key={item.label} className="dsh-ai-usage-expansionItem">
          <dt title={item.title ?? item.label}>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * Render the compact usage summary strip.
 * @param props - query summary, breakdown rows, cost coverage, translator.
 * @returns summary strip element.
 */
export function SummaryCards({ summary, breakdown, costCoverage, t }: SummaryCardsProps) {
  const [openPanel, setOpenPanel] = useState<SummaryPanel | null>(null)
  const costNote = costCoverage === 'partial'
    ? t('summary.knownOnly')
    : costCoverage === 'none'
      ? t('summary.costUnknown')
      : null
  const costValue = formatCoverageCost(summary.costUsd, costCoverage)
  const costParts = summary.costParts ?? null
  const split = cacheSplit(summary)
  const providerRows = requestsByProvider(breakdown)

  const cells: Array<{
    key: SummaryPanel
    label: string
    fullLabel: string
    value: string
    note?: string
  }> = [
    { key: 'tokens', label: t('summary.short.tokens'), fullLabel: t('summary.totalTokens'), value: formatTokens(summary.totalTokens) },
    { key: 'cost', label: t('summary.short.cost'), fullLabel: t('summary.cost'), value: costValue, ...(costNote === null ? {} : { note: costNote }) },
    { key: 'requests', label: t('summary.short.requests'), fullLabel: t('summary.requests'), value: formatInteger(summary.requests) },
    { key: 'cache', label: t('summary.short.cacheHitRate'), fullLabel: t('summary.cacheHitRate'), value: formatPercent(summary.cacheHitRate) },
  ]

  let expansion: ReactNode = null
  if (openPanel === 'tokens') {
    expansion = (
      expansionGrid([
        { label: t('summary.input'), value: formatTokens(summary.inputTokens) },
        { label: t('summary.output'), value: formatTokens(summary.outputTokens) },
        { label: t('summary.cacheRead'), value: formatTokens(summary.cacheReadTokens) },
        { label: t('summary.cacheWrite'), value: formatTokens(summary.cacheWriteTokens) },
      ])
    )
  } else if (openPanel === 'cost') {
    if (costCoverage === 'none') {
      expansion = <p className="dsh-ai-usage-expansionNote">{t('summary.costUnknown')}</p>
    } else if (costParts !== null) {
      const parts = costParts
      const costTitle = t('summary.cost')
      expansion = (
        expansionGrid([
          { label: t('summary.input'), value: formatUsd(parts.input), title: `${costTitle} · ${t('summary.input')}` },
          { label: t('summary.output'), value: formatUsd(parts.output), title: `${costTitle} · ${t('summary.output')}` },
          { label: t('summary.cacheRead'), value: formatUsd(parts.cacheRead), title: `${costTitle} · ${t('summary.cacheRead')}` },
          { label: t('summary.cacheWrite'), value: formatUsd(parts.cacheWrite), title: `${costTitle} · ${t('summary.cacheWrite')}` },
        ])
      )
    } else {
      const lines = modelCostLines(breakdown)
      expansion = lines.length === 0
        ? <p className="dsh-ai-usage-expansionNote">{t('summary.noRequests')}</p>
        : (
            <dl className="dsh-ai-usage-expansionList">
              {lines.map(line => (
                <div key={line.key} className="dsh-ai-usage-expansionRow" title={`${line.provider} / ${line.model}`}>
                  <dt>{line.provider} · {line.model}</dt>
                  <dd>{formatBreakdownCost(line)}</dd>
                </div>
              ))}
            </dl>
          )
    }
  } else if (openPanel === 'cache') {
    expansion = (
      expansionGrid([
        { label: t('summary.hit'), value: formatTokens(split.hit), title: t('summary.hitTitle') },
        { label: t('summary.miss'), value: formatTokens(split.miss), title: t('summary.missTitle') },
        { label: t('summary.totalInput'), value: formatTokens(split.total), title: t('summary.totalInputTitle') },
      ])
    )
  } else if (openPanel === 'requests') {
    expansion = providerRows.length === 0
      ? <p className="dsh-ai-usage-expansionNote">{t('summary.noRequests')}</p>
      : (
          <dl className="dsh-ai-usage-expansionList">
            {providerRows.map(row => (
              <div
                key={row.provider}
                className="dsh-ai-usage-expansionRow"
                title={`${row.provider}: ${formatInteger(row.requests)} ${t('summary.requests')}`}
              >
                <dt>{row.provider}</dt>
                <dd>{formatInteger(row.requests)}</dd>
              </div>
            ))}
          </dl>
        )
  }

  const activeFullLabel = openPanel === null
    ? ''
    : cells.find(cell => cell.key === openPanel)?.fullLabel ?? ''

  return (
    <section className="dsh-ai-usage-summary" aria-label={t('summary.aria')}>
      {cells.map(cell => {
        const active = openPanel === cell.key
        const accessibleValue = cell.note === undefined ? cell.value : `${cell.value} · ${cell.note}`
        const accessibleLabel = `${cell.fullLabel}: ${accessibleValue}`
        return (
          <button
            key={cell.key}
            type="button"
            className={`dsh-ai-usage-stat${active ? ' dsh-ai-usage-statActive' : ''}`}
            aria-expanded={active}
            aria-controls={active ? EXPANSION_ID : undefined}
            aria-label={accessibleLabel}
            title={accessibleLabel}
            onClick={() => { setOpenPanel(previous => previous === cell.key ? null : cell.key) }}
          >
            <span className="dsh-ai-usage-statLabel">{cell.label}</span>
            <span className="dsh-ai-usage-statValue">{cell.value}</span>
            {cell.note === undefined ? null : <span className="dsh-ai-usage-statNote">{cell.note}</span>}
          </button>
        )
      })}
      {openPanel === null
        ? null
        : (
            <div
              id={EXPANSION_ID}
              className="dsh-ai-usage-summaryExpansion"
              role="region"
              aria-label={activeFullLabel}
            >
              {expansion}
            </div>
          )}
    </section>
  )
}
