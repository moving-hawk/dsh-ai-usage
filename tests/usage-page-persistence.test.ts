import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  createHooks,
  createJsxRuntime,
  createLoader,
  findElement,
} from './support/tsx-harness.ts'
import { UI_PREFS_STORAGE_KEY } from '../src/client/persisted-state.ts'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))

interface DeferredCall {
  method: string
  resolve: (value: unknown) => void
  reject: (reason?: unknown) => void
}

interface FakeStorage {
  data: Map<string, string>
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
  removeItem: (key: string) => void
}

function memoryStorage(initial: Record<string, string> = {}): FakeStorage & Storage {
  const data = new Map(Object.entries(initial))
  const storage: FakeStorage = {
    data,
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value) },
    removeItem: (key) => { data.delete(key) },
  }
  return storage as FakeStorage & Storage
}

function installStorage(storage: Storage | undefined): () => void {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  })
  return () => {
    if (descriptor !== undefined) Object.defineProperty(globalThis, 'localStorage', descriptor)
    else delete (globalThis as { localStorage?: Storage }).localStorage
  }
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
      call: (_channel: string, method: string) => new Promise<unknown>((resolve, reject) => {
        calls.push({ method, resolve, reject })
      }),
    },
  }
  const hooks = createHooks()
  const load = createLoader(hooks.react, createJsxRuntime())
  const { UsagePage } = load(path.join(projectRoot, 'src/client/components/UsagePage.tsx')).exports as {
    UsagePage: (props: unknown) => unknown
  }
  const props = { t: (key: string) => key, connection }
  const flush = async (count = 6): Promise<void> => {
    for (let index = 0; index < count; index += 1) await Promise.resolve()
  }
  return { calls, hooks, UsagePage, props, flush, render: () => hooks.render(UsagePage, props) }
}

test('UsagePage restores range, granularity, and metric and remembers later changes', async () => {
  const storage = memoryStorage({
    [UI_PREFS_STORAGE_KEY]: JSON.stringify({ preset: '7d', granularity: 'day', metric: 'cost' }),
  })
  const restore = installStorage(storage)
  try {
    const page = setupPage()
    let tree = page.render()
    let filterBar = findElement(tree, 'FilterBar')!
    assert.equal(filterBar.props.value.range, '7d')
    assert.equal(filterBar.props.value.granularity, 'day')
    assert.equal(page.calls.length, 1)

    page.calls[0]!.resolve({ ok: true, value: queryResult('provider-a') })
    await page.flush()
    tree = page.render()
    let chart = findElement(tree, 'UsageBarChart')!
    assert.equal(chart.props.metric, 'cost', 'the remembered chart metric is restored')
    assert.equal(findElement(tree, 'BreakdownTable')!.props.metric, 'cost')
    assert.equal(filterBar.props.metric, 'cost', 'the filter bar toggle reflects the remembered metric')
    assert.equal(chart.props.groupBy, 'none')
    assert.equal(findElement(tree, 'BreakdownTable')!.props.groupBy, 'none')

    filterBar.props.onMetricChange('tokens')
    tree = page.render()
    assert.equal(findElement(tree, 'UsageBarChart')!.props.metric, 'tokens')
    assert.equal(findElement(tree, 'FilterBar')!.props.metric, 'tokens')
    assert.equal(findElement(tree, 'BreakdownTable')!.props.metric, 'tokens')
    let stored = JSON.parse(storage.data.get(UI_PREFS_STORAGE_KEY)!) as Record<string, unknown>
    assert.equal(stored.metric, 'tokens')

    filterBar = findElement(tree, 'FilterBar')!
    filterBar.props.onChange({ ...filterBar.props.value, range: '30d', granularity: 'day' })
    tree = page.render()
    stored = JSON.parse(storage.data.get(UI_PREFS_STORAGE_KEY)!) as Record<string, unknown>
    assert.deepEqual(stored, {
      preset: '30d',
      granularity: 'day',
      metric: 'tokens',
      groupBy: 'none',
    })

    // A fresh mount reads the persisted values back.
    const remounted = setupPage()
    let nextTree = remounted.render()
    const restoredBar = findElement(nextTree, 'FilterBar')!
    assert.equal(restoredBar.props.value.range, '30d')
    assert.equal(restoredBar.props.value.granularity, 'day')
    assert.equal(restoredBar.props.value.startDate, filterBar.props.value.startDate)
    remounted.calls[0]!.resolve({ ok: true, value: queryResult('provider-b') })
    await remounted.flush()
    nextTree = remounted.render()
    chart = findElement(nextTree, 'UsageBarChart')!
    assert.equal(chart.props.metric, 'tokens', 'the restored metric survives a reload')
    assert.equal(findElement(nextTree, 'BreakdownTable')!.props.metric, 'tokens')
    assert.equal(chart.props.groupBy, 'none')
    page.hooks.dispose()
    remounted.hooks.dispose()
  } finally {
    restore()
  }
})

test('UsagePage owns groupBy, persists it, and passes the same mode to chart and table', async () => {
  const storage = memoryStorage({
    [UI_PREFS_STORAGE_KEY]: JSON.stringify({ groupBy: 'model', metric: 'cost' }),
  })
  const restore = installStorage(storage)
  try {
    const page = setupPage()
    let tree = page.render()
    page.calls[0]!.resolve({ ok: true, value: queryResult('provider-a') })
    await page.flush()
    tree = page.render()
    assert.equal(findElement(tree, 'UsageBarChart')!.props.groupBy, 'model')
    assert.equal(findElement(tree, 'BreakdownTable')!.props.groupBy, 'model')
    assert.equal(typeof findElement(tree, 'BreakdownTable')!.props.onGroupByChange, 'function')

    findElement(tree, 'BreakdownTable')!.props.onGroupByChange('provider')
    tree = page.render()
    assert.equal(findElement(tree, 'UsageBarChart')!.props.groupBy, 'provider')
    assert.equal(findElement(tree, 'BreakdownTable')!.props.groupBy, 'provider')
    let stored = JSON.parse(storage.data.get(UI_PREFS_STORAGE_KEY)!) as Record<string, unknown>
    assert.equal(stored.groupBy, 'provider')
    assert.equal(stored.metric, 'cost', 'saving groupBy preserves the other preferences')

    // A fresh mount restores the remembered shared grouping mode.
    const remounted = setupPage()
    let nextTree = remounted.render()
    remounted.calls[0]!.resolve({ ok: true, value: queryResult('provider-b') })
    await remounted.flush()
    nextTree = remounted.render()
    assert.equal(findElement(nextTree, 'UsageBarChart')!.props.groupBy, 'provider')
    assert.equal(findElement(nextTree, 'BreakdownTable')!.props.groupBy, 'provider')
    page.hooks.dispose()
    remounted.hooks.dispose()
  } finally {
    restore()
  }
})

test('UsagePage tolerates corrupt or unavailable preferences without failing to render', () => {
  const storage = memoryStorage({ [UI_PREFS_STORAGE_KEY]: '{broken' })
  const restore = installStorage(storage)
  try {
    const page = setupPage()
    const tree = page.render()
    const filterBar = findElement(tree, 'FilterBar')!
    assert.equal(filterBar.props.value.range, '24h')
    assert.equal(filterBar.props.value.granularity, 'hour')
    page.hooks.dispose()
  } finally {
    restore()
  }

  const restoreMissing = installStorage(undefined)
  try {
    const page = setupPage()
    const tree = page.render()
    const filterBar = findElement(tree, 'FilterBar')!
    assert.equal(filterBar.props.value.range, '24h')
    assert.equal(filterBar.props.value.granularity, 'hour')
    page.hooks.dispose()
  } finally {
    restoreMissing()
  }
})

test('temporary drill-down and brush zoom do not overwrite the remembered preset and granularity', async () => {
  const storage = memoryStorage({
    [UI_PREFS_STORAGE_KEY]: JSON.stringify({ preset: '7d', granularity: 'day' }),
  })
  const restore = installStorage(storage)
  try {
    const page = setupPage()
    let tree = page.render()
    page.calls[0]!.resolve({ ok: true, value: queryResult('provider-a') })
    await page.flush()
    tree = page.render()

    // Double-clicking a day bar enters a temporary custom/hour drill-down.
    const dayStartMs = new Date(2026, 11, 20, 0, 0, 0, 0).getTime()
    findElement(tree, 'UsageBarChart')!.props.onDayDoubleClick(dayStartMs)
    tree = page.render()
    assert.equal(findElement(tree, 'FilterBar')!.props.value.range, 'custom')
    assert.equal(findElement(tree, 'FilterBar')!.props.value.granularity, 'hour')
    let stored = JSON.parse(storage.data.get(UI_PREFS_STORAGE_KEY)!) as Record<string, unknown>
    assert.equal(stored.preset, '7d')
    assert.equal(stored.granularity, 'day')

    page.calls.at(-1)!.resolve({ ok: true, value: queryResult('provider-a') })
    await page.flush()
    tree = page.render()

    // Restoring exits the drill-down and keeps the original preferences.
    findElement(tree, 'FilterBar')!.props.onClearDrilldown()
    tree = page.render()
    assert.equal(findElement(tree, 'FilterBar')!.props.value.range, '7d')
    assert.equal(findElement(tree, 'FilterBar')!.props.value.granularity, 'day')
    page.calls.at(-1)!.resolve({ ok: true, value: queryResult('provider-a') })
    await page.flush()
    tree = page.render()

    // Multi-day brush zoom also leaves the persisted preset/granularity untouched.
    findElement(tree, 'UsageBarChart')!.props.onBrushDoubleClick({
      startIndex: 1,
      endIndex: 3,
      startMs: new Date(2026, 11, 18, 0, 0, 0, 0).getTime(),
      endMs: new Date(2026, 11, 20, 23, 59, 59, 999).getTime(),
    })
    tree = page.render()
    assert.equal(findElement(tree, 'FilterBar')!.props.value.range, 'custom')
    assert.equal(findElement(tree, 'FilterBar')!.props.value.granularity, 'day')
    stored = JSON.parse(storage.data.get(UI_PREFS_STORAGE_KEY)!) as Record<string, unknown>
    assert.equal(stored.preset, '7d')
    assert.equal(stored.granularity, 'day')
    page.calls.at(-1)!.resolve({ ok: true, value: queryResult('provider-a') })
    await page.flush()

    // A fresh mount restores 7d/day rather than the temporary zoom view.
    const remounted = setupPage()
    const nextTree = remounted.render()
    const restoredBar = findElement(nextTree, 'FilterBar')!
    assert.equal(restoredBar.props.value.range, '7d')
    assert.equal(restoredBar.props.value.granularity, 'day')

    page.hooks.dispose()
    remounted.hooks.dispose()
  } finally {
    restore()
  }
})
