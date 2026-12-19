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
  'summary.details': 'Details',
  'summary.cacheDetail': '{read} read / {prompt} prompt',
  'summary.cost': 'Estimated cost (USD)',
  'summary.requestsHint': 'Billed requests and attempts',
  'summary.knownOnly': 'Known prices only',
  'summary.costUnknown': 'No pricing available',
  'summary.pricingUpdated': 'Pricing updated {time}',
  'summary.pricingModels': 'Models: {count}',
  'summary.pricingNotFetched': 'Pricing catalog not loaded',
  'action.updatePricing': 'Update pricing',
  'action.refreshPricing': 'Refresh pricing',
  'action.refreshData': 'Refresh data',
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

function summary() {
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
  }
}

test('SummaryCards is a compact four-column strip with token details moved behind Details', () => {
  const hooks = createHooks()
  const load = createLoader(hooks.react, createJsxRuntime())
  const { SummaryCards } = load(path.join(projectRoot, 'src/client/components/SummaryCards.tsx')).exports as {
    SummaryCards: (props: unknown) => unknown
  }

  const tree = SummaryCards({ summary: summary(), costCoverage: 'full', t })
  const stats = byClass(tree, 'dsh-ai-usage-stat')
  assert.equal(stats.length, 4)
  assert.deepEqual(
    stats.map(stat => collectText(byClass(stat, 'dsh-ai-usage-statLabel')[0])),
    ['summary.totalTokens', 'Estimated cost (USD)', 'summary.requests', 'summary.cacheHitRate'],
  )
  assert.ok(stats.map(stat => collectText(stat)).some(text => text.includes('3,750')))
  assert.ok(stats.map(stat => collectText(stat)).some(text => text.includes('$1.25')))
  assert.ok(stats.map(stat => collectText(stat)).some(text => text.includes('12')))
  assert.ok(stats.map(stat => collectText(stat)).some(text => text.includes('61.5%')))

  const allText = collectText(tree)
  assert.doesNotMatch(allText, /Billed requests and attempts/)
  assert.doesNotMatch(allText, /Pricing updated/)
  assert.equal(byClass(tree, 'dsh-ai-usage-card').length, 0)

  const details = findAllElements(tree, element => element.type === 'details')
  assert.equal(details.length, 1)
  const detailsText = collectText(details[0])
  assert.match(detailsText, /Details/)
  assert.match(detailsText, /summary\.input/)
  assert.match(detailsText, /summary\.output/)
  assert.match(detailsText, /summary\.cacheRead/)
  assert.match(detailsText, /summary\.cacheWrite/)
  assert.match(detailsText, /2,000 read \/ 3,250 prompt/)

  const partial = SummaryCards({ summary: summary(), costCoverage: 'partial', t })
  assert.match(collectText(byClass(partial, 'dsh-ai-usage-stat')[1]), /Known prices only/)

  const unknown = SummaryCards({ summary: { ...summary(), costUsd: 0 }, costCoverage: 'none', t })
  const unknownCost = collectText(byClass(unknown, 'dsh-ai-usage-stat')[1])
  assert.match(unknownCost, /—/)
  assert.match(unknownCost, /No pricing available/)
  assert.doesNotMatch(unknownCost, /\$0\.00/)

  const free = SummaryCards({ summary: { ...summary(), costUsd: 0 }, costCoverage: 'full', t })
  const freeCost = collectText(byClass(free, 'dsh-ai-usage-stat')[1])
  assert.match(freeCost, /\$0\.00/)
  assert.doesNotMatch(freeCost, /No pricing available|Known prices only/)
})

test('UsagePage header keeps only Refresh data plus a native pricing details disclosure, without subtitle', async () => {
  const calls: Array<{
    method: string
    payload: unknown
    resolve: (value: unknown) => void
    reject: (reason?: unknown) => void
  }> = []
  const connection = {
    rpc: {
      call: (_channel: string, method: string, payload: unknown) => new Promise<unknown>((resolve, reject) => {
        calls.push({ method, payload, resolve, reject })
      }),
    },
  }
  const result = (fetchedAt: number, modelCount: number) => ({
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
    }],
    filters: { providers: ['provider'], models: ['model'], modelsByProvider: { provider: ['model'] } },
    pricingMeta: { fetchedAt, modelCount },
  })

  const hooks = createHooks()
  const load = createLoader(hooks.react, createJsxRuntime())
  const { UsagePage } = load(path.join(projectRoot, 'src/client/components/UsagePage.tsx')).exports as {
    UsagePage: (props: unknown) => unknown
  }
  const props = { t, connection }
  const flush = async (): Promise<void> => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  }

  let tree = hooks.render(UsagePage, props)
  calls[0]!.resolve({ ok: true, value: result(Date.UTC(2025, 0, 1), 3) })
  await flush()
  tree = hooks.render(UsagePage, props)

  assert.equal(findElement(tree, 'FilterBar') !== undefined, true)
  assert.equal(byClass(tree, 'dsh-ai-usage-subtitle').length, 0)
  assert.doesNotMatch(collectText(tree), /page\.subtitle/)

  const header = findAllElements(tree, element => element.type === 'header')[0]
  assert.ok(header)
  const details = findAllElements(header, element => element.type === 'details')[0]
  assert.ok(details)
  const detailsSummary = findAllElements(details, element => element.type === 'summary')[0]
  assert.ok(detailsSummary)
  assert.equal(collectText(detailsSummary), 'Update pricing')
  const detailsText = collectText(details)
  assert.match(detailsText, /Pricing updated/)
  assert.match(detailsText, /Models: 3/)

  const headerButtons = findAllElements(header, element => element.type === 'button')
  assert.deepEqual(
    headerButtons.map(button => collectText(button)),
    ['Refresh pricing', 'Refresh data'],
  )

  const refreshPricingButton = headerButtons.find(button => collectText(button) === 'Refresh pricing')
  assert.ok(refreshPricingButton)
  refreshPricingButton.props.onClick()
  assert.equal(calls.length, 2)
  assert.equal(calls[1]!.method, 'pricing.refresh')
  assert.deepEqual(calls[1]!.payload, { force: true })

  calls[1]!.resolve({ ok: true, value: { ok: true, modelCount: 5, fetchedAt: Date.UTC(2025, 0, 2), fromCache: false } })
  await flush()
  tree = hooks.render(UsagePage, props)
  assert.equal(calls.length, 3)
  assert.equal(calls[2]!.method, 'usage.query')

  // The refreshed metadata is visible immediately, without waiting for the re-query.
  let detailsAfter = collectText(findAllElements(tree, element => element.type === 'details')[0])
  assert.match(detailsAfter, /Models: 5/)
  assert.match(detailsAfter, /Pricing updated/)
  assert.doesNotMatch(detailsAfter, /Models: 3/)

  // Opening the details manually, then failing the re-query, must close the
  // narrow-screen panel so the error banner and retry are visible.
  const openedDetails = findAllElements(tree, element => element.type === 'details')[0]
  assert.ok(openedDetails)
  openedDetails.props.onToggle({ currentTarget: { open: true } })
  tree = hooks.render(UsagePage, props)
  assert.equal(findAllElements(tree, element => element.type === 'details')[0]!.props.open, true)

  // A failed re-query keeps the refreshed metadata rather than reverting to the old snapshot.
  calls[2]!.reject(new Error('requery failed'))
  await flush()
  tree = hooks.render(UsagePage, props)
  assert.equal(findAllElements(tree, element => element.type === 'details')[0]!.props.open, false)
  detailsAfter = collectText(findAllElements(tree, element => element.type === 'details')[0])
  assert.match(detailsAfter, /Models: 5/)
  assert.doesNotMatch(detailsAfter, /Models: 3/)
  assert.match(collectText(tree), /page\.loadError/)

  const refreshDataButton = findAllElements(tree, element => element.type === 'button')
    .find(button => collectText(button) === 'Refresh data')
  assert.ok(refreshDataButton)
  refreshDataButton.props.onClick()
  tree = hooks.render(UsagePage, props)
  assert.equal(calls.length, 4)
  assert.equal(calls[3]!.method, 'usage.query')
  calls[3]!.resolve({ ok: true, value: result(Date.UTC(2025, 0, 3), 6) })
  await flush()
  tree = hooks.render(UsagePage, props)
  assert.match(collectText(findAllElements(tree, element => element.type === 'details')[0]), /Models: 6/)
  hooks.dispose()
})

test('pricing refresh metadata survives invalid custom dates without issuing a query', async () => {
  const calls: Array<{
    method: string
    payload: unknown
    resolve: (value: unknown) => void
    reject: (reason?: unknown) => void
  }> = []
  const connection = {
    rpc: {
      call: (_channel: string, method: string, payload: unknown) => new Promise<unknown>((resolve, reject) => {
        calls.push({ method, payload, resolve, reject })
      }),
    },
  }
  const result = (fetchedAt: number, modelCount: number) => ({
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
    }],
    filters: { providers: ['provider'], models: ['model'], modelsByProvider: { provider: ['model'] } },
    pricingMeta: { fetchedAt, modelCount },
  })

  const hooks = createHooks()
  const load = createLoader(hooks.react, createJsxRuntime())
  const { UsagePage } = load(path.join(projectRoot, 'src/client/components/UsagePage.tsx')).exports as {
    UsagePage: (props: unknown) => unknown
  }
  const props = { t, connection }
  const flush = async (): Promise<void> => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  }

  let tree = hooks.render(UsagePage, props)
  calls[0]!.resolve({ ok: true, value: result(Date.UTC(2025, 0, 1), 3) })
  await flush()
  tree = hooks.render(UsagePage, props)

  const filterBar = findElement(tree, 'FilterBar')
  assert.ok(filterBar)
  filterBar.props.onChange({ ...filterBar.props.value, range: 'custom', startDate: '', endDate: filterBar.props.value.endDate })
  tree = hooks.render(UsagePage, props)
  // Invalid custom dates issue no query; the controlled filter keeps the invalid values.
  assert.equal(calls.length, 1)
  const invalidBar = findElement(tree, 'FilterBar')
  assert.ok(invalidBar)
  assert.equal(invalidBar.props.value.range, 'custom')
  assert.equal(invalidBar.props.value.startDate, '')

  const refreshPricingButton = findAllElements(tree, element => element.type === 'button')
    .find(button => collectText(button) === 'Refresh pricing')
  assert.ok(refreshPricingButton)
  refreshPricingButton.props.onClick()
  assert.equal(calls.length, 2)
  assert.equal(calls[1]!.method, 'pricing.refresh')
  calls[1]!.resolve({ ok: true, value: { ok: true, modelCount: 5, fetchedAt: Date.UTC(2025, 0, 2), fromCache: false } })
  await flush()
  tree = hooks.render(UsagePage, props)
  // No usage.query is issued while dates are invalid, yet refreshed metadata is shown.
  assert.equal(calls.length, 2)
  const detailsText = collectText(findAllElements(tree, element => element.type === 'details')[0])
  assert.match(detailsText, /Models: 5/)
  assert.doesNotMatch(detailsText, /Models: 3/)
  hooks.dispose()
})

test('narrow pricing details panel spans the full header row instead of overflowing', () => {
  const mediaIndex = USAGE_PAGE_CSS.indexOf('@media (max-width: 767px)')
  const containerIndex = USAGE_PAGE_CSS.indexOf('@container (max-width: 480px)')
  assert.ok(mediaIndex >= 0)
  assert.ok(containerIndex > mediaIndex)
  const narrowMedia = USAGE_PAGE_CSS.slice(mediaIndex, containerIndex)
  assert.match(narrowMedia, /\.dsh-ai-usage-actions\s*\{\s*width:\s*100%;/)
  assert.match(narrowMedia, /\.dsh-ai-usage-pricingDetails\s*\{\s*position:\s*static;/)
  assert.match(narrowMedia, /\.dsh-ai-usage-pricingPanel\s*\{[^}]*left:\s*0;[^}]*right:\s*0;/)
  const narrowContainer = USAGE_PAGE_CSS.slice(containerIndex)
  assert.match(narrowContainer, /\.dsh-ai-usage-pricingDetails\s*\{\s*position:\s*static;/)
  assert.match(narrowContainer, /\.dsh-ai-usage-pricingPanel\s*\{[^}]*min-width:\s*0;/)
})

test('pricing details closes on refresh failure so the error banner and retry stay visible', async () => {
  const calls: Array<{
    method: string
    payload: unknown
    resolve: (value: unknown) => void
    reject: (reason?: unknown) => void
  }> = []
  const connection = {
    rpc: {
      call: (_channel: string, method: string, payload: unknown) => new Promise<unknown>((resolve, reject) => {
        calls.push({ method, payload, resolve, reject })
      }),
    },
  }
  const result = {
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
    }],
    filters: { providers: ['provider'], models: ['model'], modelsByProvider: { provider: ['model'] } },
    pricingMeta: { fetchedAt: Date.UTC(2025, 0, 1), modelCount: 3 },
  }

  const hooks = createHooks()
  const load = createLoader(hooks.react, createJsxRuntime())
  const { UsagePage } = load(path.join(projectRoot, 'src/client/components/UsagePage.tsx')).exports as {
    UsagePage: (props: unknown) => unknown
  }
  const props = { t, connection }
  const flush = async (): Promise<void> => {
    for (let index = 0; index < 6; index += 1) await Promise.resolve()
  }

  let tree = hooks.render(UsagePage, props)
  calls[0]!.resolve({ ok: true, value: result })
  await flush()
  tree = hooks.render(UsagePage, props)

  let details = findAllElements(tree, element => element.type === 'details')[0]
  assert.ok(details)
  assert.equal(details.props.open, false)
  details.props.onToggle({ currentTarget: { open: true } })
  tree = hooks.render(UsagePage, props)
  details = findAllElements(tree, element => element.type === 'details')[0]
  assert.ok(details)
  assert.equal(details.props.open, true)

  const pricingButton = findAllElements(details, element => element.type === 'button')[0]
  assert.ok(pricingButton)
  assert.equal(collectText(pricingButton), 'Refresh pricing')
  pricingButton.props.onClick()
  assert.equal(calls.length, 2)
  assert.equal(calls[1]!.method, 'pricing.refresh')
  calls[1]!.resolve({ ok: true, value: { ok: false, modelCount: 3, fetchedAt: 0, fromCache: true } })
  await flush()
  tree = hooks.render(UsagePage, props)

  details = findAllElements(tree, element => element.type === 'details')[0]
  assert.ok(details)
  assert.equal(details.props.open, false)
  const alert = findAllElements(tree, element => element.props.role === 'alert')[0]
  assert.ok(alert)
  assert.match(collectText(alert), /page\.pricingError/)
  assert.match(collectText(alert), /action\.retry/)
  hooks.dispose()
})
