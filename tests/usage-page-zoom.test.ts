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
import { installFakeBrowser } from './support/fake-browser.ts'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))
const HOUR_MS = 3_600_000

interface DeferredCall {
  method: string
  payload: unknown
  resolve: (value: unknown) => void
  reject: (reason?: unknown) => void
}

function summaryOf(totalTokens: number) {
  return {
    inputTokens: totalTokens,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 1,
    totalTokens,
    costUsd: 1,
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

function resultOf(options: { totalTokens: number; provider: string; bucketMs?: number[] }) {
  const bucketMs = options.bucketMs ?? [0]
  return {
    summary: summaryOf(options.totalTokens),
    series: seriesOf(bucketMs, options.totalTokens),
    breakdown: [{
      provider: options.provider,
      model: `${options.provider}-model`,
      inputTokens: options.totalTokens,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
      requests: 1,
      totalTokens: options.totalTokens,
      costUsd: 1,
      matchType: 'exact',
      pricingStatus: 'matched',
      isReferencePrice: false,
    }],
    filters: {
      providers: [options.provider],
      models: [`${options.provider}-model`],
      modelsByProvider: { [options.provider]: [`${options.provider}-model`] },
    },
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
  return { calls, hooks, flush, render: () => hooks.render(UsagePage, props) }
}

type Page = ReturnType<typeof setupPage>

function chartOf(tree: unknown): JsxElement {
  const chart = findElement(tree, 'UsageBarChart')
  assert.ok(chart)
  return chart
}

function filterBarOf(tree: unknown): JsxElement {
  const bar = findElement(tree, 'FilterBar')
  assert.ok(bar)
  return bar
}

function summaryPillsOf(tree: unknown): JsxElement {
  const pills = findElement(tree, 'SummaryPills')
  assert.ok(pills)
  return pills
}

async function mountResolved(page: Page, result: unknown) {
  let tree = page.render()
  assert.equal(page.calls.length, 1)
  page.calls[0]!.resolve({ ok: true, value: result })
  await page.flush()
  tree = page.render()
  return tree
}

async function changeFilter(
  page: Page,
  tree: unknown,
  patch: Record<string, unknown>,
  result: unknown,
) {
  const bar = filterBarOf(tree)
  bar.props.onChange({ ...bar.props.value, ...patch })
  page.render()
  assert.equal(page.calls.at(-1)!.method, 'usage.query')
  page.calls.at(-1)!.resolve({ ok: true, value: result })
  await page.flush()
  return page.render()
}

async function applyBrush(
  page: Page,
  tree: unknown,
  selection: Record<string, number>,
  brushResult: unknown,
) {
  chartOf(tree).props.onBrushChange(selection)
  page.render()
  const localCall = page.calls.at(-1)!
  assert.equal(localCall.method, 'usage.query')
  localCall.resolve({ ok: true, value: brushResult })
  await page.flush()
  return page.render()
}

async function resolveLatest(page: Page, result: unknown) {
  const call = page.calls.at(-1)!
  assert.equal(call.method, 'usage.query')
  call.resolve({ ok: true, value: result })
  await page.flush()
  return page.render()
}

function doubleClickChartSlot(chart: JsxElement): void {
  const chartHooks = createHooks()
  const chartLoad = createLoader(chartHooks.react, createJsxRuntime())
  const { UsageBarChart } = chartLoad(path.join(projectRoot, 'src/client/components/UsageBarChart.tsx')).exports as {
    UsageBarChart: (props: unknown) => unknown
  }
  const chartTree = chartHooks.render(UsageBarChart, chart.props)
  const slot = findAllElements(chartTree, element => (
    typeof element.props.className === 'string'
    && element.props.className.split(/\s+/).includes('dsh-ai-usage-barSlot')
  ))[0]
  assert.ok(slot, 'the chart renders slot hit targets')
  slot!.props.onDoubleClick()
  chartHooks.dispose()
}

function doubleClickChartBarHit(chart: JsxElement, index = 0): void {
  const chartHooks = createHooks()
  const chartLoad = createLoader(chartHooks.react, createJsxRuntime())
  const { UsageBarChart } = chartLoad(path.join(projectRoot, 'src/client/components/UsageBarChart.tsx')).exports as {
    UsageBarChart: (props: unknown) => unknown
  }
  const chartTree = chartHooks.render(UsageBarChart, chart.props)
  const hits = findAllElements(chartTree, element => (
    typeof element.props.className === 'string'
    && element.props.className.split(/\s+/).includes('dsh-ai-usage-barHoverHit')
  ))
  const hit = hits[index]
  assert.ok(hit, `the chart renders bar hover hit ${index}`)
  let stopped = 0
  hit!.props.onDoubleClick({ stopPropagation: () => { stopped += 1 } })
  assert.equal(stopped, 1, 'the bar hit double-click stops the slot back-handler')
  chartHooks.dispose()
}

function hourlyBuckets(startMs: number, count: number): number[] {
  return Array.from({ length: count }, (_, index) => startMs + index * HOUR_MS)
}

const DAILY_OUTER_START = new Date(2026, 0, 14, 0, 0, 0, 0).getTime()
const DAILY_OUTER_END = new Date(2026, 0, 16, 23, 59, 59, 999).getTime()

async function mountDailyOuter() {
  const page = setupPage()
  let tree = await mountResolved(page, resultOf({ totalTokens: 1000, provider: 'base' }))
  const dailyBuckets = [14, 15, 16].map(day => new Date(2026, 0, day, 0, 0, 0, 0).getTime())
  tree = await changeFilter(page, tree, {
    range: 'custom',
    startDate: '2026-01-14',
    endDate: '2026-01-16',
    granularity: 'day',
  }, resultOf({ totalTokens: 1000, provider: 'daily', bucketMs: dailyBuckets }))
  return { page, tree, dailyBuckets }
}

test('double-clicking a single-day daily brush zooms into its 24 hours and chart double-click restores', async () => {
  const browser = installFakeBrowser()
  try {
    const { page, tree: dailyTree, dailyBuckets } = await mountDailyOuter()
    const selection = {
      startIndex: 1,
      endIndex: 1,
      startMs: dailyBuckets[1]!,
      endMs: new Date(2026, 0, 15, 23, 59, 59, 999).getTime(),
    }
    const brush = resultOf({ totalTokens: 250, provider: 'brush' })
    let tree = await applyBrush(page, dailyTree, selection, brush)
    assert.deepEqual(summaryPillsOf(tree).props.summary, brush.summary)

    const callsBeforeZoom = page.calls.length
    chartOf(tree).props.onBrushDoubleClick(selection)
    tree = page.render()

    let bar = filterBarOf(tree)
    assert.equal(bar.props.value.range, 'custom')
    assert.equal(bar.props.value.startDate, '2026-01-15 00:00')
    assert.equal(bar.props.value.endDate, '2026-01-15 23:00')
    assert.equal(bar.props.value.granularity, 'hour')
    assert.equal(bar.props.value.zoomBounds ?? null, null)
    assert.equal(bar.props.drilldownDate, '2026-01-15', 'capsule shows YYYY-MM-DD')
    assert.equal(bar.props.brushActive, false)
    assert.equal(chartOf(tree).props.brushSelection, null)
    assert.equal(page.calls.length, callsBeforeZoom + 1)
    const zoomCall = page.calls.at(-1)!
    const zoomPayload = zoomCall.payload as { startMs: number; endMs: number; granularity: string }
    assert.equal(zoomPayload.startMs, selection.startMs)
    assert.equal(zoomPayload.endMs, selection.endMs)
    assert.equal(zoomPayload.granularity, 'hour')

    const hours = hourlyBuckets(new Date(2026, 0, 15, 0, 0, 0, 0).getTime(), 24)
    const hourlyResult = resultOf({ totalTokens: 300, provider: 'hourly', bucketMs: hours })
    zoomCall.resolve({ ok: true, value: hourlyResult })
    await page.flush()
    tree = page.render()
    assert.deepEqual(summaryPillsOf(tree).props.summary, hourlyResult.summary)
    assert.equal(chartOf(tree).props.granularity, 'hour')
    assert.equal(typeof chartOf(tree).props.onDrilldownBack, 'function')

    // Double-clicking the drilled hourly plot restores the pre-zoom daily view.
    const callsBeforeBack = page.calls.length
    doubleClickChartSlot(chartOf(tree))
    tree = page.render()
    bar = filterBarOf(tree)
    assert.equal(bar.props.drilldownDate, null)
    assert.equal(bar.props.value.range, 'custom')
    assert.equal(bar.props.value.startDate, '2026-01-14')
    assert.equal(bar.props.value.endDate, '2026-01-16')
    assert.equal(bar.props.value.granularity, 'day')
    assert.equal(bar.props.value.zoomBounds ?? null, null)
    assert.equal(chartOf(tree).props.onDrilldownBack, undefined)
    assert.equal(page.calls.length, callsBeforeBack + 1)
    const backPayload = page.calls.at(-1)!.payload as { startMs: number; endMs: number; granularity: string }
    assert.equal(backPayload.startMs, DAILY_OUTER_START)
    assert.equal(backPayload.endMs, DAILY_OUTER_END)
    assert.equal(backPayload.granularity, 'day')
    await resolveLatest(page, resultOf({ totalTokens: 1000, provider: 'daily', bucketMs: dailyBuckets }))
    page.hooks.dispose()
  } finally {
    browser.restore()
  }
})

test('double-clicking a temp multi-day daily view with no selection restores the original view', async () => {
  const browser = installFakeBrowser()
  try {
    const { page, tree: dailyTree, dailyBuckets } = await mountDailyOuter()
    const subset = {
      startIndex: 1,
      endIndex: 2,
      startMs: dailyBuckets[1]!,
      endMs: new Date(2026, 0, 16, 23, 59, 59, 999).getTime(),
    }
    let tree = await applyBrush(page, dailyTree, subset, resultOf({ totalTokens: 300, provider: 'brush' }))
    chartOf(tree).props.onBrushDoubleClick(subset)
    tree = page.render()
    assert.equal(filterBarOf(tree).props.value.startDate, '2026-01-15')
    assert.equal(filterBarOf(tree).props.value.endDate, '2026-01-16')
    assert.equal(filterBarOf(tree).props.value.granularity, 'day')
    assert.equal(filterBarOf(tree).props.drilldownDate, '01-15~01-16')
    tree = await resolveLatest(page, resultOf({ totalTokens: 300, provider: 'subset', bucketMs: dailyBuckets.slice(1) }))

    const chart = chartOf(tree)
    assert.equal(chart.props.granularity, 'day')
    assert.equal(chart.props.brushSelection, null)
    assert.equal(typeof chart.props.onDrilldownBack, 'function')

    // Double-clicking a day slot inside the temp multi-day range restores the
    // original 2026-01-14..2026-01-16 daily view instead of drilling to 24h.
    const callsBeforeBack = page.calls.length
    doubleClickChartSlot(chart)
    tree = page.render()
    const bar = filterBarOf(tree)
    assert.equal(bar.props.drilldownDate, null)
    assert.equal(bar.props.value.range, 'custom')
    assert.equal(bar.props.value.startDate, '2026-01-14')
    assert.equal(bar.props.value.endDate, '2026-01-16')
    assert.equal(bar.props.value.granularity, 'day')
    assert.equal(chartOf(tree).props.onDrilldownBack, undefined)
    assert.equal(page.calls.length, callsBeforeBack + 1)
    const backPayload = page.calls.at(-1)!.payload as { startMs: number; endMs: number; granularity: string }
    assert.equal(backPayload.startMs, DAILY_OUTER_START)
    assert.equal(backPayload.endMs, DAILY_OUTER_END)
    assert.equal(backPayload.granularity, 'day')
    await resolveLatest(page, resultOf({ totalTokens: 1000, provider: 'daily', bucketMs: dailyBuckets }))
    page.hooks.dispose()
  } finally {
    browser.restore()
  }
})

test('double-clicking a temp daily bar hit drills into that day 24h instead of restoring the original view', async () => {
  const browser = installFakeBrowser()
  try {
    const { page, tree: dailyTree, dailyBuckets } = await mountDailyOuter()
    const subset = {
      startIndex: 1,
      endIndex: 2,
      startMs: dailyBuckets[1]!,
      endMs: new Date(2026, 0, 16, 23, 59, 59, 999).getTime(),
    }
    let tree = await applyBrush(page, dailyTree, subset, resultOf({ totalTokens: 300, provider: 'brush' }))
    chartOf(tree).props.onBrushDoubleClick(subset)
    tree = page.render()
    tree = await resolveLatest(page, resultOf({
      totalTokens: 300,
      provider: 'subset',
      bucketMs: dailyBuckets.slice(1),
    }))

    const chart = chartOf(tree)
    assert.equal(chart.props.granularity, 'day')
    assert.equal(chart.props.brushSelection, null)
    assert.equal(typeof chart.props.onDrilldownBack, 'function')

    // The first daily bar hit opens 2026-01-15's 24 hours.
    const callsBeforeZoom = page.calls.length
    doubleClickChartBarHit(chart)
    tree = page.render()
    const bar = filterBarOf(tree)
    assert.equal(bar.props.value.range, 'custom')
    assert.equal(bar.props.value.startDate, '2026-01-15 00:00')
    assert.equal(bar.props.value.endDate, '2026-01-15 23:00')
    assert.equal(bar.props.value.granularity, 'hour')
    assert.equal(bar.props.drilldownDate, '2026-01-15')
    assert.equal(page.calls.length, callsBeforeZoom + 1)
    const zoomCall = page.calls.at(-1)!
    const zoomPayload = zoomCall.payload as { startMs: number; endMs: number; granularity: string }
    assert.equal(zoomPayload.startMs, dailyBuckets[1])
    assert.equal(zoomPayload.endMs, new Date(2026, 0, 15, 23, 59, 59, 999).getTime())
    assert.equal(zoomPayload.granularity, 'hour')
    assert.equal(typeof chartOf(tree).props.onDrilldownBack, 'function')

    await resolveLatest(page, resultOf({
      totalTokens: 300,
      provider: 'hourly',
      bucketMs: hourlyBuckets(dailyBuckets[1]!, 24),
    }))
    page.hooks.dispose()
  } finally {
    browser.restore()
  }
})

test('double-clicking a multi-day daily brush zooms to a custom daily range with a range label', async () => {
  const browser = installFakeBrowser()
  try {
    const { page, tree: dailyTree, dailyBuckets } = await mountDailyOuter()
    const selection = {
      startIndex: 0,
      endIndex: 2,
      startMs: dailyBuckets[0]!,
      endMs: new Date(2026, 0, 16, 23, 59, 59, 999).getTime(),
    }
    let tree = await applyBrush(page, dailyTree, selection, resultOf({ totalTokens: 400, provider: 'brush' }))
    chartOf(tree).props.onBrushDoubleClick(selection)
    tree = page.render()

    let bar = filterBarOf(tree)
    assert.equal(bar.props.value.range, 'custom')
    assert.equal(bar.props.value.startDate, '2026-01-14')
    assert.equal(bar.props.value.endDate, '2026-01-16')
    assert.equal(bar.props.value.granularity, 'day')
    assert.equal(bar.props.drilldownDate, '01-14~01-16')
    assert.equal(bar.props.brushActive, false)
    const zoomCall = page.calls.at(-1)!
    assert.deepEqual(zoomCall.payload, {
      startMs: DAILY_OUTER_START,
      endMs: DAILY_OUTER_END,
      granularity: 'day',
      tzOffsetMinutes: -new Date().getTimezoneOffset(),
    })
    zoomCall.resolve({ ok: true, value: resultOf({ totalTokens: 400, provider: 'daily', bucketMs: dailyBuckets }) })
    await page.flush()
    tree = page.render()

    // The capsule × restores the previous daily range.
    bar = filterBarOf(tree)
    bar.props.onClearDrilldown()
    tree = page.render()
    assert.equal(filterBarOf(tree).props.value.range, 'custom')
    assert.equal(filterBarOf(tree).props.value.granularity, 'day')
    assert.equal(filterBarOf(tree).props.drilldownDate, null)
    await resolveLatest(page, resultOf({ totalTokens: 1000, provider: 'daily', bucketMs: dailyBuckets }))

    // A cross-year daily selection uses full YYYY-MM-DD labels on both ends.
    const crossYearBytes = [
      new Date(2026, 11, 29, 0, 0, 0, 0).getTime(),
      new Date(2026, 11, 30, 0, 0, 0, 0).getTime(),
      new Date(2026, 11, 31, 0, 0, 0, 0).getTime(),
      new Date(2027, 0, 1, 0, 0, 0, 0).getTime(),
    ]
    const crossYearTree = await changeFilter(page, page.render(), { range: 'custom', startDate: '2026-12-29', endDate: '2027-01-01', granularity: 'day' }, resultOf({ totalTokens: 1000, provider: 'days', bucketMs: crossYearBytes }))
    const crossSelection = {
      startIndex: 0,
      endIndex: 3,
      startMs: crossYearBytes[0]!,
      endMs: new Date(2027, 0, 1, 23, 59, 59, 999).getTime(),
    }
    let crossTree = await applyBrush(page, crossYearTree, crossSelection, resultOf({ totalTokens: 500, provider: 'brush' }))
    chartOf(crossTree).props.onBrushDoubleClick(crossSelection)
    crossTree = page.render()
    bar = filterBarOf(crossTree)
    assert.equal(bar.props.drilldownDate, '2026-12-29~2027-01-01')
    assert.equal(bar.props.value.startDate, '2026-12-29')
    assert.equal(bar.props.value.endDate, '2027-01-01')
    const crossPayload = page.calls.at(-1)!.payload as { startMs: number; endMs: number }
    assert.equal(crossPayload.startMs, crossYearBytes[0])
    assert.equal(crossPayload.endMs, crossSelection.endMs)
    await resolveLatest(page, resultOf({ totalTokens: 1000, provider: 'days', bucketMs: crossYearBytes }))
    page.hooks.dispose()
  } finally {
    browser.restore()
  }
})

test('double-clicking an hourly brush uses exact zoom bounds and compact same-day/cross-day labels', async () => {
  const browser = installFakeBrowser()
  try {
    const hourlyStart = new Date(2026, 0, 15, 8, 0, 0, 0).getTime()
    const hours = hourlyBuckets(hourlyStart, 20)
    const page = setupPage()
    let tree = await mountResolved(page, resultOf({ totalTokens: 1000, provider: 'base' }))
    tree = await changeFilter(page, tree, {
      range: 'custom',
      startDate: '2026-01-15',
      endDate: '2026-01-16',
      granularity: 'hour',
    }, resultOf({ totalTokens: 1000, provider: 'outer', bucketMs: hours }))

    // Same-day selection: 09:00 through 12:00.
    const sameDay = {
      startIndex: 1,
      endIndex: 4,
      startMs: hours[1]!,
      endMs: hours[4]! + HOUR_MS - 1,
    }
    tree = await applyBrush(page, tree, sameDay, resultOf({ totalTokens: 120, provider: 'brush' }))
    chartOf(tree).props.onBrushDoubleClick(sameDay)
    tree = page.render()
    let bar = filterBarOf(tree)
    assert.equal(bar.props.value.range, 'custom')
    assert.equal(bar.props.value.startDate, '2026-01-15 09:00')
    assert.equal(bar.props.value.endDate, '2026-01-15 12:00')
    assert.equal(bar.props.value.granularity, 'hour')
    assert.deepEqual(bar.props.value.zoomBounds, { startMs: sameDay.startMs, endMs: sameDay.endMs })
    assert.equal(bar.props.drilldownDate, '09:00~12:00')
    assert.equal(bar.props.brushActive, false)
    assert.equal(chartOf(tree).props.brushSelection, null)
    const sameDayCall = page.calls.at(-1)!
    assert.deepEqual(sameDayCall.payload, {
      startMs: sameDay.startMs,
      endMs: sameDay.endMs,
      granularity: 'hour',
      tzOffsetMinutes: -new Date().getTimezoneOffset(),
    })
    sameDayCall.resolve({ ok: true, value: resultOf({ totalTokens: 200, provider: 'zoom', bucketMs: hours.slice(1, 5) }) })
    await page.flush()
    tree = page.render()
    assert.deepEqual(summaryPillsOf(tree).props.summary, resultOf({ totalTokens: 200, provider: 'zoom' }).summary)
    assert.equal(typeof chartOf(tree).props.onDrilldownBack, 'function')

    // Clearing the zoom restores the original custom hourly range.
    filterBarOf(tree).props.onClearDrilldown()
    tree = page.render()
    bar = filterBarOf(tree)
    assert.equal(bar.props.drilldownDate, null)
    assert.equal(bar.props.value.zoomBounds ?? null, null)
    assert.equal(bar.props.value.startDate, '2026-01-15')
    assert.equal(bar.props.value.endDate, '2026-01-16')
    assert.equal(chartOf(tree).props.onDrilldownBack, undefined)
    const restoreCall = page.calls.at(-1)!
    assert.equal((restoreCall.payload as { startMs: number }).startMs, new Date(2026, 0, 15, 0, 0, 0, 0).getTime())
    assert.equal((restoreCall.payload as { endMs: number }).endMs, new Date(2026, 0, 16, 23, 59, 59, 999).getTime())
    restoreCall.resolve({ ok: true, value: resultOf({ totalTokens: 1000, provider: 'outer', bucketMs: hours }) })
    await page.flush()
    tree = page.render()

    // Cross-day selection: 01-15 21:00 through 01-16 01:00.
    const crossDay = {
      startIndex: 13,
      endIndex: 17,
      startMs: hours[13]!,
      endMs: hours[17]! + HOUR_MS - 1,
    }
    tree = await applyBrush(page, tree, crossDay, resultOf({ totalTokens: 140, provider: 'brush' }))
    chartOf(tree).props.onBrushDoubleClick(crossDay)
    tree = page.render()
    bar = filterBarOf(tree)
    assert.equal(bar.props.drilldownDate, '01-15~01-16')
    assert.deepEqual(bar.props.value.zoomBounds, { startMs: crossDay.startMs, endMs: crossDay.endMs })
    const crossCall = page.calls.at(-1)!
    assert.deepEqual(crossCall.payload, {
      startMs: crossDay.startMs,
      endMs: crossDay.endMs,
      granularity: 'hour',
      tzOffsetMinutes: -new Date().getTimezoneOffset(),
    })
    crossCall.resolve({ ok: true, value: resultOf({ totalTokens: 240, provider: 'cross', bucketMs: hours.slice(13, 18) }) })
    await page.flush()
    tree = page.render()
    assert.equal(filterBarOf(tree).props.value.startDate, '2026-01-15 21:00')
    assert.equal(filterBarOf(tree).props.value.endDate, '2026-01-16 01:00')

    // Editing the hourly input directly inside a temp range exits temp mode and queries the exact new hours.
    filterBarOf(tree).props.onChange({
      ...filterBarOf(tree).props.value,
      range: 'custom',
      startDate: '2026-01-15 20:00',
    })
    tree = page.render()
    assert.equal(filterBarOf(tree).props.drilldownDate, null)
    assert.equal(filterBarOf(tree).props.value.zoomBounds ?? null, null)
    assert.deepEqual(page.calls.at(-1)!.payload, {
      startMs: new Date(2026, 0, 15, 20, 0, 0, 0).getTime(),
      endMs: new Date(2026, 0, 16, 1, 59, 59, 999).getTime(),
      granularity: 'hour',
      tzOffsetMinutes: -new Date().getTimezoneOffset(),
    })
    page.calls.at(-1)!.resolve({ ok: true, value: resultOf({ totalTokens: 260, provider: 'edited', bucketMs: hours.slice(12, 18) }) })
    await page.flush()
    page.render()
    page.hooks.dispose()
  } finally {
    browser.restore()
  }
})

test('manual range, date, or granularity changes clear an active zoom', async () => {
  const browser = installFakeBrowser()
  try {
    const hourlyStart = new Date(2026, 0, 15, 8, 0, 0, 0).getTime()
    const hours = hourlyBuckets(hourlyStart, 8)
    const selection = {
      startIndex: 1,
      endIndex: 3,
      startMs: hours[1]!,
      endMs: hours[3]! + HOUR_MS - 1,
    }
    const patches: Array<Record<string, unknown>> = [
      { granularity: 'day' },
      { range: '7d', granularity: 'day' },
      { startDate: '2026-01-14' },
    ]
    for (const patch of patches) {
      const page = setupPage()
      let tree = await mountResolved(page, resultOf({ totalTokens: 1000, provider: 'base' }))
      tree = await changeFilter(page, tree, {
        range: 'custom',
        startDate: '2026-01-15',
        endDate: '2026-01-16',
        granularity: 'hour',
      }, resultOf({ totalTokens: 1000, provider: 'outer', bucketMs: hours }))
      tree = await applyBrush(page, tree, selection, resultOf({ totalTokens: 120, provider: 'brush' }))
      chartOf(tree).props.onBrushDoubleClick(selection)
      tree = page.render()
      assert.equal(filterBarOf(tree).props.drilldownDate, '09:00~11:00')

      const bar = filterBarOf(tree)
      bar.props.onChange({ ...bar.props.value, ...patch })
      tree = page.render()
      const nextBar = filterBarOf(tree)
      assert.equal(nextBar.props.drilldownDate, null, `zoom cleared after ${JSON.stringify(patch)}`)
      assert.equal(nextBar.props.value.zoomBounds ?? null, null, `zoomBounds cleared after ${JSON.stringify(patch)}`)
      assert.equal(chartOf(tree).props.onDrilldownBack, undefined)
      const pending = page.calls.at(-1)!
      assert.equal(pending.method, 'usage.query')
      const payload = pending.payload as Record<string, unknown>
      assert.equal(payload.granularity, patch.granularity ?? 'hour')
      if (patch.granularity === undefined) {
        assert.equal(payload.startMs, new Date(2026, 0, 14, 0, 0, 0, 0).getTime())
        assert.equal(payload.endMs, selection.endMs, 'editing only startDate keeps the displayed end hour')
      }
      pending.resolve({ ok: true, value: resultOf({ totalTokens: 1000, provider: 'next', bucketMs: hours }) })
      await page.flush()
      page.render()
      page.hooks.dispose()
    }
  } finally {
    browser.restore()
  }
})

test('zooming again preserves the original pre-zoom view as the single return point', async () => {
  const browser = installFakeBrowser()
  try {
    const { page, tree: dailyTree, dailyBuckets } = await mountDailyOuter()
    const singleDay = {
      startIndex: 1,
      endIndex: 1,
      startMs: dailyBuckets[1]!,
      endMs: new Date(2026, 0, 15, 23, 59, 59, 999).getTime(),
    }
    let tree = await applyBrush(page, dailyTree, singleDay, resultOf({ totalTokens: 250, provider: 'brush' }))
    chartOf(tree).props.onBrushDoubleClick(singleDay)
    tree = page.render()
    assert.equal(filterBarOf(tree).props.drilldownDate, '2026-01-15')

    // Resolve the drilled hourly view, then zoom once more within its hours.
    const hours = hourlyBuckets(new Date(2026, 0, 15, 0, 0, 0, 0).getTime(), 24)
    tree = await resolveLatest(page, resultOf({ totalTokens: 300, provider: 'hourly', bucketMs: hours }))
    const hourSelection = {
      startIndex: 8,
      endIndex: 11,
      startMs: hours[8]!,
      endMs: hours[11]! + HOUR_MS - 1,
    }
    tree = await applyBrush(page, tree, hourSelection, resultOf({ totalTokens: 80, provider: 'hour-brush' }))
    chartOf(tree).props.onBrushDoubleClick(hourSelection)
    tree = page.render()
    assert.equal(filterBarOf(tree).props.drilldownDate, '08:00~11:00')
    assert.deepEqual(filterBarOf(tree).props.value.zoomBounds, {
      startMs: hourSelection.startMs,
      endMs: hourSelection.endMs,
    })
    const zoomCall = page.calls.at(-1)!
    assert.equal((zoomCall.payload as { startMs: number }).startMs, hourSelection.startMs)
    assert.equal((zoomCall.payload as { endMs: number }).endMs, hourSelection.endMs)
    zoomCall.resolve({ ok: true, value: resultOf({ totalTokens: 80, provider: 'hour-zoom', bucketMs: hours.slice(8, 12) }) })
    await page.flush()
    tree = page.render()

    // One return restores the original daily range, not the intermediate day.
    filterBarOf(tree).props.onClearDrilldown()
    tree = page.render()
    const bar = filterBarOf(tree)
    assert.equal(bar.props.drilldownDate, null)
    assert.equal(bar.props.value.startDate, '2026-01-14')
    assert.equal(bar.props.value.endDate, '2026-01-16')
    assert.equal(bar.props.value.granularity, 'day')
    assert.equal(bar.props.value.zoomBounds ?? null, null)
    await resolveLatest(page, resultOf({ totalTokens: 1000, provider: 'daily', bucketMs: dailyBuckets }))
    page.hooks.dispose()
  } finally {
    browser.restore()
  }
})
