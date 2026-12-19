/**
 * Compact breakdown table: one merged model column (model and muted provider,
 * with a small status dot on the far left), right-aligned tabular numbers where
 * every token column stacks its USD cost share underneath, and a final total
 * column. The standard API unit price lives in the status dot's hint bubble so
 * it stays available without taking table width.
 */
import { useState } from 'react'
import type { PricingStatus, UsageBreakdownRow } from '../../shared/types.ts'
import { formatBreakdownCost, isUnknownPricingStatus } from '../cost-coverage.ts'
import { formatCompactCount, formatTokens, formatUnitPricing, formatUsd } from '../format.ts'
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

function SearchIcon() {
  return (
    <span className="dsh-ai-usage-tableSearchIcon" aria-hidden="true">
      <svg
        width="13"
        height="13"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        aria-hidden="true"
        focusable="false"
      >
        <circle cx="7" cy="7" r="4.25" />
        <path d="M10.25 10.25 13.5 13.5" />
      </svg>
    </span>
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

function rowCostPart(
  row: UsageBreakdownRow,
  part: 'input' | 'output' | 'cacheRead',
): string {
  if (row.costParts === undefined || isUnknownPricingStatus(row.pricingStatus)) return '—'
  if (part === 'cacheRead') return formatUsd(row.costParts.cacheRead + row.costParts.cacheWrite)
  return formatUsd(row.costParts[part])
}

function metricCell(main: string, sub: string) {
  return (
    <>
      <span className="dsh-ai-usage-cellMain">{main}</span>
      <span className="dsh-ai-usage-cellSub">{sub}</span>
    </>
  )
}

export function BreakdownTable({ rows, t }: BreakdownTableProps) {
  // The Host emits an `unknown / unknown` zero-usage placeholder row for a
  // range with nothing to attribute; keep non-zero unknown rows and drop only
  // the fully empty placeholder before sorting and counting displayed rows.
  const [query, setQuery] = useState('')
  const visibleRows = rows.filter(row => !isHiddenUnknownRow(row))
  const orderedRows = sortBreakdownRows(visibleRows)
  const keyword = query.trim().toLowerCase()
  const filteredRows = keyword === ''
    ? orderedRows
    : orderedRows.filter(row => (
        row.model.toLowerCase().includes(keyword)
        || row.provider.toLowerCase().includes(keyword)
      ))
  const hasCacheWrite = filteredRows.some(row => row.cacheWriteTokens > 0)
  return (
    <section className="dsh-ai-usage-panel dsh-ai-usage-tablePanel">
      {orderedRows.length === 0
        ? <div className="dsh-ai-usage-empty">{t('table.empty')}</div>
        : (
            <>
              {filteredRows.length === 0
                ? (
                    <div className="dsh-ai-usage-empty dsh-ai-usage-tableEmpty">
                      {t('table.noMatch')}
                    </div>
                  )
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
                            {colHeader({ short: t('table.short.total'), full: t('table.total'), numeric: true })}
                          </tr>
                        </thead>
                        <tbody>
                          {filteredRows.map((row, index) => {
                            const statusText = t(STATUS_KEYS[row.pricingStatus])
                            const hintId = `dsh-ai-usage-status-${index}`
                            const unitPricing = row.unitPricing
                            const statusHint = unitPricing === undefined
                              ? statusText
                              : `${statusText}\n${t('table.unitPricingLine', {
                                  prices: formatUnitPricing(unitPricing),
                                })}`
                            return (
                              <tr key={`${row.provider}\u0000${row.model}`}>
                                <td className="dsh-ai-usage-tdModel">
                                  <span className="dsh-ai-usage-modelCell">
                                    {HintBubble({
                                      label: statusHint,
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
                                <td className="dsh-ai-usage-num">
                                  {metricCell(formatTokens(row.inputTokens), rowCostPart(row, 'input'))}
                                </td>
                                <td className="dsh-ai-usage-num">
                                  {metricCell(formatTokens(row.outputTokens), rowCostPart(row, 'output'))}
                                </td>
                                <td className="dsh-ai-usage-num">
                                  {metricCell(
                                    hasCacheWrite
                                      ? `${formatTokens(row.cacheReadTokens)} / ${formatTokens(row.cacheWriteTokens)}`
                                      : formatTokens(row.cacheReadTokens),
                                    rowCostPart(row, 'cacheRead'),
                                  )}
                                </td>
                                <td className="dsh-ai-usage-num dsh-ai-usage-tdTotal">
                                  {metricCell(formatTokens(row.totalTokens), formatBreakdownCost(row))}
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
              <div className="dsh-ai-usage-tableSearch">
                <div className="dsh-ai-usage-tableSearchField">
                  {SearchIcon()}
                  <input
                    type="text"
                    className="dsh-ai-usage-tableSearchInput"
                    value={query}
                    placeholder={t('table.filterPlaceholder')}
                    aria-label={t('table.filterPlaceholder')}
                    onChange={(event) => { setQuery(event.target.value) }}
                  />
                  {query === ''
                    ? null
                    : (
                        <button
                          type="button"
                          className="dsh-ai-usage-tableSearchClear"
                          aria-label={t('table.clearFilter')}
                          onClick={() => { setQuery('') }}
                        >
                          ×
                        </button>
                      )}
                </div>
              </div>
            </>
          )}
    </section>
  )
}
