import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  createHooks,
  createJsxRuntime,
  createLoader,
  findElement,
  findAllElements,
  type JsxElement,
} from './support/tsx-harness.ts'
import { installFakeBrowser, keyEvent } from './support/fake-browser.ts'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))

interface DeferredCall {
  method: string
  payload: unknown
  resolve: (value: unknown) => void
  reject: (reason?: unknown) => void
}

function queryResult(provider: string) {
  return {
    summary: {
      inputTokens: 100,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
      requests: 1,
      totalTokens: 100,
      costUsd: 1,
      cacheHitRate: 0,
    },
    series: [{
      bucketMs: 0,
      inputTokens: 100,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
      requests: 1,
      totalTokens: 100,
      costUsd: 1,
    }],
    breakdown: [{
      provider,
      model: 'model',
      inputTokens: 100,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
      requests: 1,
      totalTokens: 100,
      costUsd: 1,
      matchType: 'exact',
      pricingStatus: 'matched',
      isReferencePrice: false,
    }],
    filters: { providers: [provider], models: ['model'], modelsByProvider: { [provider]: ['model'] } },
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
  const t = (key: string): string => key
  const props = { t, connection }
  const flush = async (): Promise<void> => {
    for (let index = 0; index < 5; index += 1) await Promise.resolve()
  }
  return {
    calls,
    hooks,
    render: () => hooks.render(UsagePage, props),
    flush,
  }
}

async function drillDown(
  page: ReturnType<typeof setupPage>,
  dayStartMs: number,
): Promise<{ tree: unknown; before: Record<string, unknown> }> {
  let tree = page.render()
  page.calls[0]!.resolve({ ok: true, value: queryResult('provider-a') })
  await page.flush()
  tree = page.render()
  const filterBar = findElement(tree, 'FilterBar')
  assert.ok(filterBar)
  filterBar!.props.onChange({ ...filterBar!.props.value, range: '7d', granularity: 'day' })
  tree = page.render()
  page.calls[1]!.resolve({ ok: true, value: queryResult('provider-a') })
  await page.flush()
  tree = page.render()
  const before = findElement(tree, 'FilterBar')!.props.value as Record<string, unknown>
  const chart = findElement(tree, 'UsageBarChart')
  assert.ok(chart)
  chart!.props.onDayDoubleClick(dayStartMs)
  tree = page.render()
  page.calls[2]!.resolve({ ok: true, value: queryResult('provider-a') })
  await page.flush()
  tree = page.render()
  return { tree, before }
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
  assert.ok(slot, 'the drilled hourly plot renders slot hit targets')
  assert.equal(typeof slot!.props.onDoubleClick, 'function', 'the drilled plot handles double-click back')
  slot!.props.onDoubleClick()
  chartHooks.dispose()
}

function clickCapsuleClear(tree: unknown): void {
  const filterBar = findElement(tree, 'FilterBar')
  assert.ok(filterBar)
  const barHooks = createHooks()
  const barLoad = createLoader(barHooks.react, createJsxRuntime())
  const { FilterBar } = barLoad(path.join(projectRoot, 'src/client/components/FilterBar.tsx')).exports as {
    FilterBar: (props: unknown) => unknown
  }
  const barTree = barHooks.render(FilterBar, filterBar!.props)
  const clear = findAllElements(barTree, element => (
    element.type === 'button'
    && typeof element.props.className === 'string'
    && element.props.className.split(/\s+/).includes('dsh-ai-usage-drilldownClear')
  ))[0]
  assert.ok(clear, 'the drill-down capsule renders its × clear button')
  clear!.props.onClick({ stopPropagation() {} })
  barHooks.dispose()
}

test('double-clicking a day bar switches to that local day with hourly granularity and re-queries', async () => {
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
  const t = (key: string): string => key
  const props = { t, connection }
  const flush = async (): Promise<void> => {
    for (let index = 0; index < 5; index += 1) await Promise.resolve()
  }

  let tree = hooks.render(UsagePage, props)
  assert.equal(calls.length, 1)
  calls[0]!.resolve({ ok: true, value: queryResult('provider-a') })
  await flush()

  // View a daily range first so the drill-down switches granularity from day to hour.
  tree = hooks.render(UsagePage, props)
  const initialChart = findElement(tree, 'UsageBarChart')
  assert.ok(initialChart)
  assert.equal(initialChart.props.onDrilldownBack, undefined,
    'the normal 24h hourly view passes no drill-down back handler')
  const filterBar = findElement(tree, 'FilterBar')
  assert.ok(filterBar)
  filterBar.props.onChange({ ...filterBar.props.value, range: '7d', granularity: 'day' })
  tree = hooks.render(UsagePage, props)
  assert.equal(calls.length, 2)
  calls[1]!.resolve({ ok: true, value: queryResult('provider-a') })
  await flush()
  tree = hooks.render(UsagePage, props)
  let chart = findElement(tree, 'UsageBarChart')
  assert.ok(chart)
  assert.equal(chart.props.granularity, 'day')
  assert.equal(typeof chart.props.onDayDoubleClick, 'function')
  assert.equal(chart.props.onDrilldownBack, undefined, 'no back handler before drilling down')

  const dayStartMs = new Date(2025, 0, 15, 0, 0, 0, 0).getTime()
  chart.props.onDayDoubleClick(dayStartMs)
  tree = hooks.render(UsagePage, props)

  const nextFilter = findElement(tree, 'FilterBar')
  assert.ok(nextFilter)
  assert.equal(nextFilter.props.value.range, 'custom')
  assert.equal(nextFilter.props.value.startDate, '2025-01-15 00:00')
  assert.equal(nextFilter.props.value.endDate, '2025-01-15 23:00')
  assert.equal(nextFilter.props.value.granularity, 'hour')
  assert.equal(calls.length, 3)

  const payload = calls[2]!.payload as {
    startMs?: number
    endMs?: number
    granularity?: string
  }
  assert.equal(payload.granularity, 'hour')
  assert.equal(payload.startMs, dayStartMs)
  assert.equal(payload.endMs, new Date(2025, 0, 15, 23, 59, 59, 999).getTime())

  calls[2]!.resolve({ ok: true, value: queryResult('provider-a') })
  await flush()
  tree = hooks.render(UsagePage, props)
  chart = findElement(tree, 'UsageBarChart')
  assert.ok(chart)
  assert.equal(chart.props.granularity, 'hour')
  assert.equal(chart.props.onDayDoubleClick === undefined, false)
  assert.equal(typeof chart.props.onDrilldownBack, 'function')
  hooks.dispose()
})

test('double-clicking the drilled chart restores the previous range, granularity, and dates', async () => {
  const page = setupPage()
  const dayStartMs = new Date(2026, 11, 20, 0, 0, 0, 0).getTime()
  const { tree, before } = await drillDown(page, dayStartMs)
  const chart = findElement(tree, 'UsageBarChart')
  assert.ok(chart)
  assert.equal(typeof chart.props.onDrilldownBack, 'function')

  const callsBefore = page.calls.length
  doubleClickChartSlot(chart)
  let restoredTree = page.render()
  const restored = findElement(restoredTree, 'FilterBar')!
  assert.equal(restored.props.drilldownDate, null)
  assert.equal(restored.props.value.range, before.range)
  assert.equal(restored.props.value.granularity, before.granularity)
  assert.equal(restored.props.value.startDate, before.startDate)
  assert.equal(restored.props.value.endDate, before.endDate)
  assert.equal(page.calls.length, callsBefore + 1, 'returning re-queries the previous range')
  const restoredChart = findElement(restoredTree, 'UsageBarChart')!
  assert.equal(restoredChart.props.onDrilldownBack, undefined,
    'leaving the drill-down removes the back handler')
  page.calls.at(-1)!.resolve({ ok: true, value: queryResult('provider-a') })
  await page.flush()
  restoredTree = page.render()
  const reloadedChart = findElement(restoredTree, 'UsageBarChart')!
  assert.equal(reloadedChart.props.granularity, before.granularity, 'the chart returns to daily buckets')
  page.hooks.dispose()
})

test('clicking the drilldown capsule × restores the previous view', async () => {
  const page = setupPage()
  const dayStartMs = new Date(2026, 11, 20, 0, 0, 0, 0).getTime()
  const { tree, before } = await drillDown(page, dayStartMs)
  const callsBefore = page.calls.length
  clickCapsuleClear(tree)
  const restoredTree = page.render()
  const restored = findElement(restoredTree, 'FilterBar')!
  assert.equal(restored.props.drilldownDate, null)
  assert.equal(restored.props.value.range, before.range)
  assert.equal(restored.props.value.granularity, before.granularity)
  assert.equal(restored.props.value.startDate, before.startDate)
  assert.equal(restored.props.value.endDate, before.endDate)
  assert.equal(page.calls.length, callsBefore + 1, 'returning re-queries the previous range')
  const restoredChart = findElement(restoredTree, 'UsageBarChart')!
  assert.equal(restoredChart.props.onDrilldownBack, undefined)
  page.calls.at(-1)!.resolve({ ok: true, value: queryResult('provider-a') })
  await page.flush()
  page.render()
  page.hooks.dispose()
})

test('the drill-down registers no global Escape or Backspace return shortcut', async () => {
  const browser = installFakeBrowser()
  try {
    const page = setupPage()
    const dayStartMs = new Date(2026, 11, 20, 0, 0, 0, 0).getTime()
    await drillDown(page, dayStartMs)
    assert.equal(browser.windowListeners.capture.get('keydown')?.size ?? 0, 0)
    assert.equal(browser.windowListeners.bubble.get('keydown')?.size ?? 0, 0)
    assert.equal(browser.documentListeners.capture.get('keydown')?.size ?? 0, 0)
    assert.equal(browser.documentListeners.bubble.get('keydown')?.size ?? 0, 0)

    for (const key of ['Escape', 'Backspace']) {
      const press = keyEvent(key)
      browser.dispatch('keydown', press.event)
      assert.equal(press.prevented(), 0)
      assert.equal(press.stopped(), 0)
      const bar = findElement(page.render(), 'FilterBar')!
      assert.equal(bar.props.drilldownDate, '2026-12-20', `${key} leaves the drill-down untouched`)
      assert.equal(bar.props.value.range, 'custom')
    }
    page.hooks.dispose()
  } finally {
    browser.restore()
  }
})

test('manually changing the range or dates clears the drilldown return state', async () => {
  const page = setupPage()
  const dayStartMs = new Date(2026, 11, 20, 0, 0, 0, 0).getTime()
  let { tree } = await drillDown(page, dayStartMs)

  let bar = findElement(tree, 'FilterBar')!
  bar.props.onChange({ ...bar.props.value, range: '7d', granularity: 'day' })
  tree = page.render()
  bar = findElement(tree, 'FilterBar')!
  assert.equal(bar.props.drilldownDate, null)
  assert.equal(bar.props.value.range, '7d')
  const chartAfterManualChange = findElement(tree, 'UsageBarChart')!
  assert.equal(chartAfterManualChange.props.onDrilldownBack, undefined)
  page.calls.at(-1)!.resolve({ ok: true, value: queryResult('provider-a') })
  await page.flush()
  tree = page.render()

  // Drill down again and edit a date input: the snapshot is cleared as well.
  const chart = findElement(tree, 'UsageBarChart')
  assert.ok(chart)
  chart!.props.onDayDoubleClick(dayStartMs)
  tree = page.render()
  page.calls.at(-1)!.resolve({ ok: true, value: queryResult('provider-a') })
  await page.flush()
  tree = page.render()
  bar = findElement(tree, 'FilterBar')!
  assert.equal(bar.props.drilldownDate, '2026-12-20')
  assert.equal(typeof findElement(tree, 'UsageBarChart')!.props.onDrilldownBack, 'function')
  bar.props.onChange({ ...bar.props.value, startDate: '2026-12-19' })
  tree = page.render()
  bar = findElement(tree, 'FilterBar')!
  assert.equal(bar.props.drilldownDate, null)
  assert.equal(bar.props.value.startDate, '2026-12-19')
  assert.equal(findElement(tree, 'UsageBarChart')!.props.onDrilldownBack, undefined)
  page.calls.at(-1)!.resolve({ ok: true, value: queryResult('provider-a') })
  await page.flush()
  page.render()
  page.hooks.dispose()
})
