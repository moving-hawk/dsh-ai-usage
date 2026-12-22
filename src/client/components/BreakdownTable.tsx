/**
 * Compact breakdown table: one merged model column (model and muted provider,
 * with a small status dot on the far left), right-aligned tabular numbers where
 * every token column stacks its USD cost share underneath, and a final total
 * column. The standard API unit price lives in the status dot's hint bubble so
 * it stays available without taking table width.
 */
import { useState } from 'react'
import type { PricingStatus, UsageBreakdownRow } from '../../shared/types.ts'
import {
  buildBreakdownRows,
  filterBreakdownRows,
  formatCacheHitRate,
  type BreakdownGroupBy,
  type BreakdownGroupRow,
} from '../breakdown-group.ts'
import { formatCompactCount, formatTokens, formatUnitPricing, formatUsd } from '../format.ts'
import type { Translate } from '../locales.ts'
import { HintBubble } from './HintBubble.tsx'
import { SelectMenu } from './SelectMenu.tsx'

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

const GROUP_MENU_ID = 'dsh-ai-usage-table-group'
const GROUP_BY_VALUES: readonly BreakdownGroupBy[] = ['none', 'model', 'provider']
const PRICING_STATUS_ORDER: readonly PricingStatus[] = [
  'matched',
  'reference',
  'free',
  'no-price',
  'unmatched',
]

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

function rowCostPart(
  row: BreakdownGroupRow,
  part: 'input' | 'output' | 'cacheRead',
): string {
  if (row.costParts === undefined || !row.costKnown) return '—'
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

function pricingSummary(row: BreakdownGroupRow, t: Translate): string {
  return PRICING_STATUS_ORDER
    .filter(status => row.pricingCounts[status] > 0)
    .map(status => `${t(STATUS_KEYS[status])} ${row.pricingCounts[status]}`)
    .join(' · ')
}

function groupHint(row: BreakdownGroupRow, groupBy: 'model' | 'provider', t: Translate): string {
  const membersLine = groupBy === 'model'
    ? t('table.group.providers', { list: row.providers.join(', ') })
    : t('table.group.models', { list: row.models.join(', ') })
  return `${pricingSummary(row, t)}\n${membersLine}`
}

function primaryName(row: BreakdownGroupRow, groupBy: BreakdownGroupBy): string {
  return groupBy === 'provider' ? row.provider : row.model
}

function secondaryName(
  row: BreakdownGroupRow,
  groupBy: BreakdownGroupBy,
  t: Translate,
): string {
  if (groupBy === 'none') return row.provider
  if (groupBy === 'model') {
    return row.providers.length === 1
      ? row.providers[0]!
      : t('table.group.providerCount', { count: row.providers.length })
  }
  return row.models.length === 1
    ? row.models[0]!
    : t('table.group.modelCount', { count: row.models.length })
}

/**
 * Render the provider/model breakdown panel.
 * @param props - aggregated rows and translator.
 * @returns breakdown panel element.
 */
export function BreakdownTable({ rows, t }: BreakdownTableProps) {
  // The Host emits an `unknown / unknown` zero-usage placeholder row for a
  // range with nothing to attribute; keep non-zero unknown rows and drop only
  // the fully empty placeholder before sorting and counting displayed rows.
  const [query, setQuery] = useState('')
  const [groupBy, setGroupBy] = useState<BreakdownGroupBy>('none')
  const [groupMenuOpen, setGroupMenuOpen] = useState(false)
  const orderedRows = buildBreakdownRows(rows, groupBy)
  const filteredRows = filterBreakdownRows(orderedRows, query)
  const hasCacheWrite = filteredRows.some(row => row.cacheWriteTokens > 0)
  const firstColumn = groupBy === 'provider'
    ? t('table.group.providerHeader')
    : t('table.model')
  const groupChoices = GROUP_BY_VALUES.map(value => ({
    value,
    label: t(`table.groupBy.${value}`),
  }))
  return (
    <section
      className={`dsh-ai-usage-panel dsh-ai-usage-tablePanel${groupMenuOpen ? ' dsh-ai-usage-menuOpen' : ''}`}
    >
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
                            {colHeader({ short: firstColumn, full: firstColumn })}
                            {colHeader({ short: t('table.short.requests'), full: t('table.requests'), numeric: true })}
                            {colHeader({ short: t('table.short.input'), full: t('table.inputTokens'), numeric: true })}
                            {colHeader({ short: t('table.short.output'), full: t('table.outputTokens'), numeric: true })}
                            {hasCacheWrite
                              ? colHeader({ short: t('table.short.cache'), full: t('table.cacheTokens'), numeric: true })
                              : colHeader({ short: t('table.short.cacheRead'), full: t('table.cacheReadTokens'), numeric: true })}
                            {colHeader({ short: t('table.short.cacheRate'), full: t('table.cacheHitRate'), numeric: true })}
                            {colHeader({ short: t('table.short.total'), full: t('table.total'), numeric: true })}
                          </tr>
                        </thead>
                        <tbody>
                          {filteredRows.map((row, index) => {
                            const statusText = t(STATUS_KEYS[row.pricingStatus])
                            const hintId = `dsh-ai-usage-status-${index}`
                            const unitPricing = row.unitPricing
                            const statusHint = groupBy === 'none'
                              ? unitPricing === undefined
                                ? statusText
                                : `${statusText}\n${t('table.unitPricingLine', {
                                    prices: formatUnitPricing(unitPricing),
                                  })}`
                              : groupHint(row, groupBy, t)
                            return (
                              <tr key={`${groupBy}:${row.provider}\u0000${row.model}`}>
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
                                      <span className="dsh-ai-usage-modelName">{primaryName(row, groupBy)}</span>
                                      <span className="dsh-ai-usage-modelProvider">{secondaryName(row, groupBy, t)}</span>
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
                                <td className="dsh-ai-usage-num">{formatCacheHitRate(row)}</td>
                                <td className="dsh-ai-usage-num dsh-ai-usage-tdTotal">
                                  {metricCell(
                                    formatTokens(row.totalTokens),
                                    row.costKnown ? formatUsd(row.costUsd) : '—',
                                  )}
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
                <SelectMenu
                  id={GROUP_MENU_ID}
                  ariaLabel={t('table.groupByLabel')}
                  value={groupBy}
                  options={groupChoices}
                  onChange={(next) => { setGroupBy(next as BreakdownGroupBy) }}
                  open={groupMenuOpen}
                  onOpenChange={setGroupMenuOpen}
                  placement="up"
                  align="right"
                  className="dsh-ai-usage-tableGroupMenu"
                />
              </div>
            </>
          )}
    </section>
  )
}
