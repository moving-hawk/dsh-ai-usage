import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  collectText,
  createHooks,
  createJsxRuntime,
  createLoader,
  findAllElements,
  findElement,
} from './support/tsx-harness.ts'
import { formatShortDateTimeLocal } from '../src/client/format.ts'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))

const MESSAGES: Record<string, string> = {
  'page.title': 'AI Usage',
  'page.loading': 'Loading usage data…',
  'page.loadError': 'Could not load usage data.',
  'page.pricingError': 'Could not refresh the pricing catalog.',
  'action.refresh': 'Refresh',
  'action.refreshing': 'Refreshing…',
  'action.refreshed': 'Refreshed',
  'action.retry': 'Retry',
  'summary.pricingUpdated': 'Synced: {time}',
  'summary.pricingNotFetched': 'Pricing catalog not loaded',
  'summary.pricingModels': 'Models: {count}',
}

function t(key: string, params: Record<string, unknown> = {}): string {
  const template = MESSAGES[key] ?? key
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (
    name in params ? String(params[name]) : match
  ))
}

interface DeferredCall {
  method: string
  payload: unknown
  resolve: (value: unknown) => void
  reject: (reason?: unknown) => void
}

function pageResult(fetchedAt: number, modelCount: number) {
  return {
    summary: {
      inputTokens: 100,
      outputTokens: 50,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
      requests: 1,
      totalTokens: 150,
      costUsd: 0.5,
      cacheHitRate: 0,
      costParts: { input: 0.2, output: 0.2, cacheRead: 0.1, cacheWrite: 0 },
    },
    series: [{
      bucketMs: 0,
      inputTokens: 100,
      outputTokens: 50,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
      requests: 1,
      totalTokens: 150,
      costUsd: 0.5,
      sources: [],
    }],
    breakdown: [{
      provider: 'provider',
      model: 'model',
      inputTokens: 100,
      outputTokens: 50,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
      requests: 1,
      totalTokens: 150,
      costUsd: 0.5,
      matchType: 'exact',
      pricingStatus: 'matched',
      isReferencePrice: false,
      unitPricing: { input: 1, output: 2 },
    }],
    filters: { providers: ['provider'], models: ['model'], modelsByProvider: { provider: ['model'] } },
    pricingMeta: { fetchedAt, modelCount },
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
  const { UsagePage, REFRESH_FEEDBACK_MS, REFRESH_HINT_ID } = load(
    path.join(projectRoot, 'src/client/components/UsagePage.tsx'),
  ).exports as {
    UsagePage: (props: unknown) => unknown
    REFRESH_FEEDBACK_MS: number
    REFRESH_HINT_ID: string
  }
  const props = { t, connection }
  const flush = async (count = 5): Promise<void> => {
    for (let index = 0; index < count; index += 1) await Promise.resolve()
  }
  return {
    calls,
    hooks,
    UsagePage,
    REFRESH_FEEDBACK_MS,
    REFRESH_HINT_ID,
    props,
    flush,
    render: () => hooks.render(UsagePage, props),
  }
}

function headerOf(tree: unknown) {
  return findAllElements(tree, element => element.type === 'header')[0]
}

function refreshButtonOf(tree: unknown) {
  const header = headerOf(tree)
  assert.ok(header)
  const buttons = findAllElements(header!, element => element.type === 'button')
  assert.equal(buttons.length, 1, 'the header has one merged refresh button')
  return buttons[0]!
}

function byClass(node: unknown, className: string) {
  return findAllElements(node, (element) => {
    const value = element.props.className
    return typeof value === 'string' && value.split(/\s+/).includes(className)
  })
}

test('header keeps the title left, summary pills then refresh in one right action group, and filters on their own row', async () => {
  const page = setupPage()
  let tree = page.render()
  assert.equal(page.calls.length, 1)
  assert.equal(page.calls[0]!.method, 'usage.query')
  tree = page.render()
  const header = headerOf(tree)
  assert.ok(header)
  const titleRow = byClass(header!, 'dsh-ai-usage-header')[0]
  assert.ok(titleRow, 'header has a dedicated title row')
  assert.equal(findAllElements(titleRow!, element => element.type === 'h1').length, 1)
  assert.equal(collectText(findAllElements(titleRow!, element => element.type === 'h1')[0]!), 'AI Usage')
  assert.equal(findElement(titleRow!, 'FilterBar'), undefined, 'filters are not in the title row')
  assert.equal(findElement(titleRow!, 'SummaryPills'), undefined, 'pills wait for a visible snapshot')
  const actions = byClass(titleRow!, 'dsh-ai-usage-headerRight')[0]
  assert.ok(actions, 'the title row has one right action group')
  assert.equal(findAllElements(actions!, element => element.type === 'button').length, 1,
    'the refresh button sits in the right action group')
  assert.equal(findElement(actions!, 'FilterBar'), undefined, 'filters stay out of the action group')
  assert.ok(findElement(header!, 'FilterBar'), 'the filter bar occupies its own row in the header')
  assert.equal(byClass(tree, 'dsh-ai-usage-toolbar').length, 0, 'the old shared toolbar row is gone')
  const refresh = refreshButtonOf(tree)
  assert.equal(collectText(refresh), 'Refresh')
  assert.match(String(refresh.props.className), /dsh-ai-usage-refreshButton/)
  assert.doesNotMatch(String(refresh.props.className), /Primary/)
  assert.equal(findAllElements(header!, element => element.props.title !== undefined).length, 0)
  assert.equal(findAllElements(header!, element => element.type === 'button').length, 1)
  assert.equal(refresh.props['aria-describedby'], page.REFRESH_HINT_ID)
  const bubble = findAllElements(header!, element => element.props.role === 'tooltip')[0]
  assert.ok(bubble)
  assert.equal(bubble!.props.id, page.REFRESH_HINT_ID)
  assert.equal(collectText(bubble!), 'Pricing catalog not loaded')
  assert.ok(findElement(tree, 'FilterBar'))
  assert.equal(findElement(tree, 'SummaryCards'), undefined)

  page.calls[0]!.resolve({ ok: true, value: pageResult(Date.UTC(2025, 0, 1), 3) })
  await page.flush()
  tree = page.render()
  assert.equal(findElement(tree, 'SummaryCards'), undefined)
  const pills = findElement(tree, 'SummaryPills')
  assert.ok(pills, 'summary pills replace the old four-cell summary card')
  assert.equal((pills!.props.summary as { totalTokens: number }).totalTokens, 150)
  const loadedHeader = headerOf(tree)!
  const loadedTitleRow = byClass(loadedHeader, 'dsh-ai-usage-header')[0]!
  const loadedActions = byClass(loadedTitleRow, 'dsh-ai-usage-headerRight')[0]!
  const loadedPills = findElement(loadedActions, 'SummaryPills')
  assert.ok(loadedPills, 'summary pills render in the right action group')
  assert.equal((loadedPills!.props.summary as { totalTokens: number }).totalTokens, 150)
  assert.equal(findElement(loadedTitleRow, 'FilterBar'), undefined, 'filters stay out of the title row')
  assert.equal(findElement(loadedActions, 'FilterBar'), undefined, 'filters stay out of the action group')
  const actionOrder = findAllElements(loadedActions, element =>
    element.type === 'button'
    || (typeof element.type === 'function' && element.type.name === 'SummaryPills'))
  assert.equal(actionOrder.length, 2, 'the action group holds the summary pills and one refresh button')
  assert.equal((actionOrder[0]!.type as { name?: string }).name, 'SummaryPills',
    'summary pills stay to the left of the refresh button in DOM order')
  assert.equal(actionOrder[1]!.type, 'button')
  const layout = byClass(tree, 'dsh-ai-usage-layout')[0]
  assert.ok(layout, 'chart and table sit in one layout container')
  assert.ok(findElement(layout!, 'UsageBarChart'))
  assert.ok(findElement(layout!, 'BreakdownTable'))
  const pricingBubble = findAllElements(tree, element => element.props.role === 'tooltip')
    .find(element => collectText(element).startsWith('Synced: '))
  assert.ok(pricingBubble, 'the refresh button carries the compact pricing bubble')
  assert.equal(
    collectText(pricingBubble!),
    `Synced: ${formatShortDateTimeLocal(Date.UTC(2025, 0, 1))}\nModels: 3`,
  )
  assert.doesNotMatch(collectText(pricingBubble!), /·|Pricing updated/)
  page.hooks.dispose()
})

test('refresh first calls pricing.refresh(force), then usage.query, disables re-entry, and shows brief Refreshed', async () => {
  const page = setupPage()
  let tree = page.render()
  page.calls[0]!.resolve({ ok: true, value: pageResult(Date.UTC(2025, 0, 1), 3) })
  await page.flush()
  tree = page.render()
  let refresh = refreshButtonOf(tree)
  assert.equal(refresh.props.disabled, false)

  refresh.props.onClick()
  refresh.props.onClick()
  assert.equal(page.calls.length, 2, 'duplicate clicks while in flight are ignored')
  assert.equal(page.calls[1]!.method, 'pricing.refresh')
  assert.deepEqual(page.calls[1]!.payload, { force: true })
  tree = page.render()
  refresh = refreshButtonOf(tree)
  assert.equal(collectText(refresh), 'Refreshing…')
  assert.equal(refresh.props.disabled, true)
  assert.equal(refresh.props['aria-busy'], true)
  refresh.props.onClick()
  assert.equal(page.calls.length, 2)

  page.calls[1]!.resolve({
    ok: true,
    value: { ok: true, modelCount: 5, fetchedAt: Date.UTC(2025, 0, 2), fromCache: false },
  })
  await page.flush()
  tree = page.render()
  tree = page.render()
  assert.equal(page.calls.length, 3)
  assert.equal(page.calls[2]!.method, 'usage.query')
  refresh = refreshButtonOf(tree)
  assert.equal(collectText(refresh), 'Refreshed')
  assert.equal(refresh.props.disabled, true, 'waits for the follow-up usage query')
  assert.equal(refresh.props['aria-busy'], true)

  page.calls[2]!.resolve({ ok: true, value: pageResult(Date.UTC(2025, 0, 2), 5) })
  await page.flush()
  tree = page.render()
  refresh = refreshButtonOf(tree)
  assert.equal(collectText(refresh), 'Refreshed')
  assert.equal(refresh.props.disabled, false)

  await new Promise(resolve => setTimeout(resolve, page.REFRESH_FEEDBACK_MS + 60))
  tree = page.render()
  assert.equal(collectText(refreshButtonOf(tree)), 'Refresh')
  page.hooks.dispose()
})

test('pricing refresh failure still refreshes usage and shows a gentle retryable error', async () => {
  const page = setupPage()
  let tree = page.render()
  page.calls[0]!.resolve({ ok: true, value: pageResult(Date.UTC(2025, 0, 1), 3) })
  await page.flush()
  tree = page.render()

  refreshButtonOf(tree).props.onClick()
  assert.equal(page.calls.length, 2)
  assert.equal(page.calls[1]!.method, 'pricing.refresh')
  page.calls[1]!.resolve({
    ok: true,
    value: { ok: false, modelCount: 0, fetchedAt: 0, fromCache: true },
  })
  await page.flush()
  tree = page.render()
  tree = page.render()
  assert.equal(page.calls.length, 3)
  assert.equal(page.calls[2]!.method, 'usage.query', 'usage is refreshed even when pricing failed')
  assert.equal(collectText(refreshButtonOf(tree)), 'Refresh')

  const alerts = findAllElements(tree, element => element.props.role === 'alert')
  assert.equal(alerts.length, 1)
  assert.match(collectText(alerts[0]!), /Could not refresh the pricing catalog\./)
  assert.equal(findAllElements(alerts[0]!, element => element.type === 'button').length, 1)
  page.calls[2]!.resolve({ ok: true, value: pageResult(Date.UTC(2025, 0, 1), 3) })
  await page.flush()
  tree = page.render()

  const alert = findAllElements(tree, element => element.props.role === 'alert')[0]!
  findAllElements(alert, element => element.type === 'button')[0]!.props.onClick()
  assert.equal(page.calls.length, 4)
  assert.equal(page.calls[3]!.method, 'pricing.refresh')
  assert.deepEqual(page.calls[3]!.payload, { force: true })

  // A thrown transport error reports its detail but still applies the same
  // fall-through to the usage query.
  page.calls[3]!.reject(new Error('network down'))
  await page.flush()
  tree = page.render()
  tree = page.render()
  assert.equal(page.calls.length, 5)
  assert.equal(page.calls[4]!.method, 'usage.query')
  const thrownAlert = findAllElements(tree, element => element.props.role === 'alert')[0]!
  assert.match(collectText(thrownAlert), /network down/)
  page.hooks.dispose()
})

test('refresh still updates pricing metadata with invalid custom dates without issuing a usage query', async () => {
  const page = setupPage()
  let tree = page.render()
  page.calls[0]!.resolve({ ok: true, value: pageResult(Date.UTC(2025, 0, 1), 3) })
  await page.flush()
  tree = page.render()

  const filterBar = findElement(tree, 'FilterBar')
  assert.ok(filterBar)
  filterBar!.props.onChange({
    ...filterBar!.props.value,
    range: 'custom',
    startDate: '',
    endDate: filterBar!.props.value.endDate,
  })
  tree = page.render()
  assert.equal(page.calls.length, 1, 'invalid custom dates never fetch usage')
  assert.equal(findElement(tree, 'SummaryPills'), undefined)
  const invalidBar = findElement(tree, 'FilterBar')
  assert.equal(invalidBar!.props.value.startDate, '')

  refreshButtonOf(tree).props.onClick()
  assert.equal(page.calls.length, 2)
  assert.equal(page.calls[1]!.method, 'pricing.refresh')
  page.calls[1]!.resolve({
    ok: true,
    value: { ok: true, modelCount: 5, fetchedAt: Date.UTC(2025, 0, 2), fromCache: false },
  })
  await page.flush()
  tree = page.render()
  tree = page.render()
  assert.equal(page.calls.length, 2, 'no usage query while the custom range is invalid')
  assert.equal(collectText(refreshButtonOf(tree)), 'Refreshed')
  const refreshedBubble = findAllElements(tree, element => element.props.role === 'tooltip')
    .find(element => collectText(element).startsWith('Synced: '))
  assert.ok(refreshedBubble)
  assert.equal(
    collectText(refreshedBubble!),
    `Synced: ${formatShortDateTimeLocal(Date.UTC(2025, 0, 2))}\nModels: 5`,
  )
  page.hooks.dispose()
})

test('load and pricing errors can coexist and each alert retries its own request', async () => {
  const page = setupPage()
  let tree = page.render()
  page.calls[0]!.resolve({ ok: true, value: pageResult(Date.UTC(2025, 0, 1), 3) })
  await page.flush()
  tree = page.render()

  // Trigger a usage reload through the refresh flow after failing pricing.
  refreshButtonOf(tree).props.onClick()
  assert.equal(page.calls.length, 2)
  page.calls[1]!.resolve({ ok: true, value: { ok: false, modelCount: 0, fetchedAt: 0, fromCache: true } })
  await page.flush()
  tree = page.render()
  tree = page.render()
  assert.equal(page.calls.length, 3)
  assert.equal(page.calls[2]!.method, 'usage.query')
  page.calls[2]!.reject(new Error('data boom'))
  await page.flush()
  tree = page.render()

  const alerts = findAllElements(tree, element => element.props.role === 'alert')
  assert.equal(alerts.length, 2)
  const loadAlert = alerts.find(alert => collectText(alert).includes('Could not load usage data.'))
  const pricingAlert = alerts.find(alert => collectText(alert).includes('Could not refresh the pricing catalog.'))
  assert.ok(loadAlert)
  assert.ok(pricingAlert)
  assert.match(collectText(loadAlert!), /data boom/)
  assert.equal(findAllElements(loadAlert!, element => element.type === 'button').length, 1)
  assert.equal(findAllElements(pricingAlert!, element => element.type === 'button').length, 1)

  findAllElements(loadAlert!, element => element.type === 'button')[0]!.props.onClick()
  tree = page.render()
  assert.equal(page.calls.length, 4)
  assert.equal(page.calls[3]!.method, 'usage.query')
  assert.equal(page.calls[3]!.payload !== undefined, true)
  tree = page.render()
  // Starting the usage retry clears the load error; the pricing alert remains.
  const remainingAfterLoadRetry = findAllElements(tree, element => element.props.role === 'alert')
  assert.equal(remainingAfterLoadRetry.length, 1)
  assert.match(collectText(remainingAfterLoadRetry[0]!), /Could not refresh the pricing catalog\./)

  findAllElements(remainingAfterLoadRetry[0]!, element => element.type === 'button')[0]!.props.onClick()
  assert.equal(page.calls.length, 5)
  assert.equal(page.calls[4]!.method, 'pricing.refresh')
  assert.deepEqual(page.calls[4]!.payload, { force: true })
  tree = page.render()
  // Retrying pricing clears the pricing alert immediately while the request is in flight.
  assert.equal(findAllElements(tree, element => element.props.role === 'alert').length, 0)
  page.hooks.dispose()
})

test('usage page passes the same breakdown rows to the chart for legend hover totals', async () => {
  const page = setupPage()
  let tree = page.render()
  const result = pageResult(Date.UTC(2025, 0, 1), 3)
  page.calls[0]!.resolve({ ok: true, value: result })
  await page.flush()
  tree = page.render()
  const chart = findElement(tree, 'UsageBarChart')
  assert.ok(chart)
  assert.deepEqual(chart!.props.breakdown, result.breakdown)
  const table = findElement(tree, 'BreakdownTable')
  assert.ok(table)
  assert.deepEqual(table!.props.rows, result.breakdown)
  page.hooks.dispose()
})
