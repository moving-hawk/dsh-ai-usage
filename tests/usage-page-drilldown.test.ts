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

  const dayStartMs = new Date(2025, 0, 15, 0, 0, 0, 0).getTime()
  chart.props.onDayDoubleClick(dayStartMs)
  tree = hooks.render(UsagePage, props)

  const nextFilter = findElement(tree, 'FilterBar')
  assert.ok(nextFilter)
  assert.equal(nextFilter.props.value.range, 'custom')
  assert.equal(nextFilter.props.value.startDate, '2025-01-15')
  assert.equal(nextFilter.props.value.endDate, '2025-01-15')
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
  hooks.dispose()
})

type Listener = (event: Record<string, unknown>) => void

interface FakeWindow {
  listeners: Map<string, Set<Listener>>
  dispatch(type: string, event: Record<string, unknown>): void
  restore(): void
}

function installFakeWindow(): FakeWindow {
  const listeners = new Map<string, Set<Listener>>()
  const fakeWindow = {
    addEventListener(type: string, listener: Listener) {
      const set = listeners.get(type) ?? new Set<Listener>()
      set.add(listener)
      listeners.set(type, set)
    },
    removeEventListener(type: string, listener: Listener) {
      listeners.get(type)?.delete(listener)
    },
  }
  const original = (globalThis as { window?: unknown }).window
  ;(globalThis as { window?: unknown }).window = fakeWindow
  return {
    listeners,
    dispatch(type, event) {
      for (const listener of [...(listeners.get(type) ?? [])]) listener(event)
    },
    restore() {
      if (original === undefined) delete (globalThis as { window?: unknown }).window
      else (globalThis as { window?: unknown }).window = original
    },
  }
}

function keyEvent(key: string, overrides: Record<string, unknown> = {}) {
  let prevented = 0
  const event: Record<string, unknown> = {
    key,
    target: { tagName: 'DIV', isContentEditable: false },
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    defaultPrevented: false,
    preventDefault: () => { prevented += 1 },
    ...overrides,
  }
  return { event, prevented: () => prevented }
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

test('drilldown shows the date in FilterBar and clearing restores the previous view', async () => {
  const fakeWindow = installFakeWindow()
  try {
    const page = setupPage()
    const dayStartMs = new Date(2026, 11, 20, 0, 0, 0, 0).getTime()
    const { tree, before } = await drillDown(page, dayStartMs)

    const bar = findElement(tree, 'FilterBar')!
    assert.equal(bar.props.drilldownDate, '2026-12-20')
    assert.equal(typeof bar.props.onClearDrilldown, 'function')
    assert.equal(bar.props.value.range, 'custom')
    assert.equal(bar.props.value.startDate, '2026-12-20')
    assert.equal(bar.props.value.endDate, '2026-12-20')
    assert.equal(bar.props.value.granularity, 'hour')
    assert.equal(before.range, '7d')
    assert.equal(before.granularity, 'day')
    assert.equal(fakeWindow.listeners.get('keydown')?.size, 1,
      'an active drilldown registers the back shortcut')

    const callsBefore = page.calls.length
    bar.props.onClearDrilldown()
    const restoredTree = page.render()
    const restored = findElement(restoredTree, 'FilterBar')!
    assert.equal(restored.props.drilldownDate, null)
    assert.equal(restored.props.value.range, before.range)
    assert.equal(restored.props.value.granularity, before.granularity)
    assert.equal(restored.props.value.startDate, before.startDate)
    assert.equal(restored.props.value.endDate, before.endDate)
    assert.equal(page.calls.length, callsBefore + 1, 'restoring re-queries the previous range')
    page.calls.at(-1)!.resolve({ ok: true, value: queryResult('provider-a') })
    await page.flush()
    page.render()
    assert.equal(fakeWindow.listeners.get('keydown')?.size, 0,
      'the back shortcut is removed once the drilldown is cleared')
    page.hooks.dispose()
  } finally {
    fakeWindow.restore()
  }
})

test('Backspace returns unless focus is editable, modifiers are held, or the event was already handled', async () => {
  const fakeWindow = installFakeWindow()
  try {
    const page = setupPage()
    const dayStartMs = new Date(2026, 11, 20, 0, 0, 0, 0).getTime()
    await drillDown(page, dayStartMs)

    const ignored = [
      keyEvent('Backspace', { target: { tagName: 'INPUT', isContentEditable: false } }),
      keyEvent('Backspace', { target: { tagName: 'TEXTAREA', isContentEditable: false } }),
      keyEvent('Backspace', { target: { tagName: 'DIV', isContentEditable: true } }),
      keyEvent('Backspace', { metaKey: true }),
      keyEvent('Backspace', { ctrlKey: true }),
      keyEvent('Backspace', { altKey: true }),
      keyEvent('Backspace', { defaultPrevented: true }),
    ]
    for (const { event, prevented } of ignored) {
      fakeWindow.dispatch('keydown', event)
      assert.equal(prevented(), 0)
      const bar = findElement(page.render(), 'FilterBar')!
      assert.equal(bar.props.drilldownDate, '2026-12-20', `${String(event.key)} with ${JSON.stringify(event)} keeps the drilldown`)
      assert.equal(bar.props.value.range, 'custom')
    }

    const back = keyEvent('Backspace')
    fakeWindow.dispatch('keydown', back.event)
    assert.equal(back.prevented(), 1, 'Backspace is consumed by the drilldown back action')
    const restoredTree = page.render()
    const restored = findElement(restoredTree, 'FilterBar')!
    assert.equal(restored.props.drilldownDate, null)
    assert.equal(restored.props.value.range, '7d')
    assert.equal(restored.props.value.granularity, 'day')
    assert.equal(fakeWindow.listeners.get('keydown')?.size, 0)
    page.calls.at(-1)!.resolve({ ok: true, value: queryResult('provider-a') })
    await page.flush()
    page.render()
    page.hooks.dispose()
  } finally {
    fakeWindow.restore()
  }
})

test('Escape also returns from a drilldown', async () => {
  const fakeWindow = installFakeWindow()
  try {
    const page = setupPage()
    const dayStartMs = new Date(2026, 11, 20, 0, 0, 0, 0).getTime()
    await drillDown(page, dayStartMs)

    const escape = keyEvent('Escape')
    fakeWindow.dispatch('keydown', escape.event)
    assert.equal(escape.prevented(), 1)
    const restoredTree = page.render()
    const restored = findElement(restoredTree, 'FilterBar')!
    assert.equal(restored.props.drilldownDate, null)
    assert.equal(restored.props.value.range, '7d')
    assert.equal(restored.props.value.granularity, 'day')
    page.calls.at(-1)!.resolve({ ok: true, value: queryResult('provider-a') })
    await page.flush()
    page.render()
    page.hooks.dispose()
  } finally {
    fakeWindow.restore()
  }
})

test('manually changing the range or dates clears the drilldown return state', async () => {
  const fakeWindow = installFakeWindow()
  try {
    const page = setupPage()
    const dayStartMs = new Date(2026, 11, 20, 0, 0, 0, 0).getTime()
    let { tree } = await drillDown(page, dayStartMs)

    let bar = findElement(tree, 'FilterBar')!
    bar.props.onChange({ ...bar.props.value, range: '7d', granularity: 'day' })
    tree = page.render()
    bar = findElement(tree, 'FilterBar')!
    assert.equal(bar.props.drilldownDate, null)
    assert.equal(bar.props.value.range, '7d')
    assert.equal(fakeWindow.listeners.get('keydown')?.size, 0)
    const back = keyEvent('Backspace')
    fakeWindow.dispatch('keydown', back.event)
    assert.equal(back.prevented(), 0, 'the shortcut is inert after the snapshot is cleared')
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
    bar.props.onChange({ ...bar.props.value, startDate: '2026-12-19' })
    tree = page.render()
    bar = findElement(tree, 'FilterBar')!
    assert.equal(bar.props.drilldownDate, null)
    assert.equal(bar.props.value.startDate, '2026-12-19')
    page.calls.at(-1)!.resolve({ ok: true, value: queryResult('provider-a') })
    await page.flush()
    page.render()
    page.hooks.dispose()
  } finally {
    fakeWindow.restore()
  }
})
