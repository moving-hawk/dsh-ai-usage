/**
 * Four flat summary cards: total tokens with its input/output/cache split,
 * estimated cost with catalog freshness, request count, and cache-hit rate.
 */
import type { UsagePricingMeta, UsageSummary } from '../../shared/types.ts'
import { formatDateTimeLocal, formatInteger, formatPercent, formatTokens, formatUsd } from '../format.ts'
import type { Translate } from '../locales.ts'

export interface SummaryCardsProps {
  summary: UsageSummary
  pricingMeta: UsagePricingMeta
  t: Translate
}

/**
 * Render the aggregate usage cards.
 * @param props - query summary, pricing metadata, translator.
 * @returns summary cards section.
 */
export function SummaryCards({ summary, pricingMeta, t }: SummaryCardsProps) {
  const promptTokens = summary.inputTokens + summary.cacheReadTokens + summary.cacheWriteTokens
  const pricingText = pricingMeta.fetchedAt === null
    ? t('summary.pricingNotFetched')
    : t('summary.pricingUpdated', { time: formatDateTimeLocal(pricingMeta.fetchedAt) })
  const pricingDetail = pricingMeta.modelCount > 0
    ? t('summary.pricingModels', { count: pricingMeta.modelCount })
    : null

  return (
    <section className="dsh-ai-usage-summary" aria-label={t('summary.aria')}>
      <article className="dsh-ai-usage-card">
        <h2 className="dsh-ai-usage-cardLabel">{t('summary.totalTokens')}</h2>
        <p className="dsh-ai-usage-cardValue">{formatTokens(summary.totalTokens)}</p>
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
      </article>

      <article className="dsh-ai-usage-card">
        <h2 className="dsh-ai-usage-cardLabel">{t('summary.cost')}</h2>
        <p className="dsh-ai-usage-cardValue">{formatUsd(summary.costUsd)}</p>
        <p className="dsh-ai-usage-cardMeta">
          {pricingText}
          {pricingDetail === null ? null : ` · ${pricingDetail}`}
        </p>
      </article>

      <article className="dsh-ai-usage-card">
        <h2 className="dsh-ai-usage-cardLabel">{t('summary.requests')}</h2>
        <p className="dsh-ai-usage-cardValue">{formatInteger(summary.requests)}</p>
        <p className="dsh-ai-usage-cardMeta">{t('summary.requestsHint')}</p>
      </article>

      <article className="dsh-ai-usage-card">
        <h2 className="dsh-ai-usage-cardLabel">{t('summary.cacheHitRate')}</h2>
        <p className="dsh-ai-usage-cardValue">{formatPercent(summary.cacheHitRate)}</p>
        <p className="dsh-ai-usage-cardMeta">
          {t('summary.cacheDetail', {
            read: formatTokens(summary.cacheReadTokens),
            prompt: formatTokens(promptTokens),
          })}
        </p>
      </article>
    </section>
  )
}
