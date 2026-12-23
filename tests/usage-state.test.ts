import test from 'node:test'
import assert from 'node:assert/strict'
import type { PricingRefreshResult, UsageQueryParams, UsageQueryResult } from '../src/shared/types.ts'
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
  type UsageFilterInput,
  type UsageQueryState,
} from '../src/client/usage-state.ts'
import { queryUsage } from '../src/host/query.ts'
import { ModelMatcher } from '../src/host/matcher.ts'

const TZ = 480

function filter(overrides: Partial<UsageFilterInput> = {}): UsageFilterInput {
  return {
    range: '24h',
    granularity: 'hour',
    startDate: '2025-01-01',
    endDate: '2025-01-07',
    provider: '',
    model: '',
    ...overrides,
  }
}

function result(tag: string): UsageQueryResult {
  return {
    summary: {
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
      requests: 0,
      totalTokens: 0,
      costUsd: 0,
      cacheHitRate: 0,
    },
    series: [],
    breakdown: [],
    filters: {
      providers: [`${tag}-provider`],
      models: [`${tag}-model`],
      modelsByProvider: { [`${tag}-provider`]: [`${tag}-model`] },
    },
    pricingMeta: { fetchedAt: null, modelCount: 0 },
  }
}

function params(key: string): UsageQueryParams {
  return {
    startMs: 1,
    endMs: 2,
    granularity: 'hour',
    tzOffsetMinutes: TZ,
    provider: key,
  }
}

function seededState(): { state: UsageQueryState; keyA: string; keyB: string } {
  const keyA = usageQueryKey(filter({ provider: 'a' }), TZ)
  const keyB = usageQueryKey(filter({ provider: 'b' }), TZ)
  let state = createUsageQueryState()
  state = usageQueryReducer(state, { type: 'query/start', key: keyA, seq: 1 })
  state = usageQueryReducer(state, {
    type: 'query/success',
    key: keyA,
    seq: 1,
    params: params('a'),
    result: result('a'),
  })
  return { state, keyA, keyB }
}

test('query key changes with every request-defining filter dimension', () => {
  const base = filter({ range: 'custom', startDate: '2025-01-02', endDate: '2025-01-04' })
  assert.equal(usageQueryKey(base, TZ), usageQueryKey({ ...base }, TZ))
  assert.notEqual(usageQueryKey(base, TZ), usageQueryKey({ ...base, range: '7d' }, TZ))
  assert.notEqual(usageQueryKey(base, TZ), usageQueryKey({ ...base, granularity: 'day' }, TZ))
  assert.notEqual(usageQueryKey(base, TZ), usageQueryKey({ ...base, provider: 'openai' }, TZ))
  assert.notEqual(usageQueryKey(base, TZ), usageQueryKey({ ...base, model: 'gpt-4o' }, TZ))
  assert.notEqual(usageQueryKey(base, TZ), usageQueryKey({ ...base, startDate: '2025-01-03' }, TZ))
  assert.notEqual(usageQueryKey(base, TZ), usageQueryKey({ ...base, endDate: '2025-01-05' }, TZ))
  assert.notEqual(usageQueryKey(base, TZ), usageQueryKey(base, 0))
})

test('24h preset passes UTC hour floor minus 23h and yields exactly 24 points', () => {
  const now = new Date(2025, 0, 15, 12, 30, 10, 0).getTime()
  const tzOffsetMinutes = -new Date(now).getTimezoneOffset()
  const built = buildUsageQueryParams(filter({ range: '24h', granularity: 'hour' }), now, tzOffsetMinutes)
  assert.ok(built !== null)
  if (built === null) return
  const hourMs = 3_600_000
  assert.equal(built.startMs, Math.floor(now / hourMs) * hourMs - 23 * hourMs)
  assert.equal(built.endMs, now)
  assert.equal(built.granularity, 'hour')
  const queried = queryUsage(
    [],
    new ModelMatcher([]),
    { fetchedAt: null, modelCount: 0 },
    built,
  )
  assert.equal(queried.series.length, 24)
})

test('buildUsageQueryParams omits empty filters and refuses invalid custom dates', () => {
  const now = new Date(2025, 0, 15, 12, 30).getTime()
  const plain = buildUsageQueryParams(filter(), now, TZ)
  assert.ok(plain !== null)
  if (plain === null) return
  assert.equal('provider' in plain, false)
  assert.equal('model' in plain, false)

  const filtered = buildUsageQueryParams(filter({ provider: 'openai', model: 'gpt-4o' }), now, TZ)
  assert.ok(filtered !== null)
  if (filtered !== null) {
    assert.equal(filtered.provider, 'openai')
    assert.equal(filtered.model, 'gpt-4o')
  }

  const missing = filter({ range: 'custom', startDate: '', endDate: '2025-01-04' })
  const inverted = filter({ range: 'custom', startDate: '2025-01-04', endDate: '2025-01-02' })
  assert.equal(buildUsageQueryParams(missing, now, TZ), null)
  assert.equal(buildUsageQueryParams(inverted, now, TZ), null)
})

test('all history sends the range preset without fabricated start/end bounds', () => {
  const now = new Date(2025, 0, 15, 12, 30).getTime()
  assert.deepEqual(
    buildUsageQueryParams(filter({ range: 'all', granularity: 'day' }), now, TZ),
    { range: 'all', granularity: 'day', tzOffsetMinutes: TZ },
  )
  assert.deepEqual(
    buildUsageQueryParams(
      filter({ range: 'all', granularity: 'hour', provider: 'openai', model: 'gpt-4o' }),
      now,
      TZ,
    ),
    {
      range: 'all',
      granularity: 'hour',
      tzOffsetMinutes: TZ,
      provider: 'openai',
      model: 'gpt-4o',
    },
  )
  const queryKeyAll = usageQueryKey(filter({ range: 'all' }), TZ)
  assert.notEqual(queryKeyAll, usageQueryKey(filter({ range: '30d' }), TZ))
  assert.notEqual(queryKeyAll, usageQueryKey(filter({ range: 'custom' }), TZ))
})

test('zoomBounds uses the exact hourly window intersected with the outer range', () => {
  const now = new Date(2025, 0, 15, 12, 30).getTime()
  const base = filter({
    range: 'custom',
    startDate: '2025-01-02',
    endDate: '2025-01-04',
    granularity: 'hour',
  })
  const outerStart = new Date(2025, 0, 2, 0, 0, 0, 0).getTime()
  const outerEnd = new Date(2025, 0, 4, 23, 59, 59, 999).getTime()

  // A zoom window wider than the outer custom dates is clamped on both ends.
  const clamped = buildUsageQueryParams({
    ...base,
    zoomBounds: {
      startMs: new Date(2025, 0, 1, 10, 0, 0, 0).getTime(),
      endMs: new Date(2025, 0, 5, 12, 0, 0, 0).getTime(),
    },
  }, now, TZ)
  assert.ok(clamped !== null)
  assert.equal(clamped.startMs, outerStart)
  assert.equal(clamped.endMs, outerEnd)
  assert.equal(clamped.granularity, 'hour')

  // An inner hourly window keeps its exact millisecond bounds.
  const innerStart = new Date(2025, 0, 3, 8, 0, 0, 0).getTime()
  const innerEnd = new Date(2025, 0, 3, 14, 59, 59, 999).getTime()
  const inner = buildUsageQueryParams({
    ...base,
    zoomBounds: { startMs: innerStart, endMs: innerEnd },
  }, now, TZ)
  assert.ok(inner !== null)
  assert.equal(inner.startMs, innerStart)
  assert.equal(inner.endMs, innerEnd)
  assert.equal(inner.granularity, 'hour')

  // The all-history preset switches to explicit bounds when zoomed, clamped
  // to the outer "up to now" boundary.
  const allZoom = buildUsageQueryParams(
    filter({
      range: 'all',
      granularity: 'hour',
      zoomBounds: { startMs: outerStart, endMs: now + 3_600_000 },
    }),
    now,
    TZ,
  )
  assert.ok(allZoom !== null)
  if (allZoom !== null) {
    assert.equal('range' in allZoom, false)
    assert.equal(allZoom.startMs, outerStart)
    assert.equal(allZoom.endMs, now)
    assert.equal(allZoom.granularity, 'hour')
  }

  // Invalid custom dates still refuse a zoomed request.
  assert.equal(buildUsageQueryParams({
    ...filter({ range: 'custom', startDate: '', endDate: '2025-01-04' }),
    zoomBounds: { startMs: innerStart, endMs: innerEnd },
  }, now, TZ), null)

  // The key distinguishes zoomed windows and keeps the outer range digest.
  const zoomA = { ...base, zoomBounds: { startMs: innerStart, endMs: innerEnd } }
  const zoomB = { ...base, zoomBounds: { startMs: innerStart, endMs: innerEnd + 3_600_000 } }
  assert.notEqual(usageQueryKey(base, TZ), usageQueryKey(zoomA, TZ))
  assert.notEqual(usageQueryKey(zoomA, TZ), usageQueryKey(zoomB, TZ))
})

test('successful snapshots stay displayed while a new key loads and are marked stale', () => {
  const { state: seeded, keyA, keyB } = seededState()
  const initial = selectVisibleSnapshot(seeded, keyA)
  assert.equal(initial?.stale, false)
  assert.equal(initial?.snapshot.result.filters.providers[0], 'a-provider')
  assert.deepEqual(selectFilterOptions(seeded).providers, ['a-provider'])

  const loadingB = usageQueryReducer(seeded, { type: 'query/start', key: keyB, seq: 2 })
  // Old data stays rendered (dimmed by the page) while the new key loads.
  const displayedB = selectVisibleSnapshot(loadingB, keyB)
  assert.ok(displayedB)
  assert.equal(displayedB?.stale, true)
  assert.equal(displayedB?.snapshot.result.filters.providers[0], 'a-provider')
  // Filter options stay available while B loads.
  assert.deepEqual(selectFilterOptions(loadingB).providers, ['a-provider'])
  assert.equal(selectPending(loadingB, keyB), true)
  assert.equal(selectLoadError(loadingB, keyB), null)

  // A response for an older request cannot overwrite the displayed snapshot.
  const stale = usageQueryReducer(loadingB, {
    type: 'query/success',
    key: keyA,
    seq: 1,
    params: params('a'),
    result: result('stale'),
  })
  assert.equal(stale, loadingB)
  const stillStale = selectVisibleSnapshot(stale, keyB)
  assert.equal(stillStale?.stale, true)
  assert.equal(stillStale?.snapshot.result.filters.providers[0], 'a-provider')

  const successB = usageQueryReducer(loadingB, {
    type: 'query/success',
    key: keyB,
    seq: 2,
    params: { ...params('b'), granularity: 'day' },
    result: result('b'),
  })
  const visibleB = selectVisibleSnapshot(successB, keyB)
  assert.equal(visibleB?.stale, false)
  assert.equal(visibleB?.snapshot.result.filters.providers[0], 'b-provider')
  assert.equal(visibleB?.snapshot.params.granularity, 'day')
  assert.equal(visibleB?.snapshot.params.provider, 'b')
  assert.equal(selectPending(successB, keyB), false)
})

test('a failed query for a new key keeps filter options and the stale snapshot', () => {
  const { state: seeded, keyA } = seededState()
  const keyC = usageQueryKey(filter({ provider: 'c' }), TZ)
  let state = usageQueryReducer(seeded, { type: 'query/start', key: keyC, seq: 2 })
  const staleFailure = usageQueryReducer(state, { type: 'query/failure', key: keyA, seq: 1, message: 'old' })
  assert.equal(staleFailure, state)
  state = usageQueryReducer(state, { type: 'query/failure', key: keyC, seq: 2, message: 'boom' })
  const failed = selectVisibleSnapshot(state, keyC)
  assert.equal(failed?.stale, true)
  assert.equal(failed?.snapshot.result.filters.providers[0], 'a-provider')
  assert.deepEqual(selectFilterOptions(state).providers, ['a-provider'])
  assert.equal(selectLoadError(state, keyC), 'boom')
  assert.equal(selectPending(state, keyC), false)
  // The previous snapshot stays available for its own key as well.
  assert.equal(selectVisibleSnapshot(state, keyA)?.stale, false)
  assert.equal(selectVisibleSnapshot(state, keyA)?.snapshot.result.filters.providers[0], 'a-provider')
})

test('pricing inner ok:false is treated as failure and keeps the old snapshot usable', () => {
  const failed: PricingRefreshResult = { ok: false, modelCount: 1, fetchedAt: 100, fromCache: true }
  const succeeded: PricingRefreshResult = { ok: true, modelCount: 2, fetchedAt: 200, fromCache: false }
  assert.equal(pricingRefreshSucceeded(failed), false)
  assert.equal(pricingRefreshSucceeded(succeeded), true)

  const { state: seeded, keyA } = seededState()
  let state = usageQueryReducer(seeded, { type: 'pricing/start' })
  assert.equal(state.refreshingPricing, true)
  assert.equal(state.pricingError, null)

  // Inner `{ ok: false }` reports no detail; the page renders its localized message.
  state = usageQueryReducer(state, { type: 'pricing/failure', message: '' })
  assert.equal(state.refreshingPricing, false)
  assert.notEqual(state.pricingError, null)
  assert.equal(state.pricingError, '')
  assert.equal(selectVisibleSnapshot(state, keyA)?.snapshot.result.filters.providers[0], 'a-provider')
  assert.equal(selectPending(state, keyA), false)

  state = usageQueryReducer(state, { type: 'pricing/start' })
  assert.equal(state.pricingError, null)
  state = usageQueryReducer(state, { type: 'pricing/failure', message: 'offline' })
  assert.equal(state.pricingError, 'offline')
  assert.equal(selectVisibleSnapshot(state, keyA)?.snapshot.result.filters.providers[0], 'a-provider')

  state = usageQueryReducer(state, { type: 'pricing/start' })
  state = usageQueryReducer(state, { type: 'pricing/success', meta: { fetchedAt: 200, modelCount: 2 } })
  assert.equal(state.refreshingPricing, false)
  assert.equal(state.pricingError, null)
  assert.equal(selectVisibleSnapshot(state, keyA)?.snapshot.result.filters.providers[0], 'a-provider')
})

test('pricing refresh success retains returned metadata and stale queries cannot overwrite it', () => {
  const keyA = usageQueryKey(filter({ provider: 'a' }), TZ)
  const keyB = usageQueryKey(filter({ provider: 'b' }), TZ)
  const keyC = usageQueryKey(filter({ provider: 'c' }), TZ)
  const keyD = usageQueryKey(filter({ provider: 'd' }), TZ)
  const withMeta = (tag: string, fetchedAt: number | null, modelCount: number): UsageQueryResult => ({
    ...result(tag),
    pricingMeta: { fetchedAt, modelCount },
  })

  let state = createUsageQueryState()
  assert.deepEqual(selectPricingMeta(state), { fetchedAt: null, modelCount: 0 })
  state = usageQueryReducer(state, { type: 'query/start', key: keyA, seq: 1 })
  state = usageQueryReducer(state, {
    type: 'query/success',
    key: keyA,
    seq: 1,
    params: params('a'),
    result: withMeta('a', 100, 2),
  })
  assert.deepEqual(selectPricingMeta(state), { fetchedAt: 100, modelCount: 2 })

  // A query starts before the pricing refresh (epoch 0).
  state = usageQueryReducer(state, { type: 'query/start', key: keyB, seq: 2 })
  state = usageQueryReducer(state, { type: 'pricing/start' })
  state = usageQueryReducer(state, { type: 'pricing/success', meta: { fetchedAt: 500, modelCount: 7 } })
  assert.deepEqual(selectPricingMeta(state), { fetchedAt: 500, modelCount: 7 })
  // The retained snapshot metadata follows the refreshed catalog metadata.
  assert.deepEqual(selectVisibleSnapshot(state, keyA)?.snapshot.result.pricingMeta, { fetchedAt: 500, modelCount: 7 })

  // The pre-refresh query response must not backfill old pricing metadata.
  state = usageQueryReducer(state, {
    type: 'query/success',
    key: keyB,
    seq: 2,
    params: params('b'),
    result: withMeta('b', 100, 2),
  })
  assert.deepEqual(selectPricingMeta(state), { fetchedAt: 500, modelCount: 7 })
  assert.deepEqual(selectVisibleSnapshot(state, keyB)?.snapshot.result.pricingMeta, { fetchedAt: 500, modelCount: 7 })

  // A query started after the refresh can accept strictly newer Host metadata.
  state = usageQueryReducer(state, { type: 'query/start', key: keyC, seq: 3 })
  state = usageQueryReducer(state, {
    type: 'query/success',
    key: keyC,
    seq: 3,
    params: params('c'),
    result: withMeta('c', 700, 8),
  })
  assert.deepEqual(selectPricingMeta(state), { fetchedAt: 700, modelCount: 8 })

  // Same-or-older metadata still cannot regress the retained value.
  state = usageQueryReducer(state, { type: 'query/start', key: keyD, seq: 4 })
  state = usageQueryReducer(state, {
    type: 'query/success',
    key: keyD,
    seq: 4,
    params: params('d'),
    result: withMeta('d', 600, 3),
  })
  assert.deepEqual(selectPricingMeta(state), { fetchedAt: 700, modelCount: 8 })
  assert.deepEqual(selectVisibleSnapshot(state, keyD)?.snapshot.result.pricingMeta, { fetchedAt: 700, modelCount: 8 })
})
