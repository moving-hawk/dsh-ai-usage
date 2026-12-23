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

interface ListenerStore {
  capture: Map<string, Set<Listener>>
  bubble: Map<string, Set<Listener>>
}

interface FakeBrowser {
  windowListeners: ListenerStore
  documentListeners: ListenerStore
  openMenus: { value: boolean }
  dispatch(type: string, event: Record<string, unknown>): void
  restore(): void
}

function createListenerStore(): ListenerStore {
  return { capture: new Map<string, Set<Listener>>(), bubble: new Map<string, Set<Listener>>() }
}

function addListener(
  store: ListenerStore,
  type: string,
  listener: Listener,
  options?: boolean | { capture?: boolean },
): void {
  const capture = typeof options === 'boolean' ? options : options?.capture === true
  const map = capture ? store.capture : store.bubble
  const set = map.get(type) ?? new Set<Listener>()
  set.add(listener)
  map.set(type, set)
}

function removeListener(
  store: ListenerStore,
  type: string,
  listener: Listener,
  options?: boolean | { capture?: boolean },
): void {
  const capture = typeof options === 'boolean' ? options : options?.capture === true
  const map = capture ? store.capture : store.bubble
  map.get(type)?.delete(listener)
}

function runListeners(listeners: Set<Listener> | undefined, event: Record<string, unknown>): void {
  for (const listener of [...(listeners ?? [])]) {
    if (event.propagationStopped === true) break
    listener(event)
  }
}

function installFakeBrowser(openMenus: { value: boolean } = { value: false }): FakeBrowser {
  const windowListeners = createListenerStore()
  const documentListeners = createListenerStore()
  const fakeWindow = {
    addEventListener: (type: string, listener: Listener, options?: boolean | { capture?: boolean }) => {
      addListener(windowListeners, type, listener, options)
    },
    removeEventListener: (type: string, listener: Listener, options?: boolean | { capture?: boolean }) => {
      removeListener(windowListeners, type, listener, options)
    },
  }
  const fakeDocument = {
    addEventListener: (type: string, listener: Listener, options?: boolean | { capture?: boolean }) => {
      addListener(documentListeners, type, listener, options)
    },
    removeEventListener: (type: string, listener: Listener, options?: boolean | { capture?: boolean }) => {
      removeListener(documentListeners, type, listener, options)
    },
    querySelector: (selector: string): unknown => (openMenus.value ? { selector } : null),
  }
  const original = (globalThis as { window?: unknown }).window
  const originalDocument = (globalThis as { document?: unknown }).document
  ;(globalThis as { window?: unknown }).window = fakeWindow
  ;(globalThis as { document?: unknown }).document = fakeDocument
  return {
    windowListeners,
    documentListeners,
    openMenus,
    dispatch(type, event) {
      // Mirror the browser order: window capture -> document capture ->
      // document bubble -> window bubble (target listeners are not needed).
      runListeners(windowListeners.capture.get(type), event)
      runListeners(documentListeners.capture.get(type), event)
      runListeners(documentListeners.bubble.get(type), event)
      runListeners(windowListeners.bubble.get(type), event)
    },
    restore() {
      if (original === undefined) delete (globalThis as { window?: unknown }).window
      else (globalThis as { window?: unknown }).window = original
      if (originalDocument === undefined) delete (globalThis as { document?: unknown }).document
      else (globalThis as { document?: unknown }).document = originalDocument
    },
  }
}

function keyEvent(key: string, overrides: Record<string, unknown> = {}) {
  let prevented = 0
  let stopped = 0
  const event: Record<string, unknown> = {
    key,
    target: { tagName: 'DIV', isContentEditable: false },
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    defaultPrevented: false,
    propagationStopped: false,
    preventDefault: () => {
      prevented += 1
      event.defaultPrevented = true
    },
    stopPropagation: () => {
      stopped += 1
      event.propagationStopped = true
    },
    ...overrides,
  }
  return { event, prevented: () => prevented, stopped: () => stopped }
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
  const browser = installFakeBrowser()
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
    assert.equal(browser.windowListeners.capture.get('keydown')?.size, 1,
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
    assert.equal(browser.windowListeners.capture.get('keydown')?.size, 0,
      'the back shortcut is removed once the drilldown is cleared')
    page.hooks.dispose()
  } finally {
    browser.restore()
  }
})

test('Backspace returns unless focus is editable, modifiers are held, or the event was already handled', async () => {
  const browser = installFakeBrowser()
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
      browser.dispatch('keydown', event)
      assert.equal(prevented(), 0)
      const bar = findElement(page.render(), 'FilterBar')!
      assert.equal(bar.props.drilldownDate, '2026-12-20', `${String(event.key)} with ${JSON.stringify(event)} keeps the drilldown`)
      assert.equal(bar.props.value.range, 'custom')
    }

    const back = keyEvent('Backspace')
    browser.dispatch('keydown', back.event)
    assert.equal(back.prevented(), 1, 'Backspace is consumed by the drilldown back action')
    const restoredTree = page.render()
    const restored = findElement(restoredTree, 'FilterBar')!
    assert.equal(restored.props.drilldownDate, null)
    assert.equal(restored.props.value.range, '7d')
    assert.equal(restored.props.value.granularity, 'day')
    assert.equal(browser.windowListeners.capture.get('keydown')?.size, 0)
    page.calls.at(-1)!.resolve({ ok: true, value: queryResult('provider-a') })
    await page.flush()
    page.render()
    page.hooks.dispose()
  } finally {
    browser.restore()
  }
})

test('Escape also returns from a drilldown', async () => {
  const browser = installFakeBrowser()
  try {
    const page = setupPage()
    const dayStartMs = new Date(2026, 11, 20, 0, 0, 0, 0).getTime()
    await drillDown(page, dayStartMs)

    const escape = keyEvent('Escape')
    browser.dispatch('keydown', escape.event)
    assert.equal(escape.prevented(), 1)
    assert.equal(escape.stopped(), 1)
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
    browser.restore()
  }
})

test('a capture-phase Escape returns even when a bubble listener would consume the key', async () => {
  const browser = installFakeBrowser()
  try {
    let bubbleCalls = 0
    const doc = (globalThis as {
      document: { addEventListener: (type: string, listener: Listener) => void }
    }).document
    // Registered before the drilldown so a bubble-phase handler would be
    // reached first and swallow Escape.
    doc.addEventListener('keydown', (event) => {
      bubbleCalls += 1
      ;(event as { preventDefault: () => void; stopPropagation: () => void }).preventDefault()
      ;(event as { preventDefault: () => void; stopPropagation: () => void }).stopPropagation()
    })

    const page = setupPage()
    const dayStartMs = new Date(2026, 11, 20, 0, 0, 0, 0).getTime()
    await drillDown(page, dayStartMs)
    assert.equal(browser.windowListeners.capture.get('keydown')?.size, 1,
      'the back shortcut is registered on the window capture phase')
    assert.equal(browser.windowListeners.bubble.get('keydown')?.size ?? 0, 0)

    const escape = keyEvent('Escape')
    browser.dispatch('keydown', escape.event)
    assert.equal(escape.prevented(), 1)
    assert.equal(escape.stopped(), 1)
    assert.equal(bubbleCalls, 0, 'the capture handler runs before the document bubble consumer')
    const restored = findElement(page.render(), 'FilterBar')!
    assert.equal(restored.props.drilldownDate, null)
    assert.equal(restored.props.value.range, '7d')
    assert.equal(restored.props.value.granularity, 'day')
    page.calls.at(-1)!.resolve({ ok: true, value: queryResult('provider-a') })
    await page.flush()
    page.render()
    page.hooks.dispose()
  } finally {
    browser.restore()
  }
})

test('Escape closes an open dropdown first and only then returns from the drilldown', async () => {
  const browser = installFakeBrowser()
  try {
    const page = setupPage()
    const dayStartMs = new Date(2026, 11, 20, 0, 0, 0, 0).getTime()
    await drillDown(page, dayStartMs)

    browser.openMenus.value = true
    const first = keyEvent('Escape')
    browser.dispatch('keydown', first.event)
    assert.equal(first.prevented(), 0, 'the open menu keeps the Escape key')
    assert.equal(first.stopped(), 0)
    const openTree = page.render()
    const still = findElement(openTree, 'FilterBar')!
    assert.equal(still.props.drilldownDate, '2026-12-20')
    assert.equal(still.props.value.range, 'custom')
    assert.equal(browser.windowListeners.capture.get('keydown')?.size, 1)

    browser.openMenus.value = false
    const second = keyEvent('Escape')
    browser.dispatch('keydown', second.event)
    assert.equal(second.prevented(), 1)
    assert.equal(second.stopped(), 1)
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
    browser.restore()
  }
})

test('manually changing the range or dates clears the drilldown return state', async () => {
  const browser = installFakeBrowser()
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
    assert.equal(browser.windowListeners.capture.get('keydown')?.size, 0)
    const back = keyEvent('Backspace')
    browser.dispatch('keydown', back.event)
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
    browser.restore()
  }
})
