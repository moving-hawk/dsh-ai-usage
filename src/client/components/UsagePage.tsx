/**
 * The AI usage dashboard page: headings and refresh actions, filter bar,
 * summary cards, trend chart, and provider/model breakdown table.
 */
import { useEffect, useReducer, useRef, useState } from 'react'
import type { ChartMetric } from '../chart-scale.ts'
import { computeCostCoverage } from '../cost-coverage.ts'
import { formatDateTimeLocal } from '../format.ts'
import type { RpcConnection } from '../rpc.ts'
import { queryUsage, refreshPricing } from '../rpc.ts'
import type { Translate } from '../locales.ts'
import { customRangeProblem, initialRangeDates } from '../range.ts'
import {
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
import { SummaryCards } from './SummaryCards.tsx'
import { UsageBarChart } from './UsageBarChart.tsx'

export interface UsagePageProps {
  /** Locale translator injected by the slot's `locale` registration. */
  t: Translate
  /** Host connection injected by the main slot registration. */
  connection: RpcConnection
}

/** How long the inline "Updated" pricing confirmation stays visible. */
export const PRICING_UPDATED_FEEDBACK_MS = 1200

function createInitialFilterValue(): FilterBarValue {
  const dates = initialRangeDates()
  return {
    range: '24h',
    granularity: 'hour',
    startDate: dates.startDate,
    endDate: dates.endDate,
    provider: '',
    model: '',
  }
}

function messageOf(cause: unknown): string {
  if (cause instanceof Error) return cause.message
  return typeof cause === 'string' ? cause : ''
}

/**
 * Render the AI usage dashboard.
 * @param props - injected translator and Host connection.
 * @returns page element.
 */
export function UsagePage({ t, connection }: UsagePageProps) {
  const [filter, setFilter] = useState<FilterBarValue>(createInitialFilterValue)
  const [metric, setMetric] = useState<ChartMetric>('tokens')
  const [pricingFeedback, setPricingFeedback] = useState<'idle' | 'updated'>('idle')
  const [state, dispatch] = useReducer(usageQueryReducer, undefined, createUsageQueryState)
  const [reloadTick, setReloadTick] = useState(0)
  const requestSeq = useRef(0)
  const pricingInFlight = useRef(false)
  const tzOffsetMinutes = -new Date().getTimezoneOffset()

  useEffect(() => {
    // Missing or reversed custom dates never issue a request; the filter bar
    // shows the localized validation hint and the previous snapshot stays hidden.
    if (customRangeProblem(filter) !== null) return
    const params = buildUsageQueryParams(filter, Date.now(), tzOffsetMinutes)
    if (params === null) return
    const seq = requestSeq.current + 1
    requestSeq.current = seq
    const key = usageQueryKey(filter, tzOffsetMinutes)
    const controller = new AbortController()
    dispatch({ type: 'query/start', key, seq })
    queryUsage({ connection }, params, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return
        dispatch({ type: 'query/success', key, seq, params, result })
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return
        dispatch({ type: 'query/failure', key, seq, message: messageOf(cause) })
      })
    return () => {
      controller.abort()
    }
  }, [connection, filter, reloadTick, tzOffsetMinutes])

  const handleRefreshPricing = async (): Promise<void> => {
    if (pricingInFlight.current) return
    pricingInFlight.current = true
    setPricingFeedback('idle')
    dispatch({ type: 'pricing/start' })
    try {
      const refreshed = await refreshPricing({ connection }, true)
      // The Host returns `{ ok: false }` inside a successful RPC envelope when
      // the fetch fails; keep the current snapshot (old cache) and report it.
      if (!pricingRefreshSucceeded(refreshed)) {
        dispatch({ type: 'pricing/failure', message: '' })
        return
      }
      // Consume the returned metadata directly instead of waiting for a query
      // (which may be skipped for invalid dates or fail against the old cache).
      dispatch({
        type: 'pricing/success',
        meta: { fetchedAt: refreshed.fetchedAt, modelCount: refreshed.modelCount },
      })
      setPricingFeedback('updated')
      setReloadTick(tick => tick + 1)
    } catch (cause: unknown) {
      dispatch({ type: 'pricing/failure', message: messageOf(cause) })
    } finally {
      pricingInFlight.current = false
    }
  }

  useEffect(() => {
    if (pricingFeedback !== 'updated') return
    const timer = setTimeout(() => { setPricingFeedback('idle') }, PRICING_UPDATED_FEEDBACK_MS)
    return () => { clearTimeout(timer) }
  }, [pricingFeedback])

  const rangeProblem = customRangeProblem(filter)
  const currentKey = usageQueryKey(filter, tzOffsetMinutes)
  const visible = rangeProblem === null ? selectVisibleSnapshot(state, currentKey) : null
  const costCoverage = computeCostCoverage(visible === null ? [] : visible.result.breakdown)
  const filterOptions = selectFilterOptions(state)
  const pending = rangeProblem === null && selectPending(state, currentKey)
  const loadError = rangeProblem === null ? selectLoadError(state, currentKey) : null
  const pricingMeta = selectPricingMeta(state)
  const pricingText = pricingMeta.fetchedAt === null
    ? t('summary.pricingNotFetched')
    : t('summary.pricingUpdated', { time: formatDateTimeLocal(pricingMeta.fetchedAt) })
  const pricingDetail = pricingMeta.modelCount > 0
    ? t('summary.pricingModels', { count: pricingMeta.modelCount })
    : null
  const pricingInfo = pricingDetail === null ? pricingText : `${pricingText} · ${pricingDetail}`
  const pricingBusy = state.refreshingPricing
  const pricingLabel = pricingBusy
    ? t('action.updatingPricing')
    : pricingFeedback === 'updated'
      ? t('action.updatedPricing')
      : t('action.updatePricing')
  const pricingAriaLabel = pricingInfo === '' ? pricingLabel : `${pricingLabel}: ${pricingInfo}`
  const pricingError = state.pricingError

  return (
    <div className="dsh-ai-usage-page">
      <div className="dsh-ai-usage-scroll">
        <div className="dsh-ai-usage-content">
          <header className="dsh-ai-usage-heading">
            <h1>{t('page.title')}</h1>
            <div className="dsh-ai-usage-actions">
              <button
                type="button"
                className="dsh-ai-usage-button"
                onClick={() => { void handleRefreshPricing() }}
                disabled={pricingBusy}
                aria-busy={pricingBusy}
                aria-label={pricingAriaLabel}
                title={pricingInfo}
              >
                {pricingLabel}
              </button>
              <button
                type="button"
                className="dsh-ai-usage-button dsh-ai-usage-buttonPrimary"
                onClick={() => { setReloadTick(tick => tick + 1) }}
                disabled={pending || rangeProblem !== null}
              >
                {pending ? t('action.refreshingData') : t('action.refreshData')}
              </button>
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
                    onClick={() => { void handleRefreshPricing() }}
                  >
                    {t('action.retry')}
                  </button>
                </div>
              )}

          <FilterBar
            value={filter}
            filters={filterOptions}
            onChange={setFilter}
            t={t}
          />

          <div className="dsh-ai-usage-body" aria-busy={pending}>
            {visible === null
              ? (pending
                  ? <div className="dsh-ai-usage-loading" role="status">{t('page.loading')}</div>
                  : null)
              : (
                  <>
                    <SummaryCards
                      summary={visible.result.summary}
                      breakdown={visible.result.breakdown}
                      costCoverage={costCoverage}
                      t={t}
                    />
                    <UsageBarChart
                      series={visible.result.series}
                      granularity={visible.params.granularity}
                      metric={metric}
                      onMetricChange={setMetric}
                      costCoverage={costCoverage}
                      t={t}
                    />
                    <BreakdownTable rows={visible.result.breakdown} t={t} />
                  </>
                )}
          </div>
        </div>
      </div>
    </div>
  )
}
