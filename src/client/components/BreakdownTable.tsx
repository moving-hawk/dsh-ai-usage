/**
 * Compact breakdown table: one merged model column (model and muted provider,
 * with a small status dot on the far left), right-aligned tabular numbers where
 * every token column stacks its USD cost share underneath, and a final total
 * column. The standard API unit price lives in the status dot's hint bubble so
 * it stays available without taking table width.
 */
import { useEffect, useState } from 'react'
import type { PricingStatus, UsageBreakdownRow } from '../../shared/types.ts'
import {
  buildBreakdownRows,
  filterBreakdownRows,
  formatCacheHitRate,
  type BreakdownGroupBy,
  type BreakdownGroupRow,
} from '../breakdown-group.ts'
import type { ChartMetric } from '../chart-scale.ts'
import { formatCompactCount, formatTokens, formatUnitPricing, formatUsd } from '../format.ts'
import type { Translate } from '../locales.ts'
import { modelDisplayName } from '../model-display.ts'
import { loadUiPrefs, saveUiPrefs } from '../persisted-state.ts'
import {
  nextBreakdownSort,
  type BreakdownSortColumn,
  type BreakdownSortState,
} from '../table-order.ts'
import { HintBubble } from './HintBubble.tsx'
import { SelectMenu } from './SelectMenu.tsx'

export interface BreakdownTableProps {
  rows: readonly UsageBreakdownRow[]
  t: Translate
  /** Active chart metric; swaps the main/sub lines of double-value columns. */
  metric?: ChartMetric
  /** Controlled grouping mode shared with the chart; omitted keeps local state. */
  groupBy?: BreakdownGroupBy
  /** Change handler for the controlled grouping mode. */
  onGroupByChange?: (groupBy: BreakdownGroupBy) => void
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
  /** Set only for clickable numeric headers. */
  sort?: {
    column: BreakdownSortColumn
    state: BreakdownSortState | null
    onToggle: () => void
  }
}

function colHeader({ short, full, numeric = false, sort }: ColHeaderProps) {
  if (sort === undefined) {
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
  const active = sort.state?.column === sort.column ? sort.state : null
  const ariaSort = active === null
    ? 'none'
    : active.direction === 'asc'
      ? 'ascending'
      : 'descending'
  const indicator = active === null ? null : active.direction === 'asc' ? '↑' : '↓'
  return (
    <th
      scope="col"
      className={numeric ? 'dsh-ai-usage-num' : undefined}
      aria-label={full}
      aria-sort={ariaSort}
      onClick={() => { sort.onToggle() }}
    >
      <button
        type="button"
        className="dsh-ai-usage-sortButton"
        onClick={(event) => {
          event?.stopPropagation?.()
          sort.onToggle()
        }}
      >
        <span className="dsh-ai-usage-sortLabel">{short}</span>
        {indicator === null
          ? null
          : (
              <span className="dsh-ai-usage-sortIndicator" aria-hidden="true">
                {indicator}
              </span>
            )}
      </button>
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

function metricCell(tokenText: string, costText: string, metric: ChartMetric) {
  const tokensFirst = metric === 'tokens'
  return (
    <>
      <span className="dsh-ai-usage-cellMain">{tokensFirst ? tokenText : costText}</span>
      <span className="dsh-ai-usage-cellSub">{tokensFirst ? costText : tokenText}</span>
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
  const summary = pricingSummary(row, t)
  if (
    groupBy === 'model'
    && (row.models.length > 1 || row.members.some(member => member.model !== row.model))
  ) {
    const rawMembers = [...new Set(row.members.map(member => `${member.provider} / ${member.model}`))]
      .sort()
    return `${summary}\n${rawMembers.join('\n')}`
  }
  const membersLine = groupBy === 'model'
    ? t('table.group.providers', { list: row.providers.join(', ') })
    : t('table.group.models', { list: row.models.join(', ') })
  return `${summary}\n${membersLine}`
}

function primaryName(row: BreakdownGroupRow, groupBy: BreakdownGroupBy): string {
  return groupBy === 'provider' ? row.provider : modelDisplayName(row.model)
}

function primaryTitle(row: BreakdownGroupRow, groupBy: BreakdownGroupBy): string | undefined {
  if (groupBy === 'provider') return undefined
  if (groupBy === 'model') {
    const rawModels = [...new Set(row.members.map(member => member.model))]
    const raw = rawModels.join(', ')
    return raw !== row.model ? raw : undefined
  }
  return row.model !== modelDisplayName(row.model) ? row.model : undefined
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
    ? modelDisplayName(row.models[0]!)
    : t('table.group.modelCount', { count: row.models.length })
}

function secondaryTitle(
  row: BreakdownGroupRow,
  groupBy: BreakdownGroupBy,
): string | undefined {
  if (groupBy !== 'provider' || row.models.length !== 1) return undefined
  const raw = row.models[0]!
  return raw !== modelDisplayName(raw) ? raw : undefined
}

/**
 * Render the provider/model breakdown panel.
 * @param props - aggregated rows and translator.
 * @returns breakdown panel element.
 */
export function BreakdownTable({
  rows,
  t,
  metric = 'tokens',
  groupBy: controlledGroupBy,
  onGroupByChange,
}: BreakdownTableProps) {
  // The Host emits an `unknown / unknown` zero-usage placeholder row for a
  // range with nothing to attribute; keep non-zero unknown rows and drop only
  // the fully empty placeholder before sorting and counting displayed rows.
  const [query, setQuery] = useState('')
  const [localGroupBy, setLocalGroupBy] = useState<BreakdownGroupBy>(() => loadUiPrefs().groupBy ?? 'none')
  const groupBy = controlledGroupBy ?? localGroupBy
  const [sort, setSort] = useState<BreakdownSortState | null>(() => loadUiPrefs().sort ?? null)
  const [groupMenuOpen, setGroupMenuOpen] = useState(false)
  useEffect(() => {
    if (controlledGroupBy === undefined) saveUiPrefs({ groupBy: localGroupBy })
  }, [controlledGroupBy, localGroupBy])
  useEffect(() => {
    saveUiPrefs({ sort })
  }, [sort])
  const orderedRows = buildBreakdownRows(rows, groupBy, sort, metric)
  const filteredRows = filterBreakdownRows(orderedRows, query)
  const hasCacheWrite = filteredRows.some(row => row.cacheWriteTokens > 0)
  const firstColumn = groupBy === 'provider'
    ? t('table.group.providerHeader')
    : t('table.model')
  const groupChoices = GROUP_BY_VALUES.map(value => ({
    value,
    label: t(`table.groupBy.${value}`),
  }))
  const changeGroupBy = (next: BreakdownGroupBy): void => {
    if (onGroupByChange !== undefined) onGroupByChange(next)
    else if (controlledGroupBy === undefined) setLocalGroupBy(next)
  }
  const sortableHeader = (
    column: BreakdownSortColumn,
    short: string,
    full: string,
  ) => colHeader({
    short,
    full,
    numeric: true,
    sort: {
      column,
      state: sort,
      onToggle: () => { setSort(current => nextBreakdownSort(current, column)) },
    },
  })
  return (
    <section
      className="dsh-ai-usage-panel dsh-ai-usage-tablePanel"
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
                            {sortableHeader('requests', t('table.short.requests'), t('table.requests'))}
                            {sortableHeader('input', t('table.short.input'), t('table.inputTokens'))}
                            {sortableHeader('output', t('table.short.output'), t('table.outputTokens'))}
                            {hasCacheWrite
                              ? sortableHeader('cacheRead', t('table.short.cache'), t('table.cacheTokens'))
                              : sortableHeader('cacheRead', t('table.short.cacheRead'), t('table.cacheReadTokens'))}
                            {sortableHeader('cacheHitRate', t('table.short.cacheRate'), t('table.cacheHitRate'))}
                            {sortableHeader('total', t('table.short.total'), t('table.total'))}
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
                                      <span
                                        className="dsh-ai-usage-modelName"
                                        title={primaryTitle(row, groupBy)}
                                      >
                                        {primaryName(row, groupBy)}
                                      </span>
                                      <span
                                        className="dsh-ai-usage-modelProvider"
                                        title={secondaryTitle(row, groupBy)}
                                      >
                                        {secondaryName(row, groupBy, t)}
                                      </span>
                                    </span>
                                  </span>
                                </td>
                                <td className="dsh-ai-usage-num">{formatCompactCount(row.requests)}</td>
                                <td className="dsh-ai-usage-num">
                                  {metricCell(formatTokens(row.inputTokens), rowCostPart(row, 'input'), metric)}
                                </td>
                                <td className="dsh-ai-usage-num">
                                  {metricCell(formatTokens(row.outputTokens), rowCostPart(row, 'output'), metric)}
                                </td>
                                <td className="dsh-ai-usage-num">
                                  {metricCell(
                                    hasCacheWrite
                                      ? `${formatTokens(row.cacheReadTokens)} / ${formatTokens(row.cacheWriteTokens)}`
                                      : formatTokens(row.cacheReadTokens),
                                    rowCostPart(row, 'cacheRead'),
                                    metric,
                                  )}
                                </td>
                                <td className="dsh-ai-usage-num">{formatCacheHitRate(row)}</td>
                                <td className="dsh-ai-usage-num dsh-ai-usage-tdTotal">
                                  {metricCell(
                                    formatTokens(row.totalTokens),
                                    row.costKnown ? formatUsd(row.costUsd) : '—',
                                    metric,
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
                  onChange={(next) => { changeGroupBy(next as BreakdownGroupBy) }}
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
