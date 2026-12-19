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
  'summary.cost': 'Estimated cost (USD)',
  'summary.requests': 'Requests',
  'summary.cacheHitRate': 'Cache hit rate',
  'summary.input': 'Input',
  'summary.output': 'Output',
  'summary.cacheRead': 'Cache read',
  'summary.cacheWrite': 'Cache write',
  'summary.knownOnly': 'Known prices only',
  'summary.costUnknown': 'No pricing available',
  'summary.hit': 'Hit',
  'summary.miss': 'Miss',
  'summary.totalInput': 'Total input',
  'summary.hitTitle': 'Cache hit tokens (cache read)',
  'summary.missTitle': 'Cache miss tokens (input + cache write)',
  'summary.totalInputTitle': 'Total input tokens (input + cache read + cache write)',
  'summary.noRequests': 'No requests',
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
    breakdown: breakdownData(),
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

test('summary strip has tappable equal cells, single shared expansion, and tap-again collapse', () => {
  const { render } = setupSummary()
  let tree = render()
  let buttons = findAllElements(tree, element => element.type === 'button')
  assert.equal(buttons.length, 4)
  assert.equal(findAllElements(tree, element => element.type === 'details').length, 0)
  assert.deepEqual(
    buttons.map(button => button.props['aria-expanded']),
    [false, false, false, false],
  )
  assert.deepEqual(
    byClass(tree, 'dsh-ai-usage-statLabel').map(node => collectText(node)),
    ['Tokens', 'Cost', 'Requests', 'Hit rate'],
  )
  assert.deepEqual(
    byClass(tree, 'dsh-ai-usage-statValue').map(node => collectText(node)),
    ['3,750', '$1.25', '12', '61.5%'],
  )
  assert.equal(buttons[0]!.props['aria-label'], 'Total tokens: 3,750')
  assert.equal(buttons[1]!.props['aria-label'], 'Estimated cost (USD): $1.25')
  assert.equal(byClass(tree, 'dsh-ai-usage-summaryExpansion').length, 0)

  buttons[0]!.props.onClick()
  tree = render()
  buttons = findAllElements(tree, element => element.type === 'button')
  assert.deepEqual(buttons.map(button => button.props['aria-expanded']), [true, false, false, false])
  assert.match(String(buttons[0]!.props.className), /dsh-ai-usage-statActive/)
  assert.equal(buttons[0]!.props['aria-controls'], 'dsh-ai-usage-summary-expansion')
  for (const other of buttons.slice(1)) assert.equal(other.props['aria-controls'], undefined)
  let expansion = byClass(tree, 'dsh-ai-usage-summaryExpansion')[0]
  assert.ok(expansion)
  assert.equal(expansion.props.id, 'dsh-ai-usage-summary-expansion')
  assert.equal(expansion.props.role, 'region')
  assert.equal(expansion.props['aria-label'], 'Total tokens')
  assert.deepEqual(
    byClass(expansion, 'dsh-ai-usage-expansionItem').map(item => collectText(item)),
    ['Input1,000', 'Output500', 'Cache read2,000', 'Cache write250'],
  )

  // Tapping the active cell again collapses the shared expansion.
  buttons[0]!.props.onClick()
  tree = render()
  assert.equal(byClass(tree, 'dsh-ai-usage-summaryExpansion').length, 0)
  assert.deepEqual(
    findAllElements(tree, element => element.type === 'button').map(button => button.props['aria-expanded']),
    [false, false, false, false],
  )

  // Selecting another cell switches the single expansion without stacking.
  let currentButtons = findAllElements(tree, element => element.type === 'button')
  currentButtons[1]!.props.onClick()
  tree = render()
  currentButtons = findAllElements(tree, element => element.type === 'button')
  assert.deepEqual(currentButtons.map(button => button.props['aria-expanded']), [false, true, false, false])
  expansion = byClass(tree, 'dsh-ai-usage-summaryExpansion')[0]
  assert.ok(expansion)
  assert.deepEqual(
    byClass(expansion, 'dsh-ai-usage-expansionItem').map(item => collectText(item)),
    ['Input$0.50', 'Output$0.25', 'Cache read$0.30', 'Cache write$0.20'],
  )
  assert.equal(byClass(expansion, 'dsh-ai-usage-expansionItem')[0]!.props.children[0].props.title, 'Estimated cost (USD) · Input')

  currentButtons[3]!.props.onClick()
  tree = render()
  expansion = byClass(tree, 'dsh-ai-usage-summaryExpansion')[0]
  assert.ok(expansion)
  assert.deepEqual(
    byClass(expansion, 'dsh-ai-usage-expansionItem').map(item => collectText(item)),
    ['Hit2,000', 'Miss1,250', 'Total input3,250'],
  )
  const cacheTitles = byClass(expansion, 'dsh-ai-usage-expansionItem').map(item => (
    String(item.props.children[0]!.props.title)
  ))
  assert.deepEqual(cacheTitles, [
    'Cache hit tokens (cache read)',
    'Cache miss tokens (input + cache write)',
    'Total input tokens (input + cache read + cache write)',
  ])

  findAllElements(tree, element => element.type === 'button')[2]!.props.onClick()
  tree = render()
  expansion = byClass(tree, 'dsh-ai-usage-summaryExpansion')[0]
  assert.ok(expansion)
  assert.deepEqual(
    byClass(expansion, 'dsh-ai-usage-expansionRow').map(row => collectText(row)),
    ['openai9', 'anthropic3'],
  )
})

test('summary cost cell preserves coverage hints and old-Host cost fallback by model', () => {
  const partial = setupSummary({ costCoverage: 'partial' })
  let tree = partial.render()
  let costCell = findAllElements(tree, element => element.type === 'button')[1]!
  assert.equal(collectText(costCell), 'Cost$1.25Known prices only')
  assert.match(String(costCell.props['aria-label']), /Known prices only/)
  costCell.props.onClick()
  tree = partial.render()
  assert.match(collectText(byClass(tree, 'dsh-ai-usage-summaryExpansion')[0]), /Input\$0\.50/)

  const none = setupSummary({
    costCoverage: 'none',
    summary: summaryData({ costUsd: 0, costParts: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }),
  })
  tree = none.render()
  costCell = findAllElements(tree, element => element.type === 'button')[1]!
  assert.equal(collectText(costCell), 'Cost—No pricing available')
  costCell.props.onClick()
  tree = none.render()
  let expansion = byClass(tree, 'dsh-ai-usage-summaryExpansion')[0]!
  assert.equal(collectText(expansion), 'No pricing available')
  assert.equal(byClass(expansion, 'dsh-ai-usage-expansionGrid').length, 0)

  const free = setupSummary({
    summary: summaryData({ costUsd: 0, costParts: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }),
  })
  tree = free.render()
  costCell = findAllElements(tree, element => element.type === 'button')[1]!
  assert.equal(collectText(costCell), 'Cost$0.00')
  costCell.props.onClick()
  tree = free.render()
  expansion = byClass(tree, 'dsh-ai-usage-summaryExpansion')[0]!
  assert.deepEqual(
    byClass(expansion, 'dsh-ai-usage-expansionItem').map(item => collectText(item)),
    ['Input$0.00', 'Output$0.00', 'Cache read$0.00', 'Cache write$0.00'],
  )

  const legacySummary = summaryData()
  delete (legacySummary as { costParts?: unknown }).costParts
  const legacy = setupSummary({
    summary: legacySummary,
    costCoverage: 'partial',
    breakdown: [...breakdownData(), breakdownRow('local', 'mystery', 1, 0, 'unmatched')],
  })
  tree = legacy.render()
  costCell = findAllElements(tree, element => element.type === 'button')[1]!
  costCell.props.onClick()
  tree = legacy.render()
  expansion = byClass(tree, 'dsh-ai-usage-summaryExpansion')[0]!
  assert.equal(byClass(expansion, 'dsh-ai-usage-expansionGrid').length, 0)
  const fallbackText = collectText(expansion)
  assert.match(fallbackText, /openai · gpt-4o\$0\.80/)
  assert.match(fallbackText, /anthropic · claude-3\$0\.45/)
  assert.match(fallbackText, /local · mystery—/)
  assert.doesNotMatch(fallbackText, /Input|Output|Cache read|Cache write/)

  const empty = setupSummary({ breakdown: [], summary: summaryData({ requests: 0, totalTokens: 0 }) })
  tree = empty.render()
  findAllElements(tree, element => element.type === 'button')[2]!.props.onClick()
  tree = empty.render()
  expansion = byClass(tree, 'dsh-ai-usage-summaryExpansion')[0]!
  assert.equal(collectText(expansion), 'No requests')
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

  // Two rapid taps still issue a single pricing request; the button disables itself.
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
  // Pricing success triggers the query refresh; its metadata stays out of visible header text.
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

  // The load-error retry reloads usage data and leaves the pricing error in place.
  findAllElements(loadAlert, element => element.type === 'button')[0]!.props.onClick()
  tree = page.render()
  assert.equal(page.calls.length, 4)
  assert.equal(page.calls[3]!.method, 'usage.query')
  tree = page.render()
  alerts = findAllElements(tree, element => element.props.role === 'alert')
  assert.equal(alerts.length, 1)
  assert.match(collectText(alerts[0]!), /Could not refresh the pricing catalog\./)

  // The pricing-error retry only refreshes pricing, not the usage query.
  findAllElements(alerts[0]!, element => element.type === 'button')[0]!.props.onClick()
  assert.equal(page.calls.length, 5)
  assert.equal(page.calls[4]!.method, 'pricing.refresh')
  assert.deepEqual(page.calls[4]!.payload, { force: true })
  tree = page.render()
  assert.equal(findAllElements(tree, element => element.props.role === 'alert').length, 0)
  page.hooks.dispose()
})

test('obsolete pricing details styles are removed and compact summary button styles remain', () => {
  for (const obsolete of [
    'dsh-ai-usage-pricingDetails',
    'dsh-ai-usage-pricingSummary',
    'dsh-ai-usage-pricingPanel',
    'dsh-ai-usage-detailsSummary',
    'dsh-ai-usage-statDetails',
    'dsh-ai-usage-statMeta',
    'dsh-ai-usage-split',
  ]) {
    assert.equal(USAGE_PAGE_CSS.includes(obsolete), false, obsolete)
  }
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-stat:focus-visible/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-stat\.dsh-ai-usage-statActive/)
  assert.match(USAGE_PAGE_CSS, /grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-summaryExpansion\s*\{[^}]*grid-column:\s*1 \/ -1/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-body\s*\{[^}]*container-type:\s*inline-size/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-statValue\s*\{[^}]*white-space:\s*nowrap/)
  assert.doesNotMatch(USAGE_PAGE_CSS, /\.dsh-ai-usage-statValue\s*\{[^}]*overflow-wrap:\s*anywhere/)
  const containerStart = USAGE_PAGE_CSS.indexOf('@container (max-width: 480px)')
  assert.ok(containerStart >= 0)
  const narrowContainer = USAGE_PAGE_CSS.slice(containerStart)
  assert.match(narrowContainer, /\.dsh-ai-usage-summary\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/)
  assert.match(narrowContainer, /\.dsh-ai-usage-stat \+ \.dsh-ai-usage-stat\s*\{[^}]*border-left:\s*0;/)
  assert.match(narrowContainer, /\.dsh-ai-usage-stat:nth-child\(even\)\s*\{[^}]*border-left:\s*0\.5px solid/)
  assert.match(narrowContainer, /\.dsh-ai-usage-stat:nth-child\(n \+ 3\)\s*\{[^}]*border-top:\s*0\.5px solid/)
})
