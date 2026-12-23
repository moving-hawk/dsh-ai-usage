/**
 * Pure state and transition helpers for the usage dashboard query lifecycle.
 *
 * The page binds every successful result to the query key it was requested
 * with. The last successful snapshot stays on screen while a new query key
 * loads and is marked stale, while the latest successful filter options stay
 * available during loading or failures. Request sequence numbers make stale
 * responses unrepresentable as new state.
 */
import type {
  PricingRefreshResult,
  UsageFilterOptions,
  UsageGranularity,
  UsagePricingMeta,
  UsageQueryInput,
  UsageQueryParams,
  UsageQueryResult,
} from '../shared/types.ts'
import { WORKDIR_FILTER_UNCATEGORIZED } from '../shared/workdir.ts'
import { resolveQueryRange, type QuickRange } from './range.ts'

/** Exact inclusive time window of an hourly brush-to-zoom view. */
export interface UsageZoomBounds {
  startMs: number
  endMs: number
}

/** Filter fields that determine one query request. */
export interface UsageFilterInput {
  range: QuickRange
  granularity: UsageGranularity
  startDate: string
  endDate: string
  provider: string
  model: string
  /** `''` all workdirs, `'__uncategorized__'` uncategorized, else a normalized path. */
  workdir?: string
  /** Exact window of an active hourly zoom; intersects the outer range. */
  zoomBounds?: UsageZoomBounds | null
}

function activeZoomBounds(filter: UsageFilterInput): UsageZoomBounds | null {
  const zoom = filter.zoomBounds
  if (zoom === undefined || zoom === null) return null
  if (!Number.isFinite(zoom.startMs) || !Number.isFinite(zoom.endMs)) return null
  if (zoom.startMs > zoom.endMs) return null
  return { startMs: zoom.startMs, endMs: zoom.endMs }
}

/**
 * Serialize the query-defining filter fields plus the timezone offset. Quick
 * ranges deliberately omit the date inputs, which only apply to `custom`.
 * @param filter - current filter state.
 * @param tzOffsetMinutes - client timezone offset east of UTC in minutes.
 * @returns stable request key for snapshot binding.
 */
export function usageQueryKey(filter: UsageFilterInput, tzOffsetMinutes: number): string {
  const zoom = activeZoomBounds(filter)
  return JSON.stringify({
    range: filter.range,
    granularity: filter.granularity,
    ...(filter.range === 'custom' ? { startDate: filter.startDate, endDate: filter.endDate } : {}),
    ...(zoom === null ? {} : { zoomBounds: zoom }),
    provider: filter.provider,
    model: filter.model,
    workdir: filter.workdir ?? '',
    tzOffsetMinutes,
  })
}

/**
 * Build the Host RPC parameters for a filter at a point in time.
 * @param filter - current filter state.
 * @param now - reference epoch milliseconds for quick ranges.
 * @param tzOffsetMinutes - client timezone offset east of UTC in minutes.
 * @returns `usage.query` params, or `null` when custom dates are invalid and no request may be sent.
 */
export function buildUsageQueryParams(
  filter: UsageFilterInput,
  now: number,
  tzOffsetMinutes: number,
): UsageQueryInput | null {
  const workdir = workdirParamOf(filter.workdir)
  const zoom = activeZoomBounds(filter)
  const extras = {
    granularity: filter.granularity,
    tzOffsetMinutes,
    ...(filter.provider === '' ? {} : { provider: filter.provider }),
    ...(filter.model === '' ? {} : { model: filter.model }),
    ...(workdir === undefined ? {} : { workdir }),
  }
  // "All history" bounds are resolved by the Host from the ledger; legacy
  // clients that always send explicit bounds remain supported by the Host.
  if (filter.range === 'all' && zoom === null) {
    return {
      range: 'all',
      ...extras,
    }
  }
  const range = resolveQueryRange(filter, now)
  if (!range.ok) return null
  let startMs = range.startMs
  let endMs = range.endMs
  if (zoom !== null) {
    // The zoomed window is always intersected with the outer range so a
    // minute/hour bucket edge can never inspect data outside the view.
    startMs = Math.max(startMs, zoom.startMs)
    endMs = Math.min(endMs, zoom.endMs)
    if (startMs > endMs) return null
  }
  return {
    startMs,
    endMs,
    ...extras,
  }
}

/**
 * Build the Host RPC parameters for a chart brush selection. The brush only
 * narrows the time bounds; granularity, timezone, and the active provider /
 * model / workdir filters stay identical to the outer query.
 * @param filter - current filter state providing granularity and filters.
 * @param selection - inclusive brush bounds in epoch milliseconds.
 * @param tzOffsetMinutes - client timezone offset east of UTC in minutes.
 * @returns `usage.query` params for the selected local interval.
 */
export function buildBrushQueryParams(
  filter: Pick<UsageFilterInput, 'granularity' | 'provider' | 'model' | 'workdir'>,
  selection: { startMs: number; endMs: number },
  tzOffsetMinutes: number,
): UsageQueryParams {
  const workdir = workdirParamOf(filter.workdir)
  return {
    startMs: selection.startMs,
    endMs: selection.endMs,
    granularity: filter.granularity,
    tzOffsetMinutes,
    ...(filter.provider === '' ? {} : { provider: filter.provider }),
    ...(filter.model === '' ? {} : { model: filter.model }),
    ...(workdir === undefined ? {} : { workdir }),
  }
}

/**
 * Convert the UI workdir state to the RPC value: `undefined` (omitted) for
 * all workdirs, `''` for uncategorized, or the normalized path itself.
 */
function workdirParamOf(workdir: string | undefined): string | undefined {
  if (workdir === undefined || workdir === '') return undefined
  return workdir === WORKDIR_FILTER_UNCATEGORIZED ? '' : workdir
}

export interface QuerySnapshot {
  key: string
  params: UsageQueryInput
  result: UsageQueryResult
}

/** Snapshot chosen for display plus whether it predates the current key. */
export interface DisplayedSnapshot {
  snapshot: QuerySnapshot
  stale: boolean
}

export interface QueryStatus {
  key: string
  phase: 'loading' | 'ready' | 'error'
  message: string
}

export interface UsageQueryState {
  snapshot: QuerySnapshot | null
  status: QueryStatus
  latestSeq: number
  refreshingPricing: boolean
  pricingError: string | null
  /** Latest known pricing metadata, kept independently of query snapshots. */
  pricingMeta: UsagePricingMeta
  /** Advances when a pricing refresh supplies authoritative metadata. */
  pricingEpoch: number
  /** Pricing epoch captured when the in-flight query started. */
  queryPricingEpoch: number
}

export type UsageQueryAction =
  | { type: 'query/start'; key: string; seq: number }
  | {
      type: 'query/success'
      key: string
      seq: number
      params: UsageQueryInput
      result: UsageQueryResult
    }
  | { type: 'query/failure'; key: string; seq: number; message: string }
  | { type: 'pricing/start' }
  | { type: 'pricing/success'; meta: UsagePricingMeta }
  | { type: 'pricing/failure'; message: string }

/** Empty filter options shown before the first successful query. */
export const EMPTY_USAGE_FILTERS: UsageFilterOptions = {
  providers: [],
  models: [],
  modelsByProvider: {},
  workdirs: [],
}

/**
 * Create the initial query state before any request has been issued.
 * @returns fresh state with an empty snapshot and pending status key.
 */
export function createUsageQueryState(): UsageQueryState {
  return {
    snapshot: null,
    status: { key: '', phase: 'loading', message: '' },
    latestSeq: 0,
    refreshingPricing: false,
    pricingError: null,
    pricingMeta: { fetchedAt: null, modelCount: 0 },
    pricingEpoch: 0,
    queryPricingEpoch: 0,
  }
}

function newerPricingMeta(current: UsagePricingMeta, incoming: UsagePricingMeta): UsagePricingMeta {
  if (incoming.fetchedAt === null) return current
  if (current.fetchedAt === null) return incoming
  return incoming.fetchedAt > current.fetchedAt ? incoming : current
}

/**
 * Apply one lifecycle action. Late responses from superseded requests are
 * ignored so they can never overwrite a newer snapshot or status.
 * @param state - current state.
 * @param action - lifecycle action.
 * @returns next state (or the same object when an action is ignored).
 */
export function usageQueryReducer(state: UsageQueryState, action: UsageQueryAction): UsageQueryState {
  switch (action.type) {
    case 'query/start':
      if (action.seq <= state.latestSeq) return state
      return {
        ...state,
        latestSeq: action.seq,
        queryPricingEpoch: state.pricingEpoch,
        status: { key: action.key, phase: 'loading', message: '' },
      }
    case 'query/success': {
      if (action.seq !== state.latestSeq || action.key !== state.status.key) return state
      const incomingMeta = action.result.pricingMeta
      // A query started before a pricing refresh must never backfill the newer
      // metadata; when the epochs match, only strictly newer Host metadata wins.
      const pricingMeta = state.queryPricingEpoch === state.pricingEpoch
        ? newerPricingMeta(state.pricingMeta, incomingMeta)
        : state.pricingMeta
      const result = pricingMeta.fetchedAt === incomingMeta.fetchedAt
        && pricingMeta.modelCount === incomingMeta.modelCount
        ? action.result
        : { ...action.result, pricingMeta }
      return {
        ...state,
        snapshot: { key: action.key, params: action.params, result },
        pricingMeta,
        status: { key: action.key, phase: 'ready', message: '' },
      }
    }
    case 'query/failure':
      if (action.seq !== state.latestSeq || action.key !== state.status.key) return state
      return {
        ...state,
        status: { key: action.key, phase: 'error', message: action.message },
      }
    case 'pricing/start':
      return { ...state, refreshingPricing: true, pricingError: null }
    case 'pricing/success': {
      const snapshot = state.snapshot === null
        ? null
        : {
            ...state.snapshot,
            result: { ...state.snapshot.result, pricingMeta: action.meta },
          }
      return {
        ...state,
        refreshingPricing: false,
        pricingError: null,
        pricingMeta: action.meta,
        pricingEpoch: state.pricingEpoch + 1,
        snapshot,
      }
    }
    case 'pricing/failure':
      // Keep the existing snapshot: the previous cached catalog stays usable.
      return { ...state, refreshingPricing: false, pricingError: action.message }
    default:
      return state
  }
}

/**
 * Filter options for the dropdowns. Kept from the latest successful snapshot
 * even while a new query key is loading or has failed.
 * @param state - current state.
 * @returns available provider/model filters.
 */
export function selectFilterOptions(state: UsageQueryState): UsageFilterOptions {
  return state.snapshot?.result.filters ?? EMPTY_USAGE_FILTERS
}

/**
 * The successful snapshot to render for a query key. The last good result
 * stays on screen while a new query key loads so the page does not flash an
 * empty layout; `stale` marks a snapshot from a previous key.
 * @param state - current state.
 * @param key - currently requested query key.
 * @returns displayed snapshot with staleness, or `null` before any success.
 */
export function selectVisibleSnapshot(state: UsageQueryState, key: string): DisplayedSnapshot | null {
  if (state.snapshot === null) return null
  return { snapshot: state.snapshot, stale: state.snapshot.key !== key }
}

/**
 * Load error message for the current key, if the latest attempt failed.
 * @param state - current state.
 * @param key - currently requested query key.
 * @returns error message, or `null`.
 */
export function selectLoadError(state: UsageQueryState, key: string): string | null {
  return state.status.key === key && state.status.phase === 'error' ? state.status.message : null
}

/**
 * Pricing catalog metadata for the header details. This is independent of the
 * current query snapshot, so a successful refresh remains visible even without
 * a re-query (invalid custom dates) or when the re-query fails.
 * @param state - current state.
 * @returns latest known pricing metadata.
 */
export function selectPricingMeta(state: UsageQueryState): UsagePricingMeta {
  return state.pricingMeta
}

/**
 * Whether the current key is waiting on a query. A status for another key is
 * treated as pending until the effect starts the new request.
 * @param state - current state.
 * @param key - currently requested query key.
 * @returns true while loading or awaiting the new request.
 */
export function selectPending(state: UsageQueryState, key: string): boolean {
  return state.status.key !== key || state.status.phase === 'loading'
}

/**
 * The Host wraps a failed catalog refresh in an RPC success envelope with an
 * inner `ok: false`; only a truthy inner `ok` means the catalog refreshed.
 * @param result - payload of `pricing.refresh`.
 * @returns whether the refresh succeeded.
 */
export function pricingRefreshSucceeded(result: PricingRefreshResult): boolean {
  return result.ok === true
}
