/**
 * Compact tappable summary strip. Four equal-height cells show a short label
 * and primary value. Token, Cost (when Host supplies `summary.costParts` and
 * the range has known pricing), and Hit rate swap their own cell contents in
 * place and can be compared simultaneously; tapping again restores them.
 * Requests is a static value. No expansion row, overlay, or native title is
 * added, so the strip height never changes and never pushes the chart.
 */
import { useEffect, useState } from 'react'
import type { UsageSummary } from '../../shared/types.ts'
import { formatCoverageCost, type CostCoverage } from '../cost-coverage.ts'
import { formatInteger, formatPercent, formatTokens, formatUsd } from '../format.ts'
import type { Translate } from '../locales.ts'
import { cacheSplit } from '../summary-detail.ts'

export interface SummaryCardsProps {
  summary: UsageSummary
  costCoverage: CostCoverage
  t: Translate
}

interface StatPair {
  label: string
  value: string
}

function statParts(items: readonly StatPair[]) {
  return (
    <span className="dsh-ai-usage-statParts">
      {items.map(item => (
        <span key={item.label} className="dsh-ai-usage-statPart">
          <span className="dsh-ai-usage-statPartLabel">{item.label}</span>
          <span className="dsh-ai-usage-statPartValue">{item.value}</span>
        </span>
      ))}
    </span>
  )
}

function statRows(items: readonly StatPair[]) {
  return (
    <span className="dsh-ai-usage-statRows">
      {items.map(item => (
        <span key={item.label} className="dsh-ai-usage-statRow">
          <span className="dsh-ai-usage-statRowLabel">{item.label}</span>
          <span className="dsh-ai-usage-statRowValue">{item.value}</span>
        </span>
      ))}
    </span>
  )
}

function defaultCell(label: string, value: string) {
  return (
    <>
      <span className="dsh-ai-usage-statLabel">{label}</span>
      <span className="dsh-ai-usage-statValue">{value}</span>
    </>
  )
}

/**
 * Render the compact usage summary strip.
 * @param props - query summary, cost coverage, translator.
 * @returns summary strip element.
 */
export function SummaryCards({ summary, costCoverage, t }: SummaryCardsProps) {
  const [tokensPressed, setTokensPressed] = useState(false)
  const [costPressed, setCostPressed] = useState(false)
  const [hitRatePressed, setHitRatePressed] = useState(false)

  const costParts = summary.costParts ?? null
  const costInteractive = costParts !== null && costCoverage !== 'none'
  useEffect(() => {
    if (!costInteractive) setCostPressed(false)
  }, [costInteractive])
  const costExpanded = costInteractive && costPressed

  const totalTokens = formatTokens(summary.totalTokens)
  const inputTokens = formatTokens(summary.inputTokens)
  const outputTokens = formatTokens(summary.outputTokens)
  const cacheReadTokens = formatTokens(summary.cacheReadTokens)
  const cacheWriteTokens = formatTokens(summary.cacheWriteTokens)
  const costValue = formatCoverageCost(summary.costUsd, costCoverage)
  const requestsValue = formatInteger(summary.requests)
  const hitRateValue = formatPercent(summary.cacheHitRate)
  const split = cacheSplit(summary)
  const hitValue = formatTokens(split.hit)
  const missValue = formatTokens(split.miss)

  const tokenParts: StatPair[] = [
    { label: t('summary.input'), value: inputTokens },
    { label: t('summary.output'), value: outputTokens },
    { label: t('summary.read'), value: cacheReadTokens },
    { label: t('summary.write'), value: cacheWriteTokens },
  ]
  const costPartsItems: StatPair[] = costParts === null
    ? []
    : [
        { label: t('summary.input'), value: formatUsd(costParts.input) },
        { label: t('summary.output'), value: formatUsd(costParts.output) },
        { label: t('summary.read'), value: formatUsd(costParts.cacheRead) },
        { label: t('summary.write'), value: formatUsd(costParts.cacheWrite) },
      ]
  const hitRateRows: StatPair[] = [
    { label: t('summary.hit'), value: hitValue },
    { label: t('summary.miss'), value: missValue },
  ]

  const tokensAria = tokensPressed
    ? `${t('summary.totalTokens')}: ${t('summary.input')} ${inputTokens}, ${t('summary.output')} ${outputTokens}, ${t('summary.cacheRead')} ${cacheReadTokens}, ${t('summary.cacheWrite')} ${cacheWriteTokens}`
    : `${t('summary.totalTokens')}: ${totalTokens}`
  const costAria = costExpanded && costParts !== null
    ? `${t('summary.cost')}: ${t('summary.input')} ${formatUsd(costParts.input)}, ${t('summary.output')} ${formatUsd(costParts.output)}, ${t('summary.cacheRead')} ${formatUsd(costParts.cacheRead)}, ${t('summary.cacheWrite')} ${formatUsd(costParts.cacheWrite)}`
    : `${t('summary.cost')}: ${costValue}`
  const hitRateAria = hitRatePressed
    ? `${t('summary.cacheHitRate')}: ${t('summary.hit')} ${hitValue}, ${t('summary.miss')} ${missValue}`
    : `${t('summary.cacheHitRate')}: ${hitRateValue}`

  return (
    <section className="dsh-ai-usage-summary" aria-label={t('summary.aria')}>
      <button
        type="button"
        className="dsh-ai-usage-stat dsh-ai-usage-statInteractive"
        aria-pressed={tokensPressed}
        aria-label={tokensAria}
        onClick={() => { setTokensPressed(previous => !previous) }}
      >
        {tokensPressed ? statParts(tokenParts) : defaultCell(t('summary.short.tokens'), totalTokens)}
      </button>

      {costInteractive
        ? (
            <button
              type="button"
              className="dsh-ai-usage-stat dsh-ai-usage-statInteractive"
              aria-pressed={costExpanded}
              aria-label={costAria}
              onClick={() => { setCostPressed(previous => !previous) }}
            >
              {costExpanded ? statParts(costPartsItems) : defaultCell(t('summary.short.cost'), costValue)}
            </button>
          )
        : (
            <div className="dsh-ai-usage-stat dsh-ai-usage-statStatic">
              {defaultCell(t('summary.short.cost'), costValue)}
            </div>
          )}

      <div className="dsh-ai-usage-stat dsh-ai-usage-statStatic">
        {defaultCell(t('summary.short.requests'), requestsValue)}
      </div>

      <button
        type="button"
        className="dsh-ai-usage-stat dsh-ai-usage-statInteractive"
        aria-pressed={hitRatePressed}
        aria-label={hitRateAria}
        onClick={() => { setHitRatePressed(previous => !previous) }}
      >
        {hitRatePressed ? statRows(hitRateRows) : defaultCell(t('summary.short.cacheHitRate'), hitRateValue)}
      </button>
    </section>
  )
}
