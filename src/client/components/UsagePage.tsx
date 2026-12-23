/**
 * The AI usage dashboard page: a title row with right-aligned summary pills
 * and refresh action, a full-width filter row, a two-column trend chart +
 * breakdown layout on wide screens, and one-screen fallback stacking on
 * narrow ones.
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
import {
  customRangeProblem,
  defaultGranularity,
  formatDateInput,
  formatDateTimeHourInput,
  initialRangeDates,
} from '../range.ts'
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
  /** Capsule label of the active zoom view. */
  label: string
}

const HOUR_MS = 3_600_000

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

function formatDayZoomLabel(startDate: string, endDate: string): string {
  return startDate.slice(0, 4) === endDate.slice(0, 4)
    ? `${startDate.slice(5)}~${endDate.slice(5)}`
    : `${startDate}~${endDate}`
}

function formatHourZoomLabel(selection: { startMs: number; endMs: number }): string {
  const start = new Date(selection.startMs)
  const end = new Date(selection.endMs - HOUR_MS + 1)
  const day = (date: Date): string => `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
  const time = (date: Date): string => `${pad2(date.getHours())}:00`
  if (start.getFullYear() === end.getFullYear() && day(start) === day(end)) {
    return `${time(start)}~${time(end)}`
  }
  return `${day(start)}~${day(end)}`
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
    zoomBounds: null,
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
    outerQueryKey: string
    outerReloadTick: number
    startMs: number
    endMs: number
    summary: UsageSummary
    breakdown: UsageBreakdownRow[]
  } | null>(null)
  const [reloadTick, setReloadTick] = useState(0)
  const [outerSnapshotTick, setOuterSnapshotTick] = useState(0)
  const [pricingRefreshTick, setPricingRefreshTick] = useState(0)
  const requestSeq = useRef(0)
  const brushRequestSeq = useRef(0)
  const brushSelectionRef = useRef<ChartBrushSelection | null>(null)
  /** Inclusive bounds of the latest outer query; undefined for `all`. */
  const outerBoundsRef = useRef<{ startMs?: number; endMs?: number } | undefined>(undefined)
  const refreshInFlight = useRef(false)
  const tzOffsetMinutes = -new Date().getTimezoneOffset()
  const temporaryZoom = drilldownReturn !== null

  useEffect(() => {
    // Temporary drill-down / brush-to-zoom views must never overwrite the
    // remembered range preset and granularity in localStorage.
    if (temporaryZoom) return
    saveUiPrefs({ preset: filter.range, granularity: filter.granularity })
  }, [filter.range, filter.granularity, temporaryZoom])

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
    const requestReloadTick = reloadTick
    const controller = new AbortController()
    dispatch({ type: 'query/start', key, seq })
    queryUsage({ connection }, params, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return
        dispatch({ type: 'query/success', key, seq, params, result })
        setOuterSnapshotTick(requestReloadTick)
        // Rolling presets (e.g. 24h crossing an hour boundary) and `all` can
        // shift the series buckets under a locked brush. Always re-anchor the
        // selection by timestamp so chart bars and local stats stay aligned.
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

  const startZoom = (label: string, patch: Partial<FilterBarValue>): void => {
    clearBrush()
    if (drilldownReturn === null) {
      setDrilldownReturn({
        range: filter.range,
        granularity: filter.granularity,
        startDate: filter.startDate,
        endDate: filter.endDate,
        label,
      })
    } else {
      // Keep the original pre-zoom view as the single return point.
      setDrilldownReturn({ ...drilldownReturn, label })
    }
    setFilter(current => ({ ...current, ...patch }))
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
    const outerQueryKey = usageQueryKey(filter, tzOffsetMinutes)
    const requestReloadTick = reloadTick
    const targetStartMs = brushSelection.startMs
    const targetEndMs = brushSelection.endMs
    const seq = brushRequestSeq.current + 1
    brushRequestSeq.current = seq
    const controller = new AbortController()
    queryUsage({ connection }, params, controller.signal)
      .then((result) => {
        if (controller.signal.aborted || seq !== brushRequestSeq.current) return
        setBrushResult({
          outerQueryKey,
          outerReloadTick: requestReloadTick,
          startMs: targetStartMs,
          endMs: targetEndMs,
          summary: result.summary,
          breakdown: result.breakdown,
        })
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
    const dayStr = formatDateInput(new Date(bucketStartMs))
    startZoom(dayStr, {
      range: 'custom',
      startDate: `${dayStr} 00:00`,
      endDate: `${dayStr} 23:00`,
      granularity: 'hour',
      zoomBounds: null,
    })
  }

  const handleBrushDoubleClick = (selection: ChartBrushSelection): void => {
    if (filter.granularity === 'day') {
      const startDate = formatDateInput(new Date(selection.startMs))
      const endDate = formatDateInput(new Date(selection.endMs))
      if (selection.startIndex === selection.endIndex) {
        startZoom(startDate, {
          range: 'custom',
          startDate: `${startDate} 00:00`,
          endDate: `${startDate} 23:00`,
          granularity: 'hour',
          zoomBounds: null,
        })
        return
      }
      startZoom(formatDayZoomLabel(startDate, endDate), {
        range: 'custom',
        startDate,
        endDate,
        granularity: 'day',
        zoomBounds: null,
      })
      return
    }
    startZoom(formatHourZoomLabel(selection), {
      startDate: formatDateTimeHourInput(new Date(selection.startMs)),
      endDate: formatDateTimeHourInput(new Date(selection.endMs)),
      granularity: 'hour',
      zoomBounds: { startMs: selection.startMs, endMs: selection.endMs },
    })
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
      zoomBounds: null,
    }))
    setDrilldownReturn(null)
  }

  const handleFilterChange = (next: FilterBarValue): void => {
    const timeChanged = (
      next.range !== filter.range
      || next.granularity !== filter.granularity
      || next.startDate !== filter.startDate
      || next.endDate !== filter.endDate
    )
    if (timeChanged) {
      clearBrush()
      setDrilldownReturn(null)
      setFilter({ ...next, zoomBounds: null })
      return
    }
    setFilter(next)
  }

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
  const brushMatchesVisible = brushSelection !== null
    && brushResult !== null
    && visible !== null
    && brushResult.outerQueryKey === visible.key
    && brushResult.outerReloadTick === outerSnapshotTick
    && brushResult.startMs === brushSelection.startMs
    && brushResult.endMs === brushSelection.endMs
  const localSummary = brushMatchesVisible ? brushResult.summary : null
  const localBreakdown = brushMatchesVisible ? brushResult.breakdown : null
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
            <div className="dsh-ai-usage-header">
              <h1>{t('page.title')}</h1>
              <div className="dsh-ai-usage-headerRight">
                {visible === null
                  ? null
                  : (
                      <SummaryPills
                        summary={localSummary ?? visible.result.summary}
                        costCoverage={summaryCostCoverage}
                        t={t}
                      />
                    )}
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
            </div>
            <FilterBar
              value={filter}
              filters={filterOptions}
              onChange={handleFilterChange}
              metric={metric}
              onMetricChange={setMetric}
              drilldownDate={drilldownReturn?.label ?? null}
              onClearDrilldown={handleClearDrilldown}
              brushActive={brushSelection !== null}
              onClearBrush={clearBrush}
              t={t}
            />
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
                      legendBreakdown={localBreakdown ?? undefined}
                      granularity={visible.params.granularity ?? filter.granularity}
                      metric={metric}
                      groupBy={groupBy}
                      costCoverage={costCoverage}
                      onDayDoubleClick={handleDayDoubleClick}
                      onDrilldownBack={drilldownReturn === null ? undefined : handleClearDrilldown}
                      brushSelection={brushSelection}
                      onBrushChange={handleBrushChange}
                      onBrushDoubleClick={handleBrushDoubleClick}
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
