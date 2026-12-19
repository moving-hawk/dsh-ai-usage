/**
 * The AI usage dashboard page: headings and refresh actions, filter bar,
 * summary cards, trend chart, and provider/model breakdown table.
 */
import { useEffect, useReducer, useRef, useState } from 'react'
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
  selectVisibleSnapshot,
  usageQueryKey,
  usageQueryReducer,
} from '../usage-state.ts'
import { BreakdownTable } from './BreakdownTable.tsx'
import { FilterBar, type FilterBarValue } from './FilterBar.tsx'
import { SummaryCards } from './SummaryCards.tsx'
import { UsageLineChart } from './UsageLineChart.tsx'

export interface UsagePageProps {
  /** Locale translator injected by the slot's `locale` registration. */
  t: Translate
  /** Host connection injected by the main slot registration. */
  connection: RpcConnection
}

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
    dispatch({ type: 'pricing/start' })
    try {
      const refreshed = await refreshPricing({ connection }, true)
      // The Host returns `{ ok: false }` inside a successful RPC envelope when
      // the fetch fails; keep the current snapshot (old cache) and report it.
      if (!pricingRefreshSucceeded(refreshed)) {
        dispatch({ type: 'pricing/failure', message: '' })
        return
      }
      dispatch({ type: 'pricing/success' })
      setReloadTick(tick => tick + 1)
    } catch (cause: unknown) {
      dispatch({ type: 'pricing/failure', message: messageOf(cause) })
    } finally {
      pricingInFlight.current = false
    }
  }

  const rangeProblem = customRangeProblem(filter)
  const currentKey = usageQueryKey(filter, tzOffsetMinutes)
  const visible = rangeProblem === null ? selectVisibleSnapshot(state, currentKey) : null
  const filterOptions = selectFilterOptions(state)
  const pending = rangeProblem === null && selectPending(state, currentKey)
  const loadError = rangeProblem === null ? selectLoadError(state, currentKey) : null
  const pricingError = state.pricingError
  const errorKind = loadError !== null ? 'load' : pricingError !== null ? 'pricing' : null
  const errorMessage = loadError !== null ? loadError : pricingError ?? ''

  const handleRetry = (): void => {
    if (loadError === null && pricingError !== null) {
      void handleRefreshPricing()
      return
    }
    setReloadTick(tick => tick + 1)
  }

  return (
    <div className="dsh-ai-usage-page">
      <div className="dsh-ai-usage-scroll">
        <div className="dsh-ai-usage-content">
          <header className="dsh-ai-usage-heading">
            <div className="dsh-ai-usage-headingText">
              <h1>{t('page.title')}</h1>
              <p className="dsh-ai-usage-subtitle">{t('page.subtitle')}</p>
            </div>
            <div className="dsh-ai-usage-actions">
              <button
                type="button"
                className="dsh-ai-usage-button"
                onClick={() => { void handleRefreshPricing() }}
                disabled={state.refreshingPricing}
              >
                {state.refreshingPricing ? t('action.refreshingPricing') : t('action.refreshPricing')}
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

          {errorKind === null
            ? null
            : (
                <div className="dsh-ai-usage-error" role="alert">
                  <span className="dsh-ai-usage-errorText">
                    {errorKind === 'pricing' ? t('page.pricingError') : t('page.loadError')}
                    {errorMessage === ''
                      ? null
                      : <span className="dsh-ai-usage-errorDetail">{` ${errorMessage}`}</span>}
                  </span>
                  <button type="button" className="dsh-ai-usage-button" onClick={handleRetry}>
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
                      pricingMeta={visible.result.pricingMeta}
                      t={t}
                    />
                    <UsageLineChart
                      series={visible.result.series}
                      granularity={visible.params.granularity}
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
