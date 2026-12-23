/**
 * Searchable models.dev pricing catalog card rendered beside the usage chart
 * and breakdown. It reuses the breakdown table's panel, sticky-header table,
 * scrolling list, and footer search styles so both cards read as one surface.
 */
import { useEffect, useRef, useState } from 'react'
import type { PricingCatalogItem, PricingListResult } from '../../shared/types.ts'
import { formatUnitPrice } from '../format.ts'
import type { Translate } from '../locales.ts'
import { modelDisplayName } from '../model-display.ts'
import { listPricing, type RpcConnection } from '../rpc.ts'

export interface PricingCatalogCardProps {
  /** Locale translator injected by the page. */
  t: Translate
  /** Host connection used to read the pricing catalog. */
  connection: RpcConnection
  /** Incremented by the page after a pricing refresh so the list reloads. */
  refreshTick?: number
}

/** Debounce applied to keyword edits before querying the catalog. */
export const PRICING_CATALOG_DEBOUNCE_MS = 200
/** Maximum number of catalog rows fetched for one query. */
export const PRICING_CATALOG_LIMIT = 100

type PricingSortColumn = 'input' | 'output' | 'cacheRead' | 'cacheWrite'
type PricingSortDirection = 'asc' | 'desc'

interface PricingSortState {
  column: PricingSortColumn
  direction: PricingSortDirection
}

function nextPricingSort(
  current: PricingSortState | null,
  column: PricingSortColumn,
): PricingSortState | null {
  if (current === null || current.column !== column) return { column, direction: 'desc' }
  if (current.direction === 'desc') return { column, direction: 'asc' }
  return null
}

function priceValueOf(item: PricingCatalogItem, column: PricingSortColumn): number | null {
  const value = item[column]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function sortCatalogItems(
  items: readonly PricingCatalogItem[],
  sort: PricingSortState | null,
): PricingCatalogItem[] {
  if (sort === null) return [...items]
  return items
    .map((item, index) => ({ item, index }))
    .sort((left, right) => {
      const leftValue = priceValueOf(left.item, sort.column)
      const rightValue = priceValueOf(right.item, sort.column)
      // Missing quotes stay at the bottom in both directions.
      if (leftValue === null || rightValue === null) {
        if (leftValue === rightValue) return 0
        return leftValue === null ? 1 : -1
      }
      if (leftValue !== rightValue) {
        return sort.direction === 'desc' ? rightValue - leftValue : leftValue - rightValue
      }
      if (left.item.model !== right.item.model) {
        return left.item.model < right.item.model ? -1 : 1
      }
      if (left.item.provider !== right.item.provider) {
        return left.item.provider < right.item.provider ? -1 : 1
      }
      return left.index - right.index
    })
    .map(entry => entry.item)
}

/**
 * Format a catalog unit price (USD per 1M tokens), preserving an explicit zero
 * price while rendering a missing quote as an em dash.
 * @param value - quoted price, or `null` when the catalog has no quote.
 * @returns compact `$` price string or `—`.
 */
export function formatCatalogPrice(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—'
  return `${formatUnitPrice(value)}/M`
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

function priceHeader(
  label: string,
  column: PricingSortColumn,
  sort: PricingSortState | null,
  onToggle: (column: PricingSortColumn) => void,
) {
  const active = sort !== null && sort.column === column ? sort : null
  const ariaSort = active === null
    ? 'none'
    : active.direction === 'asc'
      ? 'ascending'
      : 'descending'
  const indicator = active === null ? null : active.direction === 'asc' ? '↑' : '↓'
  return (
    <th
      scope="col"
      className="dsh-ai-usage-num"
      aria-sort={ariaSort}
      onClick={() => { onToggle(column) }}
    >
      <button
        type="button"
        className="dsh-ai-usage-sortButton"
        onClick={(event) => {
          event?.stopPropagation?.()
          onToggle(column)
        }}
      >
        <span className="dsh-ai-usage-sortLabel">{label}</span>
        {indicator === null
          ? null
          : <span className="dsh-ai-usage-sortIndicator" aria-hidden="true">{indicator}</span>}
      </button>
    </th>
  )
}

function catalogSourceLink() {
  return (
    <a
      className="dsh-ai-usage-pricingSourceLink"
      href="https://models.dev"
      target="_blank"
      rel="noopener noreferrer"
    >
      (models.dev)
      <svg
        className="dsh-ai-usage-pricingSourceIcon"
        width="11"
        height="11"
        viewBox="0 0 12 12"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        <path d="M3.5 8.5 8.5 3.5" />
        <path d="M4.5 3.5h4v4" />
      </svg>
    </a>
  )
}

function priceCell(value: number | null) {
  return <td className="dsh-ai-usage-num">{formatCatalogPrice(value)}</td>
}

function emptyResult(): PricingListResult {
  return { updatedAt: null, total: 0, matched: 0, items: [] }
}

/**
 * Render the searchable models.dev pricing catalog card.
 * @param props - injected translator, Host connection, and refresh tick.
 * @returns pricing catalog panel.
 */
export function PricingCatalogCard({ t, connection, refreshTick = 0 }: PricingCatalogCardProps) {
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [result, setResult] = useState<PricingListResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [sort, setSort] = useState<PricingSortState | null>(null)
  const requestSeq = useRef(0)

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim())
    }, PRICING_CATALOG_DEBOUNCE_MS)
    return () => { clearTimeout(timer) }
  }, [query])

  useEffect(() => {
    const seq = requestSeq.current + 1
    requestSeq.current = seq
    const controller = new AbortController()
    setLoading(true)
    listPricing(
      { connection },
      { query: debouncedQuery, limit: PRICING_CATALOG_LIMIT },
      controller.signal,
    )
      .then((next) => {
        if (controller.signal.aborted || requestSeq.current !== seq) return
        setResult(next)
        setLoading(false)
      })
      .catch(() => {
        if (controller.signal.aborted || requestSeq.current !== seq) return
        setResult(emptyResult())
        setLoading(false)
      })
    return () => { controller.abort() }
  }, [connection, debouncedQuery, refreshTick])

  const items: readonly PricingCatalogItem[] = sortCatalogItems(result?.items ?? [], sort)
  const toggleSort = (column: PricingSortColumn): void => {
    setSort(current => nextPricingSort(current, column))
  }
  const hasQuery = debouncedQuery !== ''
  const refreshing = loading && result !== null
  const emptyMessage = result === null
    ? (loading ? t('pricing.loading') : t('pricing.empty'))
    : hasQuery
      ? t('pricing.noMatch')
      : t('pricing.empty')

  return (
    <section
      className={`dsh-ai-usage-panel dsh-ai-usage-tablePanel dsh-ai-usage-pricingPanel${
        refreshing ? ' dsh-ai-usage-refreshing' : ''}`}
      aria-label={t('pricing.title')}
      aria-busy={loading}
    >
      {items.length === 0
        ? (
            <div className="dsh-ai-usage-empty dsh-ai-usage-tableEmpty" role="status">
              {emptyMessage}
            </div>
          )
        : (
            <div className="dsh-ai-usage-tableWrap">
              <table className="dsh-ai-usage-table">
                <thead>
                  <tr>
                    <th scope="col" className="dsh-ai-usage-pricingModelHeader">
                      {t('pricing.model')}{' '}
                      {catalogSourceLink()}
                    </th>
                    {priceHeader(t('pricing.input'), 'input', sort, toggleSort)}
                    {priceHeader(t('pricing.output'), 'output', sort, toggleSort)}
                    {priceHeader(t('pricing.cacheRead'), 'cacheRead', sort, toggleSort)}
                    {priceHeader(t('pricing.cacheWrite'), 'cacheWrite', sort, toggleSort)}
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => {
                    const displayModel = modelDisplayName(item.model)
                    return (
                      <tr key={`${item.provider}\u0000${item.model}`}>
                        <td className="dsh-ai-usage-tdModel">
                          <span className="dsh-ai-usage-modelText">
                            <span
                              className="dsh-ai-usage-modelName"
                              title={displayModel === item.model ? undefined : item.model}
                            >
                              {displayModel}
                            </span>
                            <span className="dsh-ai-usage-modelProvider">{item.provider}</span>
                          </span>
                        </td>
                        {priceCell(item.input)}
                        {priceCell(item.output)}
                        {priceCell(item.cacheRead)}
                        {priceCell(item.cacheWrite)}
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
            placeholder={t('pricing.filterPlaceholder')}
            aria-label={t('pricing.filterPlaceholder')}
            onChange={(event) => { setQuery(event.target.value) }}
          />
          {query === ''
            ? null
            : (
                <button
                  type="button"
                  className="dsh-ai-usage-tableSearchClear"
                  aria-label={t('pricing.clearFilter')}
                  onClick={() => { setQuery('') }}
                >
                  ×
                </button>
              )}
        </div>
      </div>
    </section>
  )
}
