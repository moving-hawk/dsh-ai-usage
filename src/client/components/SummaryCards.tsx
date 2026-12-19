/**
 * Compact summary strip: one flat bordered row with four equal columns
 * separated by thin vertical rules. Only labels and primary values are shown
 * by default; token breakdown and cache ratio live in an expandable Details
 * disclosure on the Total Token column. Partial/unknown cost coverage stays
 * visible next to the cost value.
 */
import type { UsageSummary } from '../../shared/types.ts'
import { formatCoverageCost, type CostCoverage } from '../cost-coverage.ts'
import { formatInteger, formatPercent, formatTokens } from '../format.ts'
import type { Translate } from '../locales.ts'

export interface SummaryCardsProps {
  summary: UsageSummary
  costCoverage: CostCoverage
  t: Translate
}

/**
 * Render the compact usage summary strip.
 * @param props - query summary, cost coverage, translator.
 * @returns summary strip element.
 */
export function SummaryCards({ summary, costCoverage, t }: SummaryCardsProps) {
  const promptTokens = summary.inputTokens + summary.cacheReadTokens + summary.cacheWriteTokens
  const costNote = costCoverage === 'partial'
    ? t('summary.knownOnly')
    : costCoverage === 'none'
      ? t('summary.costUnknown')
      : null

  return (
    <section className="dsh-ai-usage-summary" aria-label={t('summary.aria')}>
      <div className="dsh-ai-usage-stat">
        <span className="dsh-ai-usage-statLabel">{t('summary.totalTokens')}</span>
        <span className="dsh-ai-usage-statValue">{formatTokens(summary.totalTokens)}</span>
        <details className="dsh-ai-usage-statDetails">
          <summary className="dsh-ai-usage-detailsSummary">{t('summary.details')}</summary>
          <dl className="dsh-ai-usage-split">
            <div className="dsh-ai-usage-splitItem">
              <dt>{t('summary.input')}</dt>
              <dd>{formatTokens(summary.inputTokens)}</dd>
            </div>
            <div className="dsh-ai-usage-splitItem">
              <dt>{t('summary.output')}</dt>
              <dd>{formatTokens(summary.outputTokens)}</dd>
            </div>
            <div className="dsh-ai-usage-splitItem">
              <dt>{t('summary.cacheRead')}</dt>
              <dd>{formatTokens(summary.cacheReadTokens)}</dd>
            </div>
            <div className="dsh-ai-usage-splitItem">
              <dt>{t('summary.cacheWrite')}</dt>
              <dd>{formatTokens(summary.cacheWriteTokens)}</dd>
            </div>
          </dl>
          <p className="dsh-ai-usage-statMeta">
            {t('summary.cacheDetail', {
              read: formatTokens(summary.cacheReadTokens),
              prompt: formatTokens(promptTokens),
            })}
          </p>
        </details>
      </div>

      <div className="dsh-ai-usage-stat">
        <span className="dsh-ai-usage-statLabel">{t('summary.cost')}</span>
        <span className="dsh-ai-usage-statValueRow">
          <span className="dsh-ai-usage-statValue">
            {formatCoverageCost(summary.costUsd, costCoverage)}
          </span>
          {costNote === null ? null : <span className="dsh-ai-usage-statNote">{costNote}</span>}
        </span>
      </div>

      <div className="dsh-ai-usage-stat">
        <span className="dsh-ai-usage-statLabel">{t('summary.requests')}</span>
        <span className="dsh-ai-usage-statValue">{formatInteger(summary.requests)}</span>
      </div>

      <div className="dsh-ai-usage-stat">
        <span className="dsh-ai-usage-statLabel">{t('summary.cacheHitRate')}</span>
        <span className="dsh-ai-usage-statValue">{formatPercent(summary.cacheHitRate)}</span>
      </div>
    </section>
  )
}
