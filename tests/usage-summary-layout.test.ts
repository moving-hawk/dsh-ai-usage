import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { USAGE_PAGE_CSS } from '../src/client/styles.ts'
import {
  collectText,
  createHooks,
  createJsxRuntime,
  createLoader,
  findAllElements,
  findElement,
  type JsxElement,
} from './support/tsx-harness.ts'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))

const MESSAGES: Record<string, string> = {
  'page.title': 'AI Usage',
  'page.pricingError': 'Could not refresh the pricing catalog.',
  'page.loadError': 'Could not load usage data.',
  'action.updatePricing': 'Update pricing',
  'action.updatingPricing': 'Updating…',
  'action.updatedPricing': 'Updated',
  'action.refreshData': 'Refresh data',
  'action.refreshingData': 'Refreshing…',
  'action.retry': 'Retry',
  'summary.aria': 'Usage summary',
  'summary.short.tokens': 'Tokens',
  'summary.short.cost': 'Cost',
  'summary.short.requests': 'Requests',
  'summary.short.cacheHitRate': 'Hit rate',
  'summary.totalTokens': 'Total tokens',
  'summary.cost': 'Cost',
  'summary.requests': 'Requests',
  'summary.cacheHitRate': 'Cache hit rate',
  'summary.input': 'Input',
  'summary.output': 'Output',
  'summary.cacheRead': 'Cache read',
  'summary.cacheWrite': 'Cache write',
  'summary.read': 'Read',
  'summary.write': 'Write',
  'summary.hit': 'Hit',
  'summary.miss': 'Miss',
  'summary.pricingUpdated': 'Pricing updated {time}',
  'summary.pricingNotFetched': 'Pricing catalog not loaded',
  'summary.pricingModels': 'Models: {count}',
  'filter.customRangeMissing': 'Select both a start date and an end date.',
}

function t(key: string, params: Record<string, unknown> = {}): string {
  const template = MESSAGES[key] ?? key
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (
    name in params ? String(params[name]) : match
  ))
}

function byClass(node: unknown, className: string): JsxElement[] {
  return findAllElements(node, (element) => {
    const value = element.props.className
    return typeof value === 'string' && value.split(/\s+/).includes(className)
  })
}

function breakdownRow(
  provider: string,
  model: string,
  requests: number,
  costUsd: number,
  pricingStatus: 'matched' | 'reference' | 'free' | 'unmatched' = 'matched',
) {
  return {
    provider,
    model,
    inputTokens: requests * 100,
    outputTokens: requests * 50,
    cacheReadTokens: requests * 100,
    cacheWriteTokens: requests * 25,
    reasoningTokens: 0,
    requests,
    totalTokens: requests * 275,
    costUsd,
    matchType: 'exact',
    pricingStatus,
    isReferencePrice: false,
  }
}

function summaryData(overrides: Record<string, unknown> = {}) {
  return {
    inputTokens: 1000,
    outputTokens: 500,
    cacheReadTokens: 2000,
    cacheWriteTokens: 250,
    reasoningTokens: 0,
    requests: 12,
    totalTokens: 3750,
    costUsd: 1.25,
    cacheHitRate: 2000 / 3250,
    costParts: { input: 0.5, output: 0.25, cacheRead: 0.3, cacheWrite: 0.2 },
    ...overrides,
  }
}

function breakdownData() {
  return [
    breakdownRow('openai', 'gpt-4o', 7, 0.8),
    breakdownRow('anthropic', 'claude-3', 3, 0.45, 'reference'),
    breakdownRow('openai', 'gpt-4o-mini', 2, 0, 'free'),
  ]
}

function setupSummary(overrides: Record<string, unknown> = {}) {
  const hooks = createHooks()
  const load = createLoader(hooks.react, createJsxRuntime())
  const { SummaryCards } = load(path.join(projectRoot, 'src/client/components/SummaryCards.tsx')).exports as {
    SummaryCards: (props: unknown) => unknown
  }
  const props = {
    summary: summaryData(),
    costCoverage: 'full',
    t,
    ...overrides,
  }
  return {
    hooks,
    props,
    render: () => hooks.render(SummaryCards, props),
  }
}

test('summary cells toggle their own content in place, independently, without expansion rows or title', () => {
  const { render } = setupSummary()
  let tree = render()
  let cells = byClass(tree, 'dsh-ai-usage-stat')
  assert.equal(cells.length, 4)
  assert.equal(findAllElements(tree, element => element.type === 'details').length, 0)
  assert.equal(byClass(tree, 'dsh-ai-usage-summaryExpansion').length, 0)
  assert.equal(byClass(tree, 'dsh-ai-usage-statParts').length, 0)
  assert.equal(byClass(tree, 'dsh-ai-usage-statRows').length, 0)
  assert.deepEqual(cells.map(cell => cell.type), ['button', 'button', 'div', 'button'])
  assert.equal(byClass(tree, 'dsh-ai-usage-statStatic').length, 1)
  assert.deepEqual(cells.map(cell => collectText(cell)), ['Tokens3,750', 'Cost$1.25', 'Requests12', 'Hit rate61.5%'])
  for (const cell of cells) assert.equal(cell.props.title, undefined)
  let buttons = findAllElements(tree, element => element.type === 'button')
  assert.equal(buttons.length, 3)
  assert.deepEqual(buttons.map(button => button.props['aria-pressed']), [false, false, false])
  assert.deepEqual(buttons.map(button => button.props['aria-label']), [
    'Total tokens: 3,750',
    'Cost: $1.25',
    'Cache hit rate: 61.5%',
  ])
  // Requests is static: no hover/interactive class, click handler, or pressed state.
  assert.equal('onClick' in cells[2]!.props, false)
  assert.equal(cells[2]!.props['aria-pressed'], undefined)
  assert.match(String(cells[2]!.props.className), /dsh-ai-usage-statStatic/)

  // Token swaps to an in-cell 2×2 grid of Input/Output/Read/Write.
  cells[0]!.props.onClick()
  tree = render()
  cells = byClass(tree, 'dsh-ai-usage-stat')
  assert.deepEqual(cells.map(cell => cell.props['aria-pressed']), [true, false, undefined, false])
  assert.equal(byClass(cells[0]!, 'dsh-ai-usage-statPart').length, 4)
  assert.deepEqual(
    byClass(cells[0]!, 'dsh-ai-usage-statPartLabel').map(node => collectText(node)),
    ['Input', 'Output', 'Read', 'Write'],
  )
  assert.deepEqual(
    byClass(cells[0]!, 'dsh-ai-usage-statPartValue').map(node => collectText(node)),
    ['1,000', '500', '2,000', '250'],
  )
  assert.equal(
    cells[0]!.props['aria-label'],
    'Total tokens: Input 1,000, Output 500, Cache read 2,000, Cache write 250',
  )
  assert.equal(byClass(tree, 'dsh-ai-usage-summaryExpansion').length, 0)

  // Cost toggles independently; both Token and Cost stay expanded together.
  cells[1]!.props.onClick()
  tree = render()
  cells = byClass(tree, 'dsh-ai-usage-stat')
  assert.deepEqual(cells.map(cell => cell.props['aria-pressed']), [true, true, undefined, false])
  assert.deepEqual(
    byClass(cells[1]!, 'dsh-ai-usage-statPartLabel').map(node => collectText(node)),
    ['Input', 'Output', 'Read', 'Write'],
  )
  assert.deepEqual(
    byClass(cells[1]!, 'dsh-ai-usage-statPartValue').map(node => collectText(node)),
    ['$0.50', '$0.25', '$0.30', '$0.20'],
  )
  assert.equal(
    cells[1]!.props['aria-label'],
    'Cost: Input $0.50, Output $0.25, Cache read $0.30, Cache write $0.20',
  )
  assert.deepEqual(
    byClass(cells[0]!, 'dsh-ai-usage-statPartValue').map(node => collectText(node)),
    ['1,000', '500', '2,000', '250'],
  )

  // Hit rate toggles to Hit/Miss rows only; all three can be compared at once.
  cells[3]!.props.onClick()
  tree = render()
  cells = byClass(tree, 'dsh-ai-usage-stat')
  assert.deepEqual(cells.map(cell => cell.props['aria-pressed']), [true, true, undefined, true])
  assert.deepEqual(
    byClass(cells[3]!, 'dsh-ai-usage-statRowLabel').map(node => collectText(node)),
    ['Hit', 'Miss'],
  )
  assert.deepEqual(
    byClass(cells[3]!, 'dsh-ai-usage-statRowValue').map(node => collectText(node)),
    ['2,000', '1,250'],
  )
  assert.equal(cells[3]!.props['aria-label'], 'Cache hit rate: Hit 2,000, Miss 1,250')
  assert.equal(collectText(cells[2]!), 'Requests12')
  assert.equal(cells[2]!.type, 'div')

  // Tapping again restores only that cell; the others stay toggled.
  cells[0]!.props.onClick()
  tree = render()
  cells = byClass(tree, 'dsh-ai-usage-stat')
  assert.deepEqual(cells.map(cell => cell.props['aria-pressed']), [false, true, undefined, true])
  assert.equal(collectText(cells[0]!), 'Tokens3,750')
  cells[1]!.props.onClick()
  tree = render()
  cells = byClass(tree, 'dsh-ai-usage-stat')
  assert.equal(collectText(cells[1]!), 'Cost$1.25')
  cells[3]!.props.onClick()
  tree = render()
  cells = byClass(tree, 'dsh-ai-usage-stat')
  assert.equal(collectText(cells[3]!), 'Hit rate61.5%')
  assert.deepEqual(cells.map(cell => cell.props['aria-pressed']), [false, false, undefined, false])
})

test('cost cell is static for old Hosts without costParts or fully unknown coverage, never a fabricated breakdown', () => {
  const legacySummary = summaryData()
  delete (legacySummary as { costParts?: unknown }).costParts
  const legacy = setupSummary({ summary: legacySummary, costCoverage: 'partial' })
  let tree = legacy.render()
  let cells = byClass(tree, 'dsh-ai-usage-stat')
  assert.deepEqual(cells.map(cell => cell.type), ['button', 'div', 'div', 'button'])
  assert.equal(collectText(cells[1]!), 'Cost$1.25')
  assert.equal('onClick' in cells[1]!.props, false)
  assert.equal(cells[1]!.props['aria-pressed'], undefined)
  assert.equal(findAllElements(tree, element => element.props.title !== undefined).length, 0)
  // No fallback list, note, or click-away hint for old Hosts.
  assert.equal(byClass(tree, 'dsh-ai-usage-expansionList').length, 0)
  assert.doesNotMatch(collectText(tree), /Known prices only|No pricing available|gpt-4o/)

  const none = setupSummary({ costCoverage: 'none' })
  tree = none.render()
  cells = byClass(tree, 'dsh-ai-usage-stat')
  assert.equal(cells[1]!.type, 'div')
  assert.equal(collectText(cells[1]!), 'Cost—')
  assert.equal('onClick' in cells[1]!.props, false)
  assert.doesNotMatch(collectText(tree), /\$0\.00/)

  const free = setupSummary({
    summary: summaryData({ costUsd: 0, costParts: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }),
  })
  tree = free.render()
  cells = byClass(tree, 'dsh-ai-usage-stat')
  assert.equal(cells[1]!.type, 'button')
  assert.equal(collectText(cells[1]!), 'Cost$0.00')
  cells[1]!.props.onClick()
  tree = free.render()
  cells = byClass(tree, 'dsh-ai-usage-stat')
  assert.deepEqual(
    byClass(cells[1]!, 'dsh-ai-usage-statPartValue').map(node => collectText(node)),
    ['$0.00', '$0.00', '$0.00', '$0.00'],
  )

  // Expanded parts keep Output + <$0.0001 fit inside the compact cell without truncation.
  const tiny = setupSummary({
    summary: summaryData({
      costUsd: 0.00002,
      costParts: { input: 0.00001, output: 0.00001, cacheRead: 0, cacheWrite: 0 },
    }),
  })
  tree = tiny.render()
  cells = byClass(tree, 'dsh-ai-usage-stat')
  cells[1]!.props.onClick()
  tree = tiny.render()
  cells = byClass(tree, 'dsh-ai-usage-stat')
  assert.deepEqual(
    byClass(cells[1]!, 'dsh-ai-usage-statPartLabel').map(node => collectText(node)),
    ['Input', 'Output', 'Read', 'Write'],
  )
  assert.deepEqual(
    byClass(cells[1]!, 'dsh-ai-usage-statPartValue').map(node => collectText(node)),
    ['<$0.0001', '<$0.0001', '$0.00', '$0.00'],
  )

  // A partial range with costParts stays interactive and shows the supplied parts without a caveat line.
  const partial = setupSummary({ costCoverage: 'partial' })
  tree = partial.render()
  cells = byClass(tree, 'dsh-ai-usage-stat')
  assert.equal(cells[1]!.type, 'button')
  assert.equal(collectText(cells[1]!), 'Cost$1.25')
  cells[1]!.props.onClick()
  tree = partial.render()
  cells = byClass(tree, 'dsh-ai-usage-stat')
  assert.deepEqual(
    byClass(cells[1]!, 'dsh-ai-usage-statPartValue').map(node => collectText(node)),
    ['$0.50', '$0.25', '$0.30', '$0.20'],
  )
  assert.doesNotMatch(collectText(tree), /Known prices only/)
})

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
    breakdown: [breakdownRow('provider', 'model', 1, 0.5)],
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
  const { UsagePage, PRICING_UPDATED_FEEDBACK_MS } = load(
    path.join(projectRoot, 'src/client/components/UsagePage.tsx'),
  ).exports as {
    UsagePage: (props: unknown) => unknown
    PRICING_UPDATED_FEEDBACK_MS: number
  }
  const props = { t, connection }
  const flush = async (count = 4): Promise<void> => {
    for (let index = 0; index < count; index += 1) await Promise.resolve()
  }
  return {
    calls,
    hooks,
    UsagePage,
    PRICING_UPDATED_FEEDBACK_MS,
    props,
    flush,
    render: () => hooks.render(UsagePage, props),
  }
}

test('header direct update button sends one pricing request, shows Updating then brief Updated feedback', async () => {
  const page = setupPage()
  let tree = page.render()
  page.calls[0]!.resolve({ ok: true, value: pageResult(Date.UTC(2025, 0, 1), 3) })
  await page.flush()
  tree = page.render()

  const header = findAllElements(tree, element => element.type === 'header')[0]
  assert.ok(header)
  assert.equal(findAllElements(header, element => element.type === 'details').length, 0)
  assert.equal(byClass(header, 'dsh-ai-usage-pricingDetails').length, 0)
  let headerButtons = findAllElements(header, element => element.type === 'button')
  assert.deepEqual(headerButtons.map(button => collectText(button)), ['Update pricing', 'Refresh data'])
  const updateButton = headerButtons[0]!
  assert.match(String(updateButton.props.title), /Pricing updated.*Models: 3/)
  assert.match(String(updateButton.props['aria-label']), /^Update pricing: Pricing updated.*Models: 3/)
  assert.doesNotMatch(collectText(header), /Models: 3|Pricing updated/)

  updateButton.props.onClick()
  updateButton.props.onClick()
  assert.equal(page.calls.length, 2)
  assert.equal(page.calls[1]!.method, 'pricing.refresh')
  assert.deepEqual(page.calls[1]!.payload, { force: true })

  tree = page.render()
  headerButtons = findAllElements(findAllElements(tree, element => element.type === 'header')[0]!, element => element.type === 'button')
  assert.equal(collectText(headerButtons[0]!), 'Updating…')
  assert.equal(headerButtons[0]!.props.disabled, true)
  assert.equal(headerButtons[0]!.props['aria-busy'], true)
  headerButtons[0]!.props.onClick()
  assert.equal(page.calls.length, 2)

  page.calls[1]!.resolve({
    ok: true,
    value: { ok: true, modelCount: 5, fetchedAt: Date.UTC(2025, 0, 2), fromCache: false },
  })
  await page.flush()
  tree = page.render()
  assert.equal(page.calls.length, 3)
  assert.equal(page.calls[2]!.method, 'usage.query')
  headerButtons = findAllElements(findAllElements(tree, element => element.type === 'header')[0]!, element => element.type === 'button')
  assert.equal(collectText(headerButtons[0]!), 'Updated')
  assert.equal(headerButtons[0]!.props.disabled, false)
  assert.match(String(headerButtons[0]!.props.title), /Pricing updated.*Models: 5/)
  assert.match(String(headerButtons[0]!.props['aria-label']), /^Updated: Pricing updated.*Models: 5/)
  assert.doesNotMatch(collectText(findAllElements(tree, element => element.type === 'header')[0]!), /Models: 5|Pricing updated/)

  page.calls[2]!.resolve({ ok: true, value: pageResult(Date.UTC(2025, 0, 2), 5) })
  await page.flush()
  tree = page.render()
  await new Promise(resolve => setTimeout(resolve, page.PRICING_UPDATED_FEEDBACK_MS + 60))
  tree = page.render()
  headerButtons = findAllElements(findAllElements(tree, element => element.type === 'header')[0]!, element => element.type === 'button')
  assert.equal(collectText(headerButtons[0]!), 'Update pricing')
  page.hooks.dispose()
})

test('pricing refresh failure keeps old metadata in title/aria and shows the localized retry error', async () => {
  const page = setupPage()
  let tree = page.render()
  page.calls[0]!.resolve({ ok: true, value: pageResult(Date.UTC(2025, 0, 1), 3) })
  await page.flush()
  tree = page.render()

  let updateButton = findAllElements(findAllElements(tree, element => element.type === 'header')[0]!, element => element.type === 'button')[0]!
  updateButton.props.onClick()
  assert.equal(page.calls.length, 2)
  page.calls[1]!.resolve({ ok: true, value: { ok: false, modelCount: 3, fetchedAt: 0, fromCache: true } })
  await page.flush()
  tree = page.render()

  updateButton = findAllElements(findAllElements(tree, element => element.type === 'header')[0]!, element => element.type === 'button')[0]!
  assert.equal(collectText(updateButton), 'Update pricing')
  assert.match(String(updateButton.props.title), /Models: 3/)
  assert.match(String(updateButton.props['aria-label']), /Models: 3/)
  const alert = findAllElements(tree, element => element.props.role === 'alert')[0]
  assert.ok(alert)
  assert.match(collectText(alert), /Could not refresh the pricing catalog\./)
  assert.match(collectText(alert), /Retry/)
  assert.equal(page.calls.length, 2)

  const retry = findAllElements(alert, element => element.type === 'button')[0]
  assert.ok(retry)
  retry.props.onClick()
  assert.equal(page.calls.length, 3)
  assert.equal(page.calls[2]!.method, 'pricing.refresh')
  page.hooks.dispose()
})

test('pricing metadata updates title/aria without a query when custom dates are invalid', async () => {
  const page = setupPage()
  let tree = page.render()
  page.calls[0]!.resolve({ ok: true, value: pageResult(Date.UTC(2025, 0, 1), 3) })
  await page.flush()
  tree = page.render()

  const filterBar = findElement(tree, 'FilterBar')
  assert.ok(filterBar)
  filterBar.props.onChange({ ...filterBar.props.value, range: 'custom', startDate: '', endDate: filterBar.props.value.endDate })
  tree = page.render()
  assert.equal(page.calls.length, 1)
  const invalidBar = findElement(tree, 'FilterBar')
  assert.ok(invalidBar)
  assert.equal(invalidBar.props.value.startDate, '')

  let updateButton = findAllElements(findAllElements(tree, element => element.type === 'header')[0]!, element => element.type === 'button')[0]!
  updateButton.props.onClick()
  assert.equal(page.calls.length, 2)
  assert.equal(page.calls[1]!.method, 'pricing.refresh')
  page.calls[1]!.resolve({
    ok: true,
    value: { ok: true, modelCount: 5, fetchedAt: Date.UTC(2025, 0, 2), fromCache: false },
  })
  await page.flush()
  tree = page.render()
  assert.equal(page.calls.length, 2)
  updateButton = findAllElements(findAllElements(tree, element => element.type === 'header')[0]!, element => element.type === 'button')[0]!
  assert.equal(collectText(updateButton), 'Updated')
  assert.match(String(updateButton.props.title), /Pricing updated.*Models: 5/)
  assert.match(String(updateButton.props['aria-label']), /^Updated: Pricing updated.*Models: 5/)
  assert.doesNotMatch(collectText(findAllElements(tree, element => element.type === 'header')[0]!), /Models: 5|Pricing updated/)
  page.hooks.dispose()
})

test('load and pricing errors can coexist and each alert retries its own request', async () => {
  const page = setupPage()
  let tree = page.render()
  page.calls[0]!.resolve({ ok: true, value: pageResult(Date.UTC(2025, 0, 1), 3) })
  await page.flush()
  tree = page.render()

  let headerButtons = findAllElements(
    findAllElements(tree, element => element.type === 'header')[0]!,
    element => element.type === 'button',
  )
  headerButtons[1]!.props.onClick()
  tree = page.render()
  assert.equal(page.calls.length, 2)
  assert.equal(page.calls[1]!.method, 'usage.query')
  page.calls[1]!.reject(new Error('data boom'))
  await page.flush()
  tree = page.render()
  let alerts = findAllElements(tree, element => element.props.role === 'alert')
  assert.equal(alerts.length, 1)
  assert.match(collectText(alerts[0]!), /Could not load usage data\. data boom/)

  headerButtons = findAllElements(
    findAllElements(tree, element => element.type === 'header')[0]!,
    element => element.type === 'button',
  )
  headerButtons[0]!.props.onClick()
  assert.equal(page.calls.length, 3)
  assert.equal(page.calls[2]!.method, 'pricing.refresh')
  page.calls[2]!.resolve({ ok: true, value: { ok: false, modelCount: 3, fetchedAt: 0, fromCache: true } })
  await page.flush()
  tree = page.render()

  alerts = findAllElements(tree, element => element.props.role === 'alert')
  assert.equal(alerts.length, 2)
  const loadAlert = alerts.find(alert => collectText(alert).includes('Could not load usage data.'))
  const pricingAlert = alerts.find(alert => collectText(alert).includes('Could not refresh the pricing catalog.'))
  assert.ok(loadAlert)
  assert.ok(pricingAlert)
  assert.match(collectText(loadAlert), /data boom/)
  assert.equal(findAllElements(loadAlert, element => element.type === 'button').length, 1)
  assert.equal(findAllElements(pricingAlert, element => element.type === 'button').length, 1)

  findAllElements(loadAlert, element => element.type === 'button')[0]!.props.onClick()
  tree = page.render()
  assert.equal(page.calls.length, 4)
  assert.equal(page.calls[3]!.method, 'usage.query')
  tree = page.render()
  alerts = findAllElements(tree, element => element.props.role === 'alert')
  assert.equal(alerts.length, 1)
  assert.match(collectText(alerts[0]!), /Could not refresh the pricing catalog\./)

  findAllElements(alerts[0]!, element => element.type === 'button')[0]!.props.onClick()
  assert.equal(page.calls.length, 5)
  assert.equal(page.calls[4]!.method, 'pricing.refresh')
  assert.deepEqual(page.calls[4]!.payload, { force: true })
  tree = page.render()
  assert.equal(findAllElements(tree, element => element.props.role === 'alert').length, 0)
  page.hooks.dispose()
})

test('summary and obsolete styles match the compact in-cell design and container breakpoints', () => {
  for (const obsolete of [
    'dsh-ai-usage-pricingDetails',
    'dsh-ai-usage-pricingSummary',
    'dsh-ai-usage-pricingPanel',
    'dsh-ai-usage-detailsSummary',
    'dsh-ai-usage-statDetails',
    'dsh-ai-usage-statMeta',
    'dsh-ai-usage-split',
    'dsh-ai-usage-summaryExpansion',
    'dsh-ai-usage-expansionGrid',
    'dsh-ai-usage-expansionList',
    'dsh-ai-usage-statNote',
    'dsh-ai-usage-barChartNote',
    'dsh-ai-usage-tooltipNote',
  ]) {
    assert.equal(USAGE_PAGE_CSS.includes(obsolete), false, obsolete)
  }
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-body\s*\{[^}]*container-type:\s*inline-size/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-summary\s*\{[^}]*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-summary\s*\{[^}]*grid-auto-rows:\s*64px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-stat\s*\{[^}]*height:\s*64px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-stat\s*\{[^}]*padding:\s*0 14px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-statLabel\s*\{[^}]*font-size:\s*12px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-statValue\s*\{[^}]*font-size:\s*18px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-statValue\s*\{[^}]*white-space:\s*nowrap/)
  assert.doesNotMatch(USAGE_PAGE_CSS, /\.dsh-ai-usage-statValue\s*\{[^}]*(?:overflow\s*:|text-overflow:|overflow-wrap:)/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-stat:focus-visible/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-statInteractive\[aria-pressed='true'\]/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-statParts\s*\{[^}]*column-gap:\s*4px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-statPart\s*\{[^}]*gap:\s*2px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-statPartLabel\s*\{[^}]*font-size:\s*10\.5px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-statPartValue\s*\{[^}]*font-size:\s*11\.5px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-statPartValue\s*\{[^}]*white-space:\s*nowrap/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-statPartValue\s*\{[^}]*text-align:\s*right/)
  assert.doesNotMatch(USAGE_PAGE_CSS, /\.dsh-ai-usage-statPartValue\s*\{[^}]*(?:overflow\s*:|text-overflow:|overflow-wrap:\s*anywhere)/)

  const mediumStart = USAGE_PAGE_CSS.indexOf('@container (max-width: 760px)')
  const compactStart = USAGE_PAGE_CSS.indexOf('@container (max-width: 480px)')
  const narrowStart = USAGE_PAGE_CSS.indexOf('@container (max-width: 440px)')
  const fourColNarrowStart = USAGE_PAGE_CSS.indexOf('@container (min-width: 761px) and (max-width: 880px)')
  assert.ok(mediumStart >= 0)
  assert.ok(compactStart > mediumStart)
  assert.ok(narrowStart > compactStart)
  assert.ok(fourColNarrowStart > narrowStart)
  const medium = USAGE_PAGE_CSS.slice(mediumStart, compactStart)
  assert.match(medium, /\.dsh-ai-usage-summary\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/)
  assert.match(medium, /\.dsh-ai-usage-stat \+ \.dsh-ai-usage-stat\s*\{[^}]*border-left:\s*0;/)
  assert.match(medium, /\.dsh-ai-usage-stat:nth-child\(even\)\s*\{[^}]*border-left:\s*0\.5px solid/)
  assert.match(medium, /\.dsh-ai-usage-stat:nth-child\(n \+ 3\)\s*\{[^}]*border-top:\s*0\.5px solid/)
  const compact = USAGE_PAGE_CSS.slice(compactStart, narrowStart)
  assert.match(compact, /\.dsh-ai-usage-stat\s*\{[^}]*padding:\s*0 8px/)
  assert.match(compact, /\.dsh-ai-usage-statValue\s*\{[^}]*font-size:\s*clamp\(14px, 5\.4cqw, 18px\)/)
  const narrow = USAGE_PAGE_CSS.slice(narrowStart, fourColNarrowStart)
  assert.match(narrow, /\.dsh-ai-usage-statPart\s*\{[^}]*flex-direction:\s*column/)
  assert.match(narrow, /\.dsh-ai-usage-statPart\s*\{[^}]*align-items:\s*flex-start/)
  assert.match(narrow, /\.dsh-ai-usage-statPartValue\s*\{[^}]*align-self:\s*stretch/)
  const fourColNarrow = USAGE_PAGE_CSS.slice(fourColNarrowStart)
  assert.match(fourColNarrow, /\.dsh-ai-usage-statPart\s*\{[^}]*flex-direction:\s*column/)
  assert.match(fourColNarrow, /\.dsh-ai-usage-statPart\s*\{[^}]*align-items:\s*flex-start/)
  assert.match(fourColNarrow, /\.dsh-ai-usage-statPartValue\s*\{[^}]*align-self:\s*stretch/)
})
