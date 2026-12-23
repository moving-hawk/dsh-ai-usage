/**
 * The AI usage dashboard page: one compact toolbar (filters, summary pills,
 * refresh), a two-column trend chart + breakdown layout on wide screens, and
 * one-screen fallback stacking on narrow ones.
 */
import { useEffect, useReducer, useRef, useState } from 'react'
import type { UsageBreakdownRow, UsageSummary } from '../../shared/types.ts'
import type { BreakdownGroupBy } from '../breakdown-group.ts'
import { realignBrushSelection, type ChartBrushSelection } from '../chart-brush.ts'
import type { ChartMetric } from '../chart-scale.ts'
import { computeCostCoverage } from '../cost-coverage.ts'
import { formatCompactCount, formatShortDateTimeLocal } from '../format.ts'
import type { RpcConnection } from '../rpc.ts'
import { queryUsage, refreshPricing } from '../rpc.ts'
import type { Translate } from '../locales.ts'
import { loadUiPrefs, saveUiPrefs } from '../persisted-state.ts'
import { customRangeProblem, defaultGranularity, formatDateInput, initialRangeDates } from '../range.ts'
import {
  buildBrushQueryParams,
  buildUsageQueryParams,
  createUsageQueryState,
  pricingRefreshSucceeded,
  selectFilterOptions,
  selectLoadError,
  selectPending,
  selectPricingMeta,
  selectVisibleSnapshot,
  usageQueryKey,
  usageQueryReducer,
} from '../usage-state.ts'
import { BreakdownTable } from './BreakdownTable.tsx'
import { FilterBar, type FilterBarValue } from './FilterBar.tsx'
import { HintBubble } from './HintBubble.tsx'
import { PricingCatalogCard } from './PricingCatalogCard.tsx'
import { SummaryPills } from './SummaryPills.tsx'
import { UsageBarChart } from './UsageBarChart.tsx'

export interface UsagePageProps {
  /** Locale translator injected by the slot's `locale` registration. */
  t: Translate
  /** Host connection injected by the main slot registration. */
  connection: RpcConnection
}

/** How long the inline "Refreshed" confirmation stays visible. */
export const REFRESH_FEEDBACK_MS = 1200

export const REFRESH_HINT_ID = 'dsh-ai-usage-refresh-hint'

/** Snapshot of the pre-drill-down view restored by the back action. */
export interface DrilldownReturn {
  range: FilterBarValue['range']
  granularity: FilterBarValue['granularity']
  startDate: string
  endDate: string
  date: string
}

function createInitialFilterValue(): FilterBarValue {
  const dates = initialRangeDates()
  const prefs = loadUiPrefs()
  const range = prefs.preset ?? '24h'
  return {
    range,
    granularity: prefs.granularity ?? defaultGranularity(range),
    startDate: dates.startDate,
    endDate: dates.endDate,
    provider: '',
    model: '',
    workdir: '',
  }
}

function messageOf(cause: unknown): string {
  if (cause instanceof Error) return cause.message
  return typeof cause === 'string' ? cause : ''
}

function RefreshIcon() {
  return (
    <svg
      className="dsh-ai-usage-refreshIcon"
      width="13"
      height="13"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M13.5 8a5.5 5.5 0 1 1-1.7-4" />
      <path d="M13.5 2.5V5H11" />
    </svg>
  )
}

/**
 * Render the AI usage dashboard.
 * @param props - injected translator and Host connection.
 * @returns page element.
 */
export function UsagePage({ t, connection }: UsagePageProps) {
  const [filter, setFilter] = useState<FilterBarValue>(createInitialFilterValue)
  const [drilldownReturn, setDrilldownReturn] = useState<DrilldownReturn | null>(null)
  const [metric, setMetric] = useState<ChartMetric>(() => loadUiPrefs().metric ?? 'tokens')
  const [groupBy, setGroupBy] = useState<BreakdownGroupBy>(() => loadUiPrefs().groupBy ?? 'none')
  const [feedback, setFeedback] = useState<'idle' | 'refreshed'>('idle')
  const [refreshing, setRefreshing] = useState(false)
  const [state, dispatch] = useReducer(usageQueryReducer, undefined, createUsageQueryState)
  const [brushSelection, setBrushSelection] = useState<ChartBrushSelection | null>(null)
  const [brushResult, setBrushResult] = useState<{
    summary: UsageSummary
    breakdown: UsageBreakdownRow[]
  } | null>(null)
  const [reloadTick, setReloadTick] = useState(0)
  const [pricingRefreshTick, setPricingRefreshTick] = useState(0)
  const requestSeq = useRef(0)
  const brushRequestSeq = useRef(0)
  const brushSelectionRef = useRef<ChartBrushSelection | null>(null)
  /** Inclusive bounds of the latest outer query; undefined for `all`. */
  const outerBoundsRef = useRef<{ startMs?: number; endMs?: number } | undefined>(undefined)
  const refreshInFlight = useRef(false)
  const tzOffsetMinutes = -new Date().getTimezoneOffset()

  useEffect(() => {
    saveUiPrefs({ preset: filter.range, granularity: filter.granularity })
  }, [filter.range, filter.granularity])

  useEffect(() => {
    saveUiPrefs({ metric })
  }, [metric])

  useEffect(() => {
    saveUiPrefs({ groupBy })
  }, [groupBy])

  useEffect(() => {
    brushSelectionRef.current = brushSelection
  }, [brushSelection])

  useEffect(() => {
    // Missing or reversed custom dates never issue a request; the filter bar
    // shows the localized validation hint and the previous snapshot stays hidden.
    if (customRangeProblem(filter) !== null) return
    const params = buildUsageQueryParams(filter, Date.now(), tzOffsetMinutes)
    if (params === null) return
    outerBoundsRef.current = typeof params.startMs === 'number' && typeof params.endMs === 'number'
      ? { startMs: params.startMs, endMs: params.endMs }
      : undefined
    const seq = requestSeq.current + 1
    requestSeq.current = seq
    const key = usageQueryKey(filter, tzOffsetMinutes)
    const controller = new AbortController()
    dispatch({ type: 'query/start', key, seq })
    queryUsage({ connection }, params, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return
        dispatch({ type: 'query/success', key, seq, params, result })
        if (filter.range === 'all') {
          // The `all` preset derives its series bounds from the ledger, so a
          // provider/model/workdir filter can change the bucket list under a
          // locked brush. Re-anchor its indexes by timestamp.
          const current = brushSelectionRef.current
          if (current !== null) {
            const aligned = realignBrushSelection(
              result.series,
              current,
              params.granularity ?? filter.granularity,
            )
            if (aligned === null) {
              brushRequestSeq.current += 1
              brushSelectionRef.current = null
              setBrushSelection(null)
              setBrushResult(null)
            } else if (
              aligned.startIndex !== current.startIndex
              || aligned.endIndex !== current.endIndex
              || aligned.startMs !== current.startMs
              || aligned.endMs !== current.endMs
            ) {
              brushSelectionRef.current = aligned
              setBrushSelection(aligned)
              if (aligned.startMs !== current.startMs || aligned.endMs !== current.endMs) {
                brushRequestSeq.current += 1
                setBrushResult(null)
              }
            }
          }
        }
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return
        dispatch({ type: 'query/failure', key, seq, message: messageOf(cause) })
      })
    return () => {
      controller.abort()
    }
  }, [connection, filter, reloadTick, tzOffsetMinutes])

  const clearBrush = (): void => {
    brushRequestSeq.current += 1
    brushSelectionRef.current = null
    setBrushSelection(null)
    setBrushResult(null)
  }

  const handleBrushChange = (selection: ChartBrushSelection | null): void => {
    if (selection !== null && brushSelection !== null) {
      if (
        selection.startMs === brushSelection.startMs
        && selection.endMs === brushSelection.endMs
      ) {
        // The same interval is already locked: keep its local result and skip
        // a redundant query, but refresh the bucket indexes after a realign.
        if (
          selection.startIndex !== brushSelection.startIndex
          || selection.endIndex !== brushSelection.endIndex
        ) {
          brushSelectionRef.current = selection
          setBrushSelection(selection)
        }
        return
      }
    }
    brushRequestSeq.current += 1
    brushSelectionRef.current = selection
    setBrushSelection(selection)
    setBrushResult(null)
  }

  const brushStartMs = brushSelection === null ? null : brushSelection.startMs
  const brushEndMs = brushSelection === null ? null : brushSelection.endMs

  useEffect(() => {
    if (brushSelection === null) return
    // A bucket can start before the outer range (e.g. a 24h preset viewed at
    // daily granularity) or end after it (the current partial bucket). Clamp
    // the local query to the bounds the outer query actually requested so the
    // brush never counts data outside the visible range.
    const outerBounds = outerBoundsRef.current
    const innerSelection = {
      startMs: outerBounds?.startMs !== undefined
        ? Math.max(brushSelection.startMs, outerBounds.startMs)
        : brushSelection.startMs,
      endMs: outerBounds?.endMs !== undefined
        ? Math.min(brushSelection.endMs, outerBounds.endMs)
        : brushSelection.endMs,
    }
    const params = buildBrushQueryParams(filter, innerSelection, tzOffsetMinutes)
    const seq = brushRequestSeq.current + 1
    brushRequestSeq.current = seq
    const controller = new AbortController()
    queryUsage({ connection }, params, controller.signal)
      .then((result) => {
        if (controller.signal.aborted || seq !== brushRequestSeq.current) return
        setBrushResult({ summary: result.summary, breakdown: result.breakdown })
      })
      .catch(() => {
        // Only the latest local request may roll back. Aborting a superseded
        // request is normal control flow and must not clear the newer selection.
        if (controller.signal.aborted || seq !== brushRequestSeq.current) return
        // A failed local query must not leave the brush and capsule active
        // while the summary/table silently fall back to the outer range.
        clearBrush()
      })
    return () => {
      controller.abort()
    }
  }, [connection, filter, brushStartMs, brushEndMs, reloadTick, tzOffsetMinutes])

  const handleRefresh = async (): Promise<void> => {
    if (refreshInFlight.current) return
    refreshInFlight.current = true
    setRefreshing(true)
    setFeedback('idle')
    dispatch({ type: 'pricing/start' })
    let pricingOk = false
    try {
      const refreshed = await refreshPricing({ connection }, true)
      // The Host returns `{ ok: false }` inside a successful RPC envelope when
      // the fetch fails; keep the current snapshot (old cache) and report it.
      if (pricingRefreshSucceeded(refreshed)) {
        dispatch({
          type: 'pricing/success',
          meta: { fetchedAt: refreshed.fetchedAt, modelCount: refreshed.modelCount },
        })
        pricingOk = true
      } else {
        dispatch({ type: 'pricing/failure', message: '' })
      }
    } catch (cause: unknown) {
      dispatch({ type: 'pricing/failure', message: messageOf(cause) })
    }
    refreshInFlight.current = false
    setRefreshing(false)
    // Even a failed catalog refresh still re-queries usage with the cached
    // pricing so the dashboard data is refreshed either way.
    setReloadTick(tick => tick + 1)
    setPricingRefreshTick(tick => tick + 1)
    if (pricingOk) setFeedback('refreshed')
  }

  const handleDayDoubleClick = (bucketStartMs: number): void => {
    clearBrush()
    const dayStr = formatDateInput(new Date(bucketStartMs))
    setDrilldownReturn({
      range: filter.range,
      granularity: filter.granularity,
      startDate: filter.startDate,
      endDate: filter.endDate,
      date: dayStr,
    })
    setFilter(current => ({
      ...current,
      range: 'custom',
      startDate: dayStr,
      endDate: dayStr,
      granularity: 'hour',
    }))
  }

  const handleClearDrilldown = (): void => {
    if (drilldownReturn === null) return
    clearBrush()
    const snapshot = drilldownReturn
    setFilter(current => ({
      ...current,
      range: snapshot.range,
      granularity: snapshot.granularity,
      startDate: snapshot.startDate,
      endDate: snapshot.endDate,
    }))
    setDrilldownReturn(null)
  }

  const handleFilterChange = (next: FilterBarValue): void => {
    if (
      next.range !== filter.range
      || next.granularity !== filter.granularity
      || next.startDate !== filter.startDate
      || next.endDate !== filter.endDate
    ) {
      clearBrush()
    }
    if (
      next.range !== filter.range
      || next.startDate !== filter.startDate
      || next.endDate !== filter.endDate
    ) {
      setDrilldownReturn(null)
    }
    setFilter(next)
  }

  useEffect(() => {
    if ((drilldownReturn === null && brushSelection === null) || typeof window === 'undefined') return
    // Capture phase so a host shell or page component that stops Escape while
    // bubbling cannot swallow the brush / drill-down back shortcut.
    const openMenuSelector = [
      '.dsh-ai-usage-selectMenu:not([hidden])',
      '[aria-haspopup="listbox"][aria-expanded="true"]',
      '.dsh-ai-usage-datePanel:not([hidden])',
      '[aria-haspopup="dialog"][aria-expanded="true"]',
      '[role="dialog"]:not([hidden])',
    ].join(', ')
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Backspace' && event.key !== 'Escape') return
      if (event.defaultPrevented) return
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as { tagName?: string; isContentEditable?: boolean } | null
      const tagName = target?.tagName?.toUpperCase()
      if (
        tagName === 'INPUT'
        || tagName === 'TEXTAREA'
        || tagName === 'SELECT'
        || target?.isContentEditable === true
      ) {
        return
      }
      // An open dropdown or date panel owns both Escape and Backspace; never
      // clear the brush or leave a drill-down while one is visible.
      if (
        typeof document !== 'undefined'
        && document.querySelector(openMenuSelector) !== null
      ) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      if (brushSelection !== null) {
        // Clear only the brush first; an enclosing drill-down stays active.
        clearBrush()
        return
      }
      handleClearDrilldown()
    }
    window.addEventListener('keydown', handleKeyDown, true)
    return () => { window.removeEventListener('keydown', handleKeyDown, true) }
  }, [drilldownReturn, brushSelection])

  useEffect(() => {
    if (feedback !== 'refreshed') return
    const timer = setTimeout(() => { setFeedback('idle') }, REFRESH_FEEDBACK_MS)
    return () => { clearTimeout(timer) }
  }, [feedback])

  const rangeProblem = customRangeProblem(filter)
  const currentKey = usageQueryKey(filter, tzOffsetMinutes)
  const displayed = rangeProblem === null ? selectVisibleSnapshot(state, currentKey) : null
  const visible = displayed === null ? null : displayed.snapshot
  const costCoverage = computeCostCoverage(visible === null ? [] : visible.result.breakdown)
  const localSummary = brushSelection !== null && brushResult !== null ? brushResult.summary : null
  const localBreakdown = brushSelection !== null && brushResult !== null ? brushResult.breakdown : null
  const summaryCostCoverage = computeCostCoverage(
    localBreakdown ?? (visible === null ? [] : visible.result.breakdown),
  )
  const filterOptions = selectFilterOptions(state)
  const pending = rangeProblem === null && selectPending(state, currentKey)
  const loadError = rangeProblem === null ? selectLoadError(state, currentKey) : null
  const refreshingContent = visible !== null && (pending || refreshing || displayed?.stale === true)
  const pricingMeta = selectPricingMeta(state)
  const pricingTime = pricingMeta.fetchedAt === null
    ? null
    : formatShortDateTimeLocal(pricingMeta.fetchedAt)
  const pricingInfo = pricingTime === null
    ? t('summary.pricingNotFetched')
    : pricingMeta.modelCount > 0
      ? `${t('summary.pricingUpdated', { time: pricingTime })}\n${
        t('summary.pricingModels', { count: formatCompactCount(pricingMeta.modelCount) })}`
      : t('summary.pricingUpdated', { time: pricingTime })
  const pricingError = state.pricingError
  const refreshLabel = refreshing
    ? t('action.refreshing')
    : feedback === 'refreshed'
      ? t('action.refreshed')
      : t('action.refresh')
  const refreshDisabled = refreshing || pending

  return (
    <div className="dsh-ai-usage-page">
      <div className="dsh-ai-usage-scroll">
        <div className="dsh-ai-usage-content">
          <header className="dsh-ai-usage-heading">
            <div className="dsh-ai-usage-headingRow">
              <h1>{t('page.title')}</h1>
              {HintBubble({
                label: pricingInfo,
                placement: 'bottom',
                id: REFRESH_HINT_ID,
                className: 'dsh-ai-usage-refreshHint',
                children: (
                  <button
                    type="button"
                    className="dsh-ai-usage-button dsh-ai-usage-refreshButton"
                    onClick={() => { void handleRefresh() }}
                    disabled={refreshDisabled}
                    aria-busy={refreshing || pending}
                    aria-describedby={REFRESH_HINT_ID}
                  >
                    {RefreshIcon()}
                    <span>{refreshLabel}</span>
                  </button>
                ),
              })}
            </div>
            <div className="dsh-ai-usage-toolbar">
              <FilterBar
                value={filter}
                filters={filterOptions}
                onChange={handleFilterChange}
                drilldownDate={drilldownReturn?.date ?? null}
                onClearDrilldown={handleClearDrilldown}
                brushActive={brushSelection !== null}
                onClearBrush={clearBrush}
                t={t}
              />
              {visible === null
                ? null
                : (
                    <SummaryPills
                      summary={localSummary ?? visible.result.summary}
                      costCoverage={summaryCostCoverage}
                      t={t}
                    />
                  )}
            </div>
          </header>

          {loadError === null
            ? null
            : (
                <div className="dsh-ai-usage-error" role="alert">
                  <span className="dsh-ai-usage-errorText">
                    {t('page.loadError')}
                    {loadError === ''
                      ? null
                      : <span className="dsh-ai-usage-errorDetail">{` ${loadError}`}</span>}
                  </span>
                  <button
                    type="button"
                    className="dsh-ai-usage-button"
                    onClick={() => { setReloadTick(tick => tick + 1) }}
                  >
                    {t('action.retry')}
                  </button>
                </div>
              )}

          {pricingError === null
            ? null
            : (
                <div className="dsh-ai-usage-error" role="alert">
                  <span className="dsh-ai-usage-errorText">
                    {t('page.pricingError')}
                    {pricingError === ''
                      ? null
                      : <span className="dsh-ai-usage-errorDetail">{` ${pricingError}`}</span>}
                  </span>
                  <button
                    type="button"
                    className="dsh-ai-usage-button"
                    onClick={() => { void handleRefresh() }}
                  >
                    {t('action.retry')}
                  </button>
                </div>
              )}

          <div className="dsh-ai-usage-body" aria-busy={pending || refreshing}>
            {visible === null
              ? (pending
                  ? <div className="dsh-ai-usage-loading" role="status">{t('page.loading')}</div>
                  : null)
              : (
                  <div className={`dsh-ai-usage-layout${refreshingContent ? ' dsh-ai-usage-refreshing' : ''}`}>
                    <UsageBarChart
                      series={visible.result.series}
                      breakdown={visible.result.breakdown}
                      granularity={visible.params.granularity ?? filter.granularity}
                      metric={metric}
                      onMetricChange={setMetric}
                      groupBy={groupBy}
                      costCoverage={costCoverage}
                      onDayDoubleClick={handleDayDoubleClick}
                      brushSelection={brushSelection}
                      onBrushChange={handleBrushChange}
                      t={t}
                    />
                    <BreakdownTable
                      rows={localBreakdown ?? visible.result.breakdown}
                      t={t}
                      metric={metric}
                      groupBy={groupBy}
                      onGroupByChange={setGroupBy}
                    />
                    <div style={{ minWidth: 0 }}>
                      <PricingCatalogCard
                        t={t}
                        connection={connection}
                        refreshTick={pricingRefreshTick}
                      />
                    </div>
                  </div>
                )}
          </div>
        </div>
      </div>
    </div>
  )
}
