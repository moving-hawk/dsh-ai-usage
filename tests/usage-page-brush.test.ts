import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  createHooks,
  createJsxRuntime,
  createLoader,
  findAllElements,
  findElement,
  type JsxElement,
} from './support/tsx-harness.ts'
import { installFakeBrowser, keyEvent } from './support/fake-browser.ts'
import { formatDateInput } from '../src/client/range.ts'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))
const HOUR_MS = 3_600_000

interface DeferredCall {
  method: string
  payload: unknown
  resolve: (value: unknown) => void
  reject: (reason?: unknown) => void
}

function summaryOf(totalTokens: number, costUsd: number) {
  return {
    inputTokens: totalTokens,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 1,
    totalTokens,
    costUsd,
    cacheHitRate: 0,
  }
}

function seriesOf(bucketMsList: number[], totalTokens: number) {
  return bucketMsList.map(bucketMs => ({
    bucketMs,
    inputTokens: totalTokens,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 1,
    totalTokens,
    costUsd: 1,
  }))
}

function breakdownOf(provider: string, totalTokens: number) {
  return [{
    provider,
    model: `${provider}-model`,
    inputTokens: totalTokens,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 1,
    totalTokens,
    costUsd: 1,
    matchType: 'exact',
    pricingStatus: 'matched',
    isReferencePrice: false,
  }]
}

function resultOf(options: {
  totalTokens: number
  costUsd?: number
  provider: string
  bucketMs?: number[]
  seriesTokens?: number
}) {
  return {
    summary: summaryOf(options.totalTokens, options.costUsd ?? 1),
    series: seriesOf(options.bucketMs ?? [0], options.seriesTokens ?? options.totalTokens),
    breakdown: breakdownOf(options.provider, options.totalTokens),
    filters: { providers: [options.provider], models: [`${options.provider}-model`], modelsByProvider: {} },
    pricingMeta: { fetchedAt: 100, modelCount: 1 },
  }
}

function setupPage() {
  const calls: DeferredCall[] = []
  const connection = {
    rpc: {
      call: (_channel: string, method: string, payload: unknown) => new Promise<unknown>((resolve, reject) => {
        calls.push({ method, payload, resolve, reject })
      }),
    },
  }
  const hooks = createHooks()
  const load = createLoader(hooks.react, createJsxRuntime())
  const { UsagePage } = load(path.join(projectRoot, 'src/client/components/UsagePage.tsx')).exports as {
    UsagePage: (props: unknown) => unknown
  }
  const props = { t: (key: string) => key, connection }
  const flush = async (): Promise<void> => {
    for (let index = 0; index < 8; index += 1) await Promise.resolve()
  }
  return {
    calls,
    hooks,
    flush,
    render: () => hooks.render(UsagePage, props),
    dispose: () => hooks.dispose(),
  }
}

type Page = ReturnType<typeof setupPage>

async function resolveCall(page: Page, index: number, value: unknown): Promise<void> {
  page.calls[index]!.resolve({ ok: true, value })
  await page.flush()
}

function brushSelectionOf(series: Array<{ bucketMs: number }>, startIndex: number, endIndex: number) {
  return {
    startIndex,
    endIndex,
    startMs: series[startIndex]!.bucketMs,
    endMs: series[endIndex]!.bucketMs + HOUR_MS - 1,
  }
}

async function setupOuterResolved(page: Page, bucketPlan: number[] | number = 1) {
  let tree = page.render()
  const outerQuery = page.calls[0]!.payload as { startMs?: number; endMs?: number }
  const startMs = typeof outerQuery.startMs === 'number' ? outerQuery.startMs : 0
  const bucketMsList = typeof bucketPlan === 'number'
    ? Array.from({ length: Math.max(1, bucketPlan) }, (_, index) => startMs + index * HOUR_MS)
    : bucketPlan
  const outer = resultOf({
    totalTokens: 1000,
    costUsd: 10,
    provider: 'outer-provider',
    bucketMs: bucketMsList,
  })
  await resolveCall(page, 0, outer)
  tree = page.render()
  return { tree, outer }
}

function chartOf(tree: unknown): JsxElement {
  const chart = findElement(tree, 'UsageBarChart')
  assert.ok(chart)
  return chart!
}

function filterBarOf(tree: unknown): JsxElement {
  const bar = findElement(tree, 'FilterBar')
  assert.ok(bar)
  return bar!
}

function summaryPillsOf(tree: unknown): JsxElement {
  const pills = findElement(tree, 'SummaryPills')
  assert.ok(pills)
  return pills!
}

function breakdownTableOf(tree: unknown): JsxElement {
  const table = findElement(tree, 'BreakdownTable')
  assert.ok(table)
  return table!
}

function refreshButtonOf(tree: unknown): JsxElement {
  const button = findAllElements(tree, element => element.type === 'button'
    && typeof element.props.className === 'string'
    && element.props.className.split(/\s+/).includes('dsh-ai-usage-refreshButton'))[0]
  assert.ok(button)
  return button!
}

async function applyBrush(page: Page, selection: ReturnType<typeof brushSelectionOf>, brushResult: unknown) {
  chartOf(page.render()).props.onBrushChange(selection)
  page.render()
  const brushCall = page.calls.at(-1)!
  assert.equal(brushCall.method, 'usage.query')
  brushCall.resolve({ ok: true, value: brushResult })
  await page.flush()
  return page.render()
}

test('a brush updates the summary and table from a local query while the chart keeps the outer series', async () => {
  const browser = installFakeBrowser()
  try {
    const page = setupPage()
    const { tree: firstTree } = await setupOuterResolved(page)
    void firstTree

    // Narrow the filters first so the local query must carry all of them.
    const bar = filterBarOf(page.render())
    bar.props.onChange({
      ...bar.props.value,
      granularity: 'day',
      provider: 'openai',
      model: 'gpt-4o',
      workdir: '/repo/app',
    })
    page.render()
    const outerQuery = page.calls[1]!.payload as { startMs: number; endMs: number }
    const outerSeries = seriesOf([outerQuery.startMs, outerQuery.startMs + HOUR_MS], 300)
    const outer = resultOf({
      totalTokens: 900,
      costUsd: 9,
      provider: 'outer-provider',
      bucketMs: outerSeries.map(point => point.bucketMs),
      seriesTokens: 300,
    })
    assert.equal(page.calls.length, 2)
    await resolveCall(page, 1, outer)
    let tree = page.render()

    const selection = {
      startIndex: 0,
      endIndex: 1,
      startMs: outerSeries[0]!.bucketMs,
      endMs: outerSeries[1]!.bucketMs + HOUR_MS - 1,
    }
    const brush = resultOf({ totalTokens: 77, costUsd: 7, provider: 'brush-provider' })
    assert.equal(page.calls.length, 2)
    chartOf(tree).props.onBrushChange(selection)
    tree = page.render()
    assert.equal(page.calls.length, 3)
    assert.equal(page.calls[2]!.method, 'usage.query')
    assert.deepEqual(page.calls[2]!.payload, {
      startMs: selection.startMs,
      endMs: selection.endMs,
      granularity: 'day',
      tzOffsetMinutes: -new Date().getTimezoneOffset(),
      provider: 'openai',
      model: 'gpt-4o',
      workdir: '/repo/app',
    })
    // While the local query is pending the outer summary remains visible.
    assert.equal((summaryPillsOf(tree).props.summary as { totalTokens: number }).totalTokens, 900)

    page.calls[2]!.resolve({ ok: true, value: brush })
    await page.flush()
    tree = page.render()
    assert.deepEqual(summaryPillsOf(tree).props.summary, brush.summary)
    assert.deepEqual(breakdownTableOf(tree).props.rows, brush.breakdown)
    const chart = chartOf(tree)
    assert.deepEqual(chart.props.series, outer.series, 'the chart keeps the full outer series')
    assert.deepEqual(chart.props.breakdown, outer.breakdown,
      'the chart legend still matches the outer breakdown')
    assert.equal(chart.props.granularity, 'day')
    assert.deepEqual(chart.props.brushSelection, selection)
    assert.equal(filterBarOf(tree).props.brushActive, true)
    assert.equal(typeof filterBarOf(tree).props.onClearBrush, 'function')

    // Clearing restores the outer summary/table immediately, without a new request.
    const callsBeforeClear = page.calls.length
    filterBarOf(tree).props.onClearBrush()
    tree = page.render()
    assert.equal(page.calls.length, callsBeforeClear, 'clearing must not re-query the outer range')
    assert.deepEqual(summaryPillsOf(tree).props.summary, outer.summary)
    assert.deepEqual(breakdownTableOf(tree).props.rows, outer.breakdown)
    assert.equal(chartOf(tree).props.brushSelection, null)
    assert.equal(filterBarOf(tree).props.brushActive, false)
    page.dispose()
  } finally {
    browser.restore()
  }
})

test('a matched local brush result feeds the legend breakdown and clearing restores the outer one', async () => {
  const browser = installFakeBrowser()
  try {
    const page = setupPage()
    const { tree, outer } = await setupOuterResolved(page, 3)
    assert.equal(chartOf(tree).props.legendBreakdown, undefined,
      'without a brush the legend keeps using the outer breakdown')

    const selection = brushSelectionOf(outer.series, 0, 1)
    const brush = resultOf({ totalTokens: 77, costUsd: 7, provider: 'brush-provider' })
    chartOf(tree).props.onBrushChange(selection)
    let next = page.render()
    // While the local query is in flight the legend must not borrow stale data.
    assert.equal(chartOf(next).props.legendBreakdown, undefined)
    assert.deepEqual(chartOf(next).props.breakdown, outer.breakdown)
    assert.equal(page.calls.at(-1)!.method, 'usage.query')

    page.calls.at(-1)!.resolve({ ok: true, value: brush })
    await page.flush()
    next = page.render()
    const chart = chartOf(next)
    assert.deepEqual(chart.props.legendBreakdown, brush.breakdown,
      'legend hover totals follow the brushed local breakdown')
    assert.deepEqual(chart.props.legendBreakdown, breakdownTableOf(next).props.rows,
      'legend hover totals match the breakdown table rows')
    assert.deepEqual(summaryPillsOf(next).props.summary, brush.summary)
    assert.deepEqual(chart.props.breakdown, outer.breakdown,
      'legend colors and ordering still come from the outer breakdown')
    assert.deepEqual(chart.props.series, outer.series)
    assert.deepEqual(chart.props.brushSelection, selection)

    // Clearing restores the outer breakdown for legend hover totals.
    filterBarOf(next).props.onClearBrush()
    next = page.render()
    assert.equal(chartOf(next).props.legendBreakdown, undefined)
    assert.deepEqual(chartOf(next).props.breakdown, outer.breakdown)
    assert.deepEqual(breakdownTableOf(next).props.rows, outer.breakdown)
    page.dispose()
  } finally {
    browser.restore()
  }
})

test('a local brush result from a newer filter never pairs with a stale outer snapshot when the outer query fails', async () => {
  const browser = installFakeBrowser()
  try {
    const page = setupPage()
    const outerA = resultOf({
      totalTokens: 1000,
      provider: 'provider-a',
      bucketMs: [0, HOUR_MS, 2 * HOUR_MS, 3 * HOUR_MS],
      seriesTokens: 250,
    })
    page.render()
    await resolveCall(page, 0, outerA)
    let tree = page.render()

    const selection = brushSelectionOf(outerA.series, 1, 2)
    const localA = resultOf({ totalTokens: 500, provider: 'provider-a' })
    tree = await applyBrush(page, selection, localA)
    assert.deepEqual(summaryPillsOf(tree).props.summary, localA.summary)
    assert.deepEqual(breakdownTableOf(tree).props.rows, localA.breakdown)

    // Switch provider: both a new outer request and a new local brush request fire.
    const callsBeforeSwitch = page.calls.length
    filterBarOf(tree).props.onChange({
      ...filterBarOf(tree).props.value,
      provider: 'provider-b',
    })
    tree = page.render()
    assert.equal(page.calls.length, callsBeforeSwitch + 2)
    const outerBCall = page.calls[callsBeforeSwitch]!
    const localBCall = page.calls[callsBeforeSwitch + 1]!

    // The new local request succeeds first, while the new outer request fails.
    const localB = resultOf({ totalTokens: 88, provider: 'provider-b' })
    localBCall.resolve({ ok: true, value: localB })
    outerBCall.reject(new Error('network error'))
    await page.flush()
    tree = page.render()

    // Because the chart still renders the stale provider-a outer snapshot,
    // summary and breakdown must NOT display provider-b's local data.
    assert.deepEqual(summaryPillsOf(tree).props.summary, outerA.summary)
    assert.deepEqual(breakdownTableOf(tree).props.rows, outerA.breakdown)
    page.dispose()
  } finally {
    browser.restore()
  }
})

test('24h refresh realigns a locked brush by bucketMs when the rolling series shifts forward', async () => {
  const browser = installFakeBrowser()
  try {
    const page = setupPage()
    const base = new Date(2026, 11, 22, 10, 0, 0, 0).getTime()
    const initialBuckets = Array.from({ length: 8 }, (_, index) => base + index * HOUR_MS)
    const initialOuter = resultOf({
      totalTokens: 800,
      provider: 'provider-a',
      bucketMs: initialBuckets,
      seriesTokens: 100,
    })
    page.render()
    await resolveCall(page, 0, initialOuter)
    let tree = page.render()

    // Lock bucket index 5 (base + 5h).
    const selection = brushSelectionOf(initialOuter.series, 5, 5)
    tree = await applyBrush(page, selection, resultOf({ totalTokens: 100, provider: 'provider-a' }))
    assert.equal(chartOf(tree).props.brushSelection.startIndex, 5)

    // Refresh returns a rolling window shifted forward by 1 hour: the same bucket
    // now lives at index 4.
    filterBarOf(tree).props.onChange({ ...filterBarOf(tree).props.value, provider: 'provider-a' })
    tree = page.render()
    const shiftedBuckets = Array.from({ length: 8 }, (_, index) => base + (index + 1) * HOUR_MS)
    const outerCall = page.calls.at(-2)!
    const localCall = page.calls.at(-1)!
    outerCall.resolve({
      ok: true,
      value: resultOf({
        totalTokens: 700,
        provider: 'provider-a',
        bucketMs: shiftedBuckets,
        seriesTokens: 100,
      }),
    })
    localCall.resolve({ ok: true, value: resultOf({ totalTokens: 100, provider: 'provider-a' }) })
    await page.flush()
    tree = page.render()

    assert.equal(chartOf(tree).props.brushSelection.startIndex, 4)
    assert.equal(chartOf(tree).props.brushSelection.endIndex, 4)
    assert.equal(chartOf(tree).props.brushSelection.startMs, selection.startMs)
    assert.equal(chartOf(tree).props.brushSelection.endMs, selection.endMs)

    // If a later outer series no longer contains that bucket at all, clear the brush.
    filterBarOf(tree).props.onChange({ ...filterBarOf(tree).props.value, provider: 'provider-b' })
    tree = page.render()
    const farBuckets = Array.from({ length: 8 }, (_, index) => base + (index + 24) * HOUR_MS)
    page.calls.at(-2)!.resolve({
      ok: true,
      value: resultOf({
        totalTokens: 500,
        provider: 'provider-b',
        bucketMs: farBuckets,
        seriesTokens: 50,
      }),
    })
    page.calls.at(-1)!.resolve({ ok: true, value: resultOf({ totalTokens: 50, provider: 'provider-b' }) })
    await page.flush()
    tree = page.render()
    assert.equal(chartOf(tree).props.brushSelection, null)
    assert.equal(filterBarOf(tree).props.brushActive, false)
    page.dispose()
  } finally {
    browser.restore()
  }
})

test('stale local responses cannot overwrite a newer selection or an already cleared brush', async () => {
  const browser = installFakeBrowser()
  try {
    const page = setupPage()
    const { tree, outer } = await setupOuterResolved(page, 3)
    const series = outer.series
    const first = brushSelectionOf(series, 0, 0)
    const second = brushSelectionOf(series, 1, 2)
    const firstBrush = resultOf({ totalTokens: 111, provider: 'first' })
    const secondBrush = resultOf({ totalTokens: 222, provider: 'second' })

    chartOf(tree).props.onBrushChange(first)
    page.render()
    assert.equal(page.calls.length, 2)
    chartOf(page.render()).props.onBrushChange(second)
    page.render()
    assert.equal(page.calls.length, 3)

    // The superseded first response arrives late and is ignored.
    page.calls[1]!.resolve({ ok: true, value: firstBrush })
    await page.flush()
    let tree2 = page.render()
    assert.equal((summaryPillsOf(tree2).props.summary as { totalTokens: number }).totalTokens, 1000)

    page.calls[2]!.resolve({ ok: true, value: secondBrush })
    await page.flush()
    tree2 = page.render()
    assert.deepEqual(summaryPillsOf(tree2).props.summary, secondBrush.summary)

    // Clearing while another local request is in flight ignores its late answer.
    chartOf(tree2).props.onBrushChange(first)
    tree2 = page.render()
    const pending = page.calls.length - 1
    assert.equal(page.calls[pending]!.method, 'usage.query')
    filterBarOf(tree2).props.onClearBrush()
    tree2 = page.render()
    page.calls[pending]!.resolve({ ok: true, value: firstBrush })
    await page.flush()
    tree2 = page.render()
    assert.deepEqual(summaryPillsOf(tree2).props.summary, outer.summary)
    assert.deepEqual(breakdownTableOf(tree2).props.rows, outer.breakdown)
    assert.equal(chartOf(tree2).props.brushSelection, null)
    page.dispose()
  } finally {
    browser.restore()
  }
})

test('a failed local usage query rolls back the brush and capsule to the outer view', async () => {
  const browser = installFakeBrowser()
  try {
    const page = setupPage()
    let { tree, outer } = await setupOuterResolved(page, 2)
    const series = outer.series
    const selection = brushSelectionOf(series, 0, 1)
    const brush = resultOf({ totalTokens: 55, provider: 'brush' })
    chartOf(tree).props.onBrushChange(selection)
    tree = page.render()
    const brushCall = page.calls.at(-1)!
    assert.equal(brushCall.method, 'usage.query')
    const callsBeforeFailure = page.calls.length
    brushCall.reject(new Error('local query failed'))
    await page.flush()
    tree = page.render()
    assert.equal(page.calls.length, callsBeforeFailure, 'rollback does not issue another request')
    assert.equal(chartOf(tree).props.brushSelection, null)
    assert.equal(filterBarOf(tree).props.brushActive, false,
      'the <range × capsule disappears with the failed selection')
    assert.deepEqual(summaryPillsOf(tree).props.summary, outer.summary)
    assert.deepEqual(breakdownTableOf(tree).props.rows, outer.breakdown)
    assert.equal(browser.windowListeners.capture.get('keydown')?.size ?? 0, 0,
      'the page registers no global keydown shortcut')

    // A superseded local request failing later must not roll back the newer one.
    const second = brushSelectionOf(series, 1, 1)
    const third = brushSelectionOf(series, 0, 0)
    chartOf(page.render()).props.onBrushChange(second)
    page.render()
    const staleCall = page.calls.at(-1)!
    chartOf(page.render()).props.onBrushChange(third)
    page.render()
    const currentCall = page.calls.at(-1)!
    staleCall.reject(new Error('stale failure'))
    await page.flush()
    tree = page.render()
    assert.equal(chartOf(tree).props.brushSelection, third)
    assert.equal(filterBarOf(tree).props.brushActive, true)
    assert.deepEqual(summaryPillsOf(tree).props.summary, outer.summary)
    currentCall.resolve({ ok: true, value: brush })
    await page.flush()
    tree = page.render()
    assert.deepEqual(summaryPillsOf(tree).props.summary, brush.summary)
    page.dispose()
  } finally {
    browser.restore()
  }
})

test('the local brush query is clamped to the bounds actually requested by the outer query', async () => {
  const browser = installFakeBrowser()
  try {
    const page = setupPage()
    await setupOuterResolved(page)

    // Switch the 24h preset to daily granularity: the outer bounds stay exact
    // while the first returned bucket can start at an earlier local midnight.
    const bar = filterBarOf(page.render())
    bar.props.onChange({ ...bar.props.value, granularity: 'day' })
    let tree = page.render()
    const outerCall = page.calls.at(-1)!
    const outerParams = outerCall.payload as { startMs?: number; endMs?: number; granularity?: string }
    assert.equal(outerParams.granularity, 'day')
    assert.equal(typeof outerParams.startMs, 'number')
    assert.equal(typeof outerParams.endMs, 'number')
    const outerStart = outerParams.startMs as number
    const outerEnd = outerParams.endMs as number
    const firstBucket = outerStart - 6 * HOUR_MS
    const lastBucket = outerStart + 2 * HOUR_MS
    const outerSeries = seriesOf([firstBucket, lastBucket], 300)
    const outer = resultOf({
      totalTokens: 600,
      provider: 'outer',
      bucketMs: [firstBucket, lastBucket],
      seriesTokens: 300,
    })
    outerCall.resolve({ ok: true, value: outer })
    await page.flush()
    tree = page.render()

    // The first bucket starts before the outer request and the selected end
    // falls after the outer end; the local RPC must be intersected with both.
    const selection = {
      startIndex: 0,
      endIndex: 1,
      startMs: firstBucket,
      endMs: outerEnd + 5 * HOUR_MS,
    }
    const brush = resultOf({ totalTokens: 77, provider: 'brush' })
    chartOf(tree).props.onBrushChange(selection)
    tree = page.render()
    const localCall = page.calls.at(-1)!
    assert.equal(localCall.method, 'usage.query')
    const localParams = localCall.payload as { startMs?: number; endMs?: number }
    assert.equal(localParams.startMs, outerStart,
      'an earlier first-day bucket is clamped to the outer startMs')
    assert.equal(localParams.endMs, outerEnd,
      'a later selected end is clamped to the outer endMs')
    assert.deepEqual(chartOf(tree).props.brushSelection, selection,
      'the visual selection keeps its bucket-aligned bounds')
    localCall.resolve({ ok: true, value: brush })
    await page.flush()
    tree = page.render()
    assert.deepEqual(summaryPillsOf(tree).props.summary, brush.summary)
    page.dispose()
  } finally {
    browser.restore()
  }
})

test('switching provider, model, or workdir keeps the brush and re-queries the local range with the new filters', async () => {
  const browser = installFakeBrowser()
  try {
    const page = setupPage()
    let { tree, outer } = await setupOuterResolved(page, 3)
    const series = outer.series
    const selection = brushSelectionOf(series, 0, 1)
    const brush = resultOf({ totalTokens: 55, costUsd: 5, provider: 'brush' })
    tree = await applyBrush(page, selection, brush)
    assert.equal(filterBarOf(tree).props.brushActive, true)
    assert.deepEqual(summaryPillsOf(tree).props.summary, brush.summary)

    const patches: Array<Record<string, unknown>> = [
      { provider: 'openai' },
      { model: 'gpt-4o' },
      { workdir: '/repo/app' },
    ]
    for (const patch of patches) {
      const callsBefore = page.calls.length
      const bar = filterBarOf(tree)
      const nextValue = { ...bar.props.value, ...patch }
      bar.props.onChange(nextValue)
      tree = page.render()

      // The outer range and the local brush both re-query with the new filter,
      // while the selection and its range capsule stay locked.
      assert.equal(page.calls.length, callsBefore + 2, `two queries after ${JSON.stringify(patch)}`)
      const outerCall = page.calls[callsBefore]!
      const localCall = page.calls[callsBefore + 1]!
      assert.equal(outerCall.method, 'usage.query')
      assert.equal(localCall.method, 'usage.query')
      const localPayload = localCall.payload as Record<string, unknown>
      const expectedLocal: Record<string, unknown> = {
        startMs: selection.startMs,
        endMs: selection.endMs,
        granularity: nextValue.granularity,
        tzOffsetMinutes: -new Date().getTimezoneOffset(),
      }
      if (nextValue.provider !== '') expectedLocal.provider = nextValue.provider
      if (nextValue.model !== '') expectedLocal.model = nextValue.model
      if (nextValue.workdir !== '') expectedLocal.workdir = nextValue.workdir
      assert.deepEqual(localPayload, expectedLocal)
      assert.deepEqual(chartOf(tree).props.brushSelection, selection)
      assert.equal(filterBarOf(tree).props.brushActive, true)

      const nextOuter = resultOf({
        totalTokens: 1000,
        costUsd: 10,
        provider: 'outer-provider',
        bucketMs: series.map(point => point.bucketMs),
      })
      const nextBrush = resultOf({
        totalTokens: 60 + callsBefore,
        costUsd: 6,
        provider: 'brush-provider',
      })
      outerCall.resolve({ ok: true, value: nextOuter })
      localCall.resolve({ ok: true, value: nextBrush })
      await page.flush()
      tree = page.render()
      assert.deepEqual(summaryPillsOf(tree).props.summary, nextBrush.summary)
      assert.deepEqual(breakdownTableOf(tree).props.rows, nextBrush.breakdown)
      assert.deepEqual(chartOf(tree).props.brushSelection, selection)
      assert.equal(filterBarOf(tree).props.brushActive, true)
      outer = nextOuter
    }
    void outer
    page.dispose()
  } finally {
    browser.restore()
  }
})

test('changing range, granularity, or custom dates clears the brush and its local result', async () => {
  const browser = installFakeBrowser()
  try {
    const patches: Array<Record<string, unknown>> = [
      { granularity: 'day' },
      { range: '7d', granularity: 'day' },
      { range: 'custom', granularity: 'day', startDate: '2026-01-01', endDate: '2026-01-07' },
    ]
    const page = setupPage()
    let { tree, outer } = await setupOuterResolved(page, 2)
    const series = outer.series
    const selection = brushSelectionOf(series, 0, 1)

    for (const patch of patches) {
      const brush = resultOf({ totalTokens: 55, provider: 'brush' })
      tree = await applyBrush(page, selection, brush)
      assert.equal(filterBarOf(tree).props.brushActive, true, `brush active before ${JSON.stringify(patch)}`)
      assert.deepEqual(summaryPillsOf(tree).props.summary, brush.summary)

      const bar = filterBarOf(tree)
      bar.props.onChange({ ...bar.props.value, ...patch })
      tree = page.render()
      assert.equal(chartOf(tree).props.brushSelection, null, `brush cleared after ${JSON.stringify(patch)}`)
      assert.equal(filterBarOf(tree).props.brushActive, false)
      // The outer snapshot (stale while the new query loads) is shown again.
      assert.deepEqual(summaryPillsOf(tree).props.summary, outer.summary)
      assert.deepEqual(breakdownTableOf(tree).props.rows, outer.breakdown)

      const pending = page.calls.at(-1)!
      assert.equal(pending.method, 'usage.query')
      outer = resultOf({
        totalTokens: 1000,
        costUsd: 10,
        provider: 'outer',
        bucketMs: series.map(point => point.bucketMs),
      })
      pending.resolve({ ok: true, value: outer })
      await page.flush()
      tree = page.render()
    }

    // A date-input change inside the already-selected custom range also clears.
    tree = await applyBrush(page, selection, resultOf({ totalTokens: 55, provider: 'brush' }))
    const bar = filterBarOf(tree)
    assert.equal(bar.props.value.range, 'custom')
    bar.props.onChange({ ...bar.props.value, startDate: '2026-01-02' })
    tree = page.render()
    assert.equal(chartOf(tree).props.brushSelection, null)
    assert.equal(filterBarOf(tree).props.brushActive, false)
    page.calls.at(-1)!.resolve({ ok: true, value: outer })
    await page.flush()
    page.dispose()
  } finally {
    browser.restore()
  }
})

test('refresh keeps the brush and re-queries the local range; day drill-down still clears it', async () => {
  const browser = installFakeBrowser()
  try {
    const page = setupPage()
    let { tree, outer } = await setupOuterResolved(page, 2)
    const series = outer.series
    const selection = brushSelectionOf(series, 0, 1)
    const brush = resultOf({ totalTokens: 55, provider: 'brush' })
    tree = await applyBrush(page, selection, brush)
    assert.deepEqual(summaryPillsOf(tree).props.summary, brush.summary)

    const callsBeforeRefresh = page.calls.length
    refreshButtonOf(tree).props.onClick()
    tree = page.render()
    assert.deepEqual(chartOf(tree).props.brushSelection, selection,
      'refresh keeps the locked brush selection')
    assert.equal(filterBarOf(tree).props.brushActive, true)
    assert.deepEqual(summaryPillsOf(tree).props.summary, brush.summary)
    assert.equal(page.calls.at(-1)!.method, 'pricing.refresh')
    page.calls.at(-1)!.resolve({
      ok: true,
      value: { ok: true, modelCount: 1, fetchedAt: 200, fromCache: false },
    })
    await page.flush()
    tree = page.render()
    assert.equal(page.calls.length, callsBeforeRefresh + 3,
      'pricing refresh is followed by the outer and local usage queries')
    const refreshCallIndex = callsBeforeRefresh
    const outerCall = page.calls[refreshCallIndex + 1]!
    const localCall = page.calls[refreshCallIndex + 2]!
    assert.equal(outerCall.method, 'usage.query')
    assert.equal(localCall.method, 'usage.query')
    const localPayload = localCall.payload as Record<string, unknown>
    assert.equal(localPayload.startMs, selection.startMs)
    assert.equal(localPayload.endMs, selection.endMs)
    const refreshedOuter = resultOf({
      totalTokens: 1000,
      provider: 'outer',
      bucketMs: series.map(point => point.bucketMs),
    })
    const refreshedBrush = resultOf({ totalTokens: 88, provider: 'brush' })
    outerCall.resolve({ ok: true, value: refreshedOuter })
    localCall.resolve({ ok: true, value: refreshedBrush })
    await page.flush()
    tree = page.render()
    assert.deepEqual(summaryPillsOf(tree).props.summary, refreshedBrush.summary)
    assert.deepEqual(breakdownTableOf(tree).props.rows, refreshedBrush.breakdown)
    assert.deepEqual(chartOf(tree).props.brushSelection, selection)
    assert.equal(filterBarOf(tree).props.brushActive, true)
    outer = refreshedOuter

    // Drill-down: brush again on a daily chart, then double-click a day.
    const bar = filterBarOf(tree)
    bar.props.onChange({ ...bar.props.value, range: '7d', granularity: 'day' })
    tree = page.render()
    const daySeries = series.map(point => point.bucketMs)
    const dayOuter = resultOf({ totalTokens: 1000, provider: 'outer', bucketMs: daySeries, seriesTokens: 1000 })
    page.calls.at(-1)!.resolve({ ok: true, value: dayOuter })
    await page.flush()
    tree = page.render()
    const daySelection = {
      startIndex: 0,
      endIndex: 1,
      startMs: daySeries[0]!,
      endMs: daySeries[0]! + 24 * HOUR_MS - 1,
    }
    tree = await applyBrush(page, daySelection, resultOf({ totalTokens: 66, provider: 'brush' }))
    assert.equal(filterBarOf(tree).props.brushActive, true)
    const dayStartMs = daySeries[0]!
    chartOf(tree).props.onDayDoubleClick(dayStartMs)
    tree = page.render()
    assert.equal(chartOf(tree).props.brushSelection, null)
    assert.equal(filterBarOf(tree).props.brushActive, false)
    assert.equal(filterBarOf(tree).props.drilldownDate, formatDateInput(new Date(dayStartMs)))
    assert.deepEqual(summaryPillsOf(tree).props.summary, dayOuter.summary)
    const drillCall = page.calls.at(-1)!
    assert.equal(drillCall.method, 'usage.query')
    drillCall.resolve({ ok: true, value: resultOf({ totalTokens: 1, provider: 'drill' }) })
    await page.flush()
    page.render()
    void outer
    page.dispose()
  } finally {
    browser.restore()
  }
})

test('an all-range filter change realigns the brush indexes and clears it only when the buckets vanish', async () => {
  const browser = installFakeBrowser()
  try {
    const page = setupPage()
    await setupOuterResolved(page)
    const bar = filterBarOf(page.render())
    bar.props.onChange({ ...bar.props.value, range: 'all', granularity: 'hour' })
    let tree = page.render()
    const allCall = page.calls.at(-1)!
    assert.equal(allCall.method, 'usage.query')
    const bucketA = new Date(2026, 0, 1, 0, 0, 0, 0).getTime()
    const bucketB = bucketA + HOUR_MS
    const bucketC = bucketA + 2 * HOUR_MS
    const bucketD = bucketA + 3 * HOUR_MS
    const allOuter = resultOf({
      totalTokens: 1000,
      provider: 'outer',
      bucketMs: [bucketA, bucketB, bucketC, bucketD],
    })
    allCall.resolve({ ok: true, value: allOuter })
    await page.flush()
    tree = page.render()

    const selection = {
      startIndex: 1,
      endIndex: 2,
      startMs: bucketB,
      endMs: bucketC + HOUR_MS - 1,
    }
    const brush = resultOf({ totalTokens: 77, provider: 'brush' })
    tree = await applyBrush(page, selection, brush)
    assert.deepEqual(summaryPillsOf(tree).props.summary, brush.summary)

    // The new series drops bucketA, shifting the locked bucket range left.
    const callsBefore = page.calls.length
    filterBarOf(tree).props.onChange({ ...filterBarOf(tree).props.value, provider: 'openai' })
    tree = page.render()
    assert.equal(page.calls.length, callsBefore + 2)
    const outerCall = page.calls[callsBefore]!
    const localCall = page.calls[callsBefore + 1]!
    assert.equal(outerCall.method, 'usage.query')
    assert.equal(localCall.method, 'usage.query')
    const alignedOuter = resultOf({
      totalTokens: 1000,
      provider: 'outer',
      bucketMs: [bucketB, bucketC, bucketD],
    })
    outerCall.resolve({ ok: true, value: alignedOuter })
    await page.flush()
    tree = page.render()
    const aligned = { startIndex: 0, endIndex: 1, startMs: bucketB, endMs: selection.endMs }
    assert.deepEqual(chartOf(tree).props.brushSelection, aligned)
    assert.equal(filterBarOf(tree).props.brushActive, true)
    const alignedBrush = resultOf({ totalTokens: 88, provider: 'brush' })
    localCall.resolve({ ok: true, value: alignedBrush })
    await page.flush()
    tree = page.render()
    assert.deepEqual(summaryPillsOf(tree).props.summary, alignedBrush.summary)
    assert.deepEqual(breakdownTableOf(tree).props.rows, alignedBrush.breakdown)

    // A series that no longer contains the selected buckets clears the brush.
    const callsBeforeClear = page.calls.length
    filterBarOf(tree).props.onChange({ ...filterBarOf(tree).props.value, provider: 'other' })
    tree = page.render()
    assert.equal(page.calls.length, callsBeforeClear + 2)
    const vanishedOuterCall = page.calls[callsBeforeClear]!
    const staleLocalCall = page.calls[callsBeforeClear + 1]!
    const vanishedOuter = resultOf({
      totalTokens: 1000,
      provider: 'outer',
      bucketMs: [bucketD, bucketD + HOUR_MS],
    })
    vanishedOuterCall.resolve({ ok: true, value: vanishedOuter })
    await page.flush()
    tree = page.render()
    assert.equal(chartOf(tree).props.brushSelection, null)
    assert.equal(filterBarOf(tree).props.brushActive, false)
    assert.deepEqual(summaryPillsOf(tree).props.summary, vanishedOuter.summary)
    assert.deepEqual(breakdownTableOf(tree).props.rows, vanishedOuter.breakdown)
    // The superseded local response must not resurrect the cleared brush.
    staleLocalCall.resolve({ ok: true, value: resultOf({ totalTokens: 99, provider: 'stale' }) })
    await page.flush()
    tree = page.render()
    assert.equal(chartOf(tree).props.brushSelection, null)
    assert.equal(filterBarOf(tree).props.brushActive, false)
    assert.deepEqual(summaryPillsOf(tree).props.summary, vanishedOuter.summary)
    page.dispose()
  } finally {
    browser.restore()
  }
})

test('Escape and Backspace are not bound to clearing the brush', async () => {
  const browser = installFakeBrowser()
  try {
    const page = setupPage()
    let { tree, outer } = await setupOuterResolved(page, 2)
    const series = outer.series
    const selection = brushSelectionOf(series, 0, 1)
    const brush = resultOf({ totalTokens: 55, provider: 'brush' })
    tree = await applyBrush(page, selection, brush)
    assert.equal(filterBarOf(tree).props.brushActive, true)
    assert.equal(browser.windowListeners.capture.get('keydown')?.size ?? 0, 0,
      'no global keydown listener is registered for brush clearing')
    assert.equal(browser.windowListeners.bubble.get('keydown')?.size ?? 0, 0)

    for (const key of ['Escape', 'Backspace']) {
      const press = keyEvent(key)
      browser.dispatch('keydown', press.event)
      assert.equal(press.prevented(), 0)
      assert.equal(press.stopped(), 0)
      const current = page.render()
      assert.equal(filterBarOf(current).props.brushActive, true, `${key} leaves the brush active`)
      assert.deepEqual(summaryPillsOf(current).props.summary, brush.summary)
    }

    // The brush capsule's × clear action remains the way to restore the outer view.
    const callsBeforeClear = page.calls.length
    filterBarOf(page.render()).props.onClearBrush()
    tree = page.render()
    assert.equal(page.calls.length, callsBeforeClear, 'clearing issues no new query')
    assert.equal(filterBarOf(tree).props.brushActive, false)
    assert.deepEqual(summaryPillsOf(tree).props.summary, outer.summary)
    assert.deepEqual(breakdownTableOf(tree).props.rows, outer.breakdown)
    page.dispose()
  } finally {
    browser.restore()
  }
})

test('inside a drill-down clearing the brush only clears that layer and the chart double-click returns to the prior range', async () => {
  const browser = installFakeBrowser()
  try {
    const page = setupPage()
    let { tree } = await setupOuterResolved(page)

    // Switch to a daily 7d view.
    let bar = filterBarOf(tree)
    bar.props.onChange({ ...bar.props.value, range: '7d', granularity: 'day' })
    tree = page.render()
    const dayStartMs = new Date(2026, 11, 20, 0, 0, 0, 0).getTime()
    const dayOuter = resultOf({
      totalTokens: 1000,
      provider: 'outer',
      bucketMs: [dayStartMs, dayStartMs + 24 * HOUR_MS],
    })
    page.calls.at(-1)!.resolve({ ok: true, value: dayOuter })
    await page.flush()
    tree = page.render()

    // Drill into 2026-12-20 (hourly series).
    chartOf(tree).props.onDayDoubleClick(dayStartMs)
    tree = page.render()
    const hourly = seriesOf(
      Array.from({ length: 24 }, (_, index) => dayStartMs + index * HOUR_MS),
      50,
    )
    const drillOuter = resultOf({
      totalTokens: 1000,
      provider: 'drill-outer',
      bucketMs: hourly.map(point => point.bucketMs),
      seriesTokens: 50,
    })
    page.calls.at(-1)!.resolve({ ok: true, value: drillOuter })
    await page.flush()
    tree = page.render()
    assert.equal(filterBarOf(tree).props.drilldownDate, '2026-12-20')

    const selection = brushSelectionOf(hourly, 2, 5)
    const brush = resultOf({ totalTokens: 55, provider: 'brush' })
    tree = await applyBrush(page, selection, brush)
    assert.equal(filterBarOf(tree).props.brushActive, true)
    assert.equal(filterBarOf(tree).props.drilldownDate, '2026-12-20')
    assert.deepEqual(summaryPillsOf(tree).props.summary, brush.summary)

    // First clear via the capsule ×: the brush goes, the drill-down stays.
    let callsBefore = page.calls.length
    filterBarOf(tree).props.onClearBrush()
    tree = page.render()
    assert.equal(page.calls.length, callsBefore)
    assert.equal(filterBarOf(tree).props.brushActive, false)
    assert.equal(filterBarOf(tree).props.drilldownDate, '2026-12-20')
    assert.deepEqual(summaryPillsOf(tree).props.summary, drillOuter.summary)

    // Brush again and clear only the brush: the drill-down stays active.
    tree = await applyBrush(page, selection, brush)
    callsBefore = page.calls.length
    filterBarOf(tree).props.onClearBrush()
    tree = page.render()
    assert.equal(page.calls.length, callsBefore)
    assert.equal(filterBarOf(tree).props.brushActive, false)
    assert.equal(filterBarOf(tree).props.drilldownDate, '2026-12-20')
    assert.deepEqual(summaryPillsOf(tree).props.summary, drillOuter.summary)

    // Double-clicking the chart now performs the original drill-down return.
    callsBefore = page.calls.length
    chartOf(tree).props.onDrilldownBack()
    tree = page.render()
    bar = filterBarOf(tree)
    assert.equal(bar.props.drilldownDate, null)
    assert.equal(bar.props.value.range, '7d')
    assert.equal(bar.props.value.granularity, 'day')
    assert.equal(page.calls.length, callsBefore + 1, 'returning re-queries the previous range')
    page.calls.at(-1)!.resolve({ ok: true, value: dayOuter })
    await page.flush()
    page.render()
    page.dispose()
  } finally {
    browser.restore()
  }
})

test('a same-key manual refresh keeps the old snapshot when local succeeds and outer fails', async () => {
  const browser = installFakeBrowser()
  try {
    const page = setupPage()
    const outerInitial = resultOf({
      totalTokens: 1000,
      provider: 'provider-a',
      bucketMs: [0, HOUR_MS, 2 * HOUR_MS, 3 * HOUR_MS],
      seriesTokens: 250,
    })
    page.render()
    await resolveCall(page, 0, outerInitial)
    let tree = page.render()

    const selection = brushSelectionOf(outerInitial.series, 1, 2)
    const localInitial = resultOf({ totalTokens: 500, provider: 'provider-a' })
    tree = await applyBrush(page, selection, localInitial)
    assert.deepEqual(summaryPillsOf(tree).props.summary, localInitial.summary)

    // Trigger a manual refresh with the exact same query key.
    const callsBeforeRefresh = page.calls.length
    refreshButtonOf(tree).props.onClick()
    tree = page.render()
    page.calls[callsBeforeRefresh]!.resolve({
      ok: true,
      value: { ok: true, modelCount: 1, fetchedAt: 200, fromCache: false },
    })
    await page.flush()
    tree = page.render()
    assert.equal(page.calls.length, callsBeforeRefresh + 3)

    // The new local request succeeds while the same-key outer refresh fails.
    const outerRefreshCall = page.calls[callsBeforeRefresh + 1]!
    const localRefreshCall = page.calls[callsBeforeRefresh + 2]!
    const localRefreshed = resultOf({ totalTokens: 999, provider: 'provider-a-fresh' })
    localRefreshCall.resolve({ ok: true, value: localRefreshed })
    outerRefreshCall.reject(new Error('timeout'))
    await page.flush()
    tree = page.render()

    // Summary and breakdown must fall back to the displayed outer snapshot
    // instead of mixing the newer refreshTick local result onto the old chart.
    assert.deepEqual(summaryPillsOf(tree).props.summary, outerInitial.summary)
    assert.deepEqual(breakdownTableOf(tree).props.rows, outerInitial.breakdown)
    page.dispose()
  } finally {
    browser.restore()
  }
})
