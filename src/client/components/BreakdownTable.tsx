/**
 * Compact breakdown table: one merged model column (model and muted provider,
 * with a small status dot on the far left), right-aligned tabular numbers, and
 * the standard API unit price under the estimated total in the cost column.
 */
import type { PricingStatus, UsageBreakdownRow } from '../../shared/types.ts'
import { formatBreakdownCost } from '../cost-coverage.ts'
import { formatCompactCount, formatTokens, formatUnitPricing } from '../format.ts'
import type { Translate } from '../locales.ts'
import { sortBreakdownRows } from '../table-order.ts'
import { HintBubble } from './HintBubble.tsx'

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

/** Dot tones: green (success), yellow (warn), red (error). */
const STATUS_TONES: Record<PricingStatus, 'success' | 'warn' | 'error'> = {
  matched: 'success',
  free: 'success',
  reference: 'warn',
  'no-price': 'error',
  unmatched: 'error',
}

interface ColHeaderProps {
  /** Concise visible label. */
  short: string
  /** Full accessible meaning. */
  full: string
  numeric?: boolean
}

function colHeader({ short, full, numeric = false }: ColHeaderProps) {
  return (
    <th
      scope="col"
      className={numeric ? 'dsh-ai-usage-num' : undefined}
      aria-label={full}
    >
      {short}
    </th>
  )
}

/**
 * Render the provider/model breakdown panel.
 * @param props - aggregated rows and translator.
 * @returns breakdown panel element.
 */
function isHiddenUnknownRow(row: UsageBreakdownRow): boolean {
  return row.provider === 'unknown'
    && row.model === 'unknown'
    && row.totalTokens === 0
    && row.costUsd === 0
}

export function BreakdownTable({ rows, t }: BreakdownTableProps) {
  // The Host emits an `unknown / unknown` zero-usage placeholder row for a
  // range with nothing to attribute; keep non-zero unknown rows and drop only
  // the fully empty placeholder before sorting and counting displayed rows.
  const visibleRows = rows.filter(row => !isHiddenUnknownRow(row))
  const orderedRows = sortBreakdownRows(visibleRows)
  const hasCacheWrite = orderedRows.some(row => row.cacheWriteTokens > 0)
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
                    {colHeader({ short: t('table.model'), full: t('table.model') })}
                    {colHeader({ short: t('table.short.requests'), full: t('table.requests'), numeric: true })}
                    {colHeader({ short: t('table.short.input'), full: t('table.inputTokens'), numeric: true })}
                    {colHeader({ short: t('table.short.output'), full: t('table.outputTokens'), numeric: true })}
                    {hasCacheWrite
                      ? colHeader({ short: t('table.short.cache'), full: t('table.cacheTokens'), numeric: true })
                      : colHeader({ short: t('table.short.cacheRead'), full: t('table.cacheReadTokens'), numeric: true })}
                    {colHeader({ short: t('table.short.cost'), full: t('table.cost'), numeric: true })}
                  </tr>
                </thead>
                <tbody>
                  {orderedRows.map((row, index) => {
                    const statusText = t(STATUS_KEYS[row.pricingStatus])
                    const hintId = `dsh-ai-usage-status-${index}`
                    const unitPricing = row.unitPricing
                    return (
                      <tr key={`${row.provider}\u0000${row.model}`}>
                        <td className="dsh-ai-usage-tdModel">
                          <span className="dsh-ai-usage-modelCell">
                            {HintBubble({
                              label: statusText,
                              id: hintId,
                              className: 'dsh-ai-usage-statusHint',
                              children: (
                                <span
                                  className="dsh-ai-usage-statusDot"
                                  data-tone={STATUS_TONES[row.pricingStatus]}
                                  role="img"
                                  tabIndex={0}
                                  aria-label={statusText}
                                  aria-describedby={hintId}
                                />
                              ),
                            })}
                            <span className="dsh-ai-usage-modelText">
                              <span className="dsh-ai-usage-modelName">{row.model}</span>
                              <span className="dsh-ai-usage-modelProvider">{row.provider}</span>
                            </span>
                          </span>
                        </td>
                        <td className="dsh-ai-usage-num">{formatCompactCount(row.requests)}</td>
                        <td className="dsh-ai-usage-num">{formatTokens(row.inputTokens)}</td>
                        <td className="dsh-ai-usage-num">{formatTokens(row.outputTokens)}</td>
                        <td className="dsh-ai-usage-num">
                          {hasCacheWrite
                            ? `${formatTokens(row.cacheReadTokens)} / ${formatTokens(row.cacheWriteTokens)}`
                            : formatTokens(row.cacheReadTokens)}
                        </td>
                        <td className="dsh-ai-usage-num dsh-ai-usage-tdCost">
                          <span className="dsh-ai-usage-costValue">{formatBreakdownCost(row)}</span>
                          {unitPricing === undefined
                            ? null
                            : (
                                <span
                                  className="dsh-ai-usage-unitPrice"
                                  aria-label={t('table.unitPricingAria', {
                                    prices: formatUnitPricing(unitPricing),
                                  })}
                                >
                                  {formatUnitPricing(unitPricing)}
                                </span>
                              )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
    </section>
  )
}
