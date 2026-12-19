/**
 * Flat breakdown table by provider and model, with right-aligned tabular
 * numbers and a localized pricing-status badge per row.
 */
import type { PricingStatus, UsageBreakdownRow } from '../../shared/types.ts'
import { formatBreakdownCost } from '../cost-coverage.ts'
import { formatInteger, formatTokens } from '../format.ts'
import type { Translate } from '../locales.ts'
import { sortBreakdownRows } from '../table-order.ts'

export interface BreakdownTableProps {
  rows: readonly UsageBreakdownRow[]
  t: Translate
}

const STATUS_KEYS: Record<PricingStatus, string> = {
  matched: 'table.statusValue.matched',
  reference: 'table.statusValue.reference',
  free: 'table.statusValue.free',
  'no-price': 'table.statusValue.noPrice',
  unmatched: 'table.statusValue.unmatched',
}

const STATUS_TONES: Record<PricingStatus, string> = {
  matched: 'success',
  reference: 'warn',
  free: 'business',
  'no-price': 'neutral',
  unmatched: 'error',
}

/**
 * Render the provider/model breakdown panel.
 * @param props - aggregated rows and translator.
 * @returns breakdown panel element.
 */
export function BreakdownTable({ rows, t }: BreakdownTableProps) {
  const orderedRows = sortBreakdownRows(rows)
  return (
    <section className="dsh-ai-usage-panel dsh-ai-usage-tablePanel">
      <div className="dsh-ai-usage-panelHead">
        <h2 className="dsh-ai-usage-panelTitle">{t('table.title')}</h2>
        <span className="dsh-ai-usage-panelMeta">{t('table.rowCount', { count: orderedRows.length })}</span>
      </div>
      {orderedRows.length === 0
        ? <div className="dsh-ai-usage-empty">{t('table.empty')}</div>
        : (
            <div className="dsh-ai-usage-tableWrap">
              <table className="dsh-ai-usage-table">
                <thead>
                  <tr>
                    <th scope="col">{t('table.provider')}</th>
                    <th scope="col">{t('table.model')}</th>
                    <th scope="col" className="dsh-ai-usage-num">{t('table.requests')}</th>
                    <th scope="col" className="dsh-ai-usage-num">{t('table.inputTokens')}</th>
                    <th scope="col" className="dsh-ai-usage-num">{t('table.outputTokens')}</th>
                    <th scope="col" className="dsh-ai-usage-num">{t('table.cacheTokens')}</th>
                    <th scope="col" className="dsh-ai-usage-num">{t('table.cost')}</th>
                    <th scope="col">{t('table.status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {orderedRows.map(row => (
                    <tr key={`${row.provider}\u0000${row.model}`}>
                      <td className="dsh-ai-usage-tdName">{row.provider}</td>
                      <td className="dsh-ai-usage-tdModel">{row.model}</td>
                      <td className="dsh-ai-usage-num">{formatInteger(row.requests)}</td>
                      <td className="dsh-ai-usage-num">{formatTokens(row.inputTokens)}</td>
                      <td className="dsh-ai-usage-num">{formatTokens(row.outputTokens)}</td>
                      <td className="dsh-ai-usage-num">
                        {formatTokens(row.cacheReadTokens)} / {formatTokens(row.cacheWriteTokens)}
                      </td>
                      <td className="dsh-ai-usage-num">{formatBreakdownCost(row)}</td>
                      <td>
                        <span
                          className="dsh-ai-usage-badge"
                          data-tone={STATUS_TONES[row.pricingStatus]}
                          title={row.matchedProviderId !== undefined && row.matchedModelId !== undefined
                            ? `${row.matchedProviderId} / ${row.matchedModelId}`
                            : undefined}
                        >
                          {t(STATUS_KEYS[row.pricingStatus])}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
    </section>
  )
}
