import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { listPricing } from '../src/client/rpc.ts'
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
  'page.loading': 'Loading usage data…',
  'action.refresh': 'Refresh',
  'action.refreshing': 'Refreshing…',
  'action.refreshed': 'Refreshed',
  'action.retry': 'Retry',
  'summary.pricingUpdated': 'Synced: {time}',
  'summary.pricingNotFetched': 'Pricing catalog not loaded',
  'summary.pricingModels': 'Models: {count}',
  'pricing.title': 'Pricing catalog',
  'pricing.model': 'Model',
  'pricing.input': 'Input',
  'pricing.output': 'Output',
  'pricing.cacheRead': 'Cache Read',
  'pricing.cacheWrite': 'Cache Write',
  'pricing.filterPlaceholder': 'Search model or provider…',
  'pricing.clearFilter': 'Clear search',
  'pricing.empty': 'No prices for models used so far.',
  'pricing.noMatch': 'No models or providers match this search.',
  'pricing.loading': 'Loading pricing catalog…',
}

function t(key: string, params: Record<string, unknown> = {}): string {
  const template = MESSAGES[key] ?? key
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (
    name in params ? String(params[name]) : match
  ))
}

interface RpcCall {
  method: string
  payload: unknown
  resolve: (value: unknown) => void
  reject: (reason?: unknown) => void
}

function result(overrides: Record<string, unknown> = {}) {
  return {
    updatedAt: 1_700_000_000_000,
    total: 10_300,
    matched: 2,
    items: [
      {
        provider: 'openai',
        model: 'gpt-4o',
        input: 2.5,
        output: 10,
        cacheRead: 1.25,
        cacheWrite: null,
      },
      {
        provider: 'deepseek',
        model: 'deepseek-chat',
        input: 0,
        output: 0.15,
        cacheRead: null,
        cacheWrite: 0,
      },
    ],
    ...overrides,
  }
}

function setupCard(initialRefreshTick = 0) {
  const calls: RpcCall[] = []
  const connection = {
    rpc: {
      call: (_channel: string, method: string, payload: unknown) =>
        new Promise<unknown>((resolve, reject) => {
          calls.push({ method, payload, resolve, reject })
        }),
    },
  }
  const hooks = createHooks()
  const load = createLoader(hooks.react, createJsxRuntime())
  const exports = load(
    path.join(projectRoot, 'src/client/components/PricingCatalogCard.tsx'),
  ).exports as {
    PricingCatalogCard: (props: unknown) => unknown
    PRICING_CATALOG_DEBOUNCE_MS: number
    PRICING_CATALOG_LIMIT: number
    formatCatalogPrice: (value: number | null) => string
  }
  const props = {
    t,
    connection,
    refreshTick: initialRefreshTick,
  }
  const flush = async (count = 5): Promise<void> => {
    for (let index = 0; index < count; index += 1) await Promise.resolve()
  }
  return {
    calls,
    hooks,
    props,
    flush,
    ...exports,
    render: (nextProps: unknown = props) => hooks.render(exports.PricingCatalogCard, nextProps),
  }
}

function byClass(node: unknown, className: string): JsxElement[] {
  return findAllElements(node, (element) => {
    const value = element.props.className
    return typeof value === 'string' && value.split(/\s+/).includes(className)
  })
}

function bodyRows(tree: unknown): JsxElement[] {
  return findAllElements(tree, element => element.type === 'tr').slice(1)
}

function cellTexts(row: JsxElement): string[] {
  return findAllElements(row, element => element.type === 'td').map(cell => collectText(cell))
}

function searchInput(tree: unknown): JsxElement {
  return byClass(tree, 'dsh-ai-usage-tableSearchInput')[0]!
}

const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms))

test('renders the pricing catalog table with model/provider rows, price columns, and a bare footer search', async () => {
  const card = setupCard()
  let tree = card.render()
  assert.equal(card.calls.length, 1)
  assert.equal(card.calls[0]!.method, 'pricing.list')
  assert.deepEqual(card.calls[0]!.payload, { query: '', limit: 100 })

  card.calls[0]!.resolve({ ok: true, value: result() })
  await card.flush()
  tree = card.render()

  const section = byClass(tree, 'dsh-ai-usage-tablePanel')[0]
  assert.ok(section)
  assert.ok(byClass(section!, 'dsh-ai-usage-panel').length === 1)
  assert.ok(byClass(section!, 'dsh-ai-usage-pricingPanel').length === 1)
  const headers = findAllElements(tree, element => element.type === 'th').map(header => collectText(header))
  assert.deepEqual(headers, [
    'Model (models.dev)',
    'Input',
    'Output',
    'Cache Read',
    'Cache Write',
  ])
  const sourceLink = findAllElements(tree, element => element.type === 'a')[0]!
  assert.ok(sourceLink, 'the model header carries the models.dev source link')
  assert.equal(sourceLink.props.href, 'https://models.dev')
  assert.equal(sourceLink.props.target, '_blank')
  assert.equal(sourceLink.props.rel, 'noopener noreferrer')
  assert.equal(collectText(sourceLink), '(models.dev)')
  assert.equal(byClass(sourceLink, 'dsh-ai-usage-pricingSourceLink').length, 1)
  const sourceIcon = byClass(sourceLink, 'dsh-ai-usage-pricingSourceIcon')[0]
  assert.ok(sourceIcon, 'the models.dev link carries an external-link arrow icon')
  assert.equal(sourceIcon!.type, 'svg')
  assert.equal(sourceIcon!.props.width, '11')
  assert.equal(sourceIcon!.props.height, '11')
  assert.equal(sourceIcon!.props['aria-hidden'], 'true')
  assert.deepEqual(byClass(tree, 'dsh-ai-usage-modelName').map(node => collectText(node)), [
    'gpt-4o',
    'deepseek-chat',
  ])
  assert.deepEqual(byClass(tree, 'dsh-ai-usage-modelProvider').map(node => collectText(node)), [
    'openai',
    'deepseek',
  ])
  assert.equal(byClass(tree, 'dsh-ai-usage-tableSearchCount').length, 0)
  const footerSearch = byClass(tree, 'dsh-ai-usage-tableSearch')[0]!
  assert.equal(findAllElements(footerSearch, element => element.type === 'span').length, 1)
  const rows = bodyRows(tree)
  assert.equal(rows.length, 2)
  assert.deepEqual(cellTexts(rows[0]!), ['gpt-4oopenai', '$2.5/M', '$10/M', '$1.25/M', '—'])
  assert.deepEqual(cellTexts(rows[1]!), ['deepseek-chatdeepseek', '$0/M', '$0.15/M', '—', '$0/M'])
  assert.equal(searchInput(tree).props.placeholder, 'Search model or provider…')
  card.hooks.dispose()
})

test('price headers share the dashed sortable hint and click-cycle their sort order', async () => {
  const card = setupCard()
  let tree = card.render()
  card.calls[0]!.resolve({ ok: true, value: result() })
  await card.flush()
  tree = card.render()

  let headers = findAllElements(tree, element => element.type === 'th')
  assert.equal(headers.length, 5)
  assert.equal(byClass(headers[0]!, 'dsh-ai-usage-sortButton').length, 0,
    'the model header stays a static label')
  for (const header of headers.slice(1)) {
    assert.equal(byClass(header, 'dsh-ai-usage-sortButton').length, 1)
    assert.equal(byClass(header, 'dsh-ai-usage-sortLabel').length, 1,
      'price headers use the same dashed-underline label as the breakdown table')
  }
  assert.equal(headers[1]!.props['aria-sort'], 'none')
  assert.equal(collectText(headers[1]!), 'Input')

  const modelNames = (current: unknown): string[] => (
    byClass(current, 'dsh-ai-usage-modelName').map(node => collectText(node))
  )
  assert.deepEqual(modelNames(tree), ['gpt-4o', 'deepseek-chat'])

  let inputButton = byClass(headers[1]!, 'dsh-ai-usage-sortButton')[0]!
  inputButton.props.onClick({ stopPropagation: () => {} })
  tree = card.render()
  headers = findAllElements(tree, element => element.type === 'th')
  assert.equal(headers[1]!.props['aria-sort'], 'descending')
  assert.equal(collectText(headers[1]!), 'Input↓')
  assert.equal(byClass(headers[1]!, 'dsh-ai-usage-sortIndicator').length, 1)
  assert.deepEqual(modelNames(tree), ['gpt-4o', 'deepseek-chat'])

  inputButton = byClass(headers[1]!, 'dsh-ai-usage-sortButton')[0]!
  inputButton.props.onClick({ stopPropagation: () => {} })
  tree = card.render()
  headers = findAllElements(tree, element => element.type === 'th')
  assert.equal(headers[1]!.props['aria-sort'], 'ascending')
  assert.equal(collectText(headers[1]!), 'Input↑')
  assert.deepEqual(modelNames(tree), ['deepseek-chat', 'gpt-4o'])

  inputButton = byClass(headers[1]!, 'dsh-ai-usage-sortButton')[0]!
  inputButton.props.onClick({ stopPropagation: () => {} })
  tree = card.render()
  headers = findAllElements(tree, element => element.type === 'th')
  assert.equal(headers[1]!.props['aria-sort'], 'none')
  assert.equal(collectText(headers[1]!), 'Input')
  assert.deepEqual(modelNames(tree), ['gpt-4o', 'deepseek-chat'])
  card.hooks.dispose()
})

test('pricing source link and sortable header hint styles stay theme-scoped', () => {
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-pricingSourceLink\s*\{[^}]*text-decoration:\s*underline/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-pricingSourceLink\s*\{[^}]*text-decoration-style:\s*dashed/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-pricingSourceLink\s*\{[^}]*cursor:\s*pointer/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-pricingSourceLink:hover\s*\{[^}]*color:\s*var\(--dsw-alias-label-primary\)/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-pricingSourceLink:hover\s*\{[^}]*text-decoration-style:\s*solid/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-pricingSourceIcon\s*\{[^}]*width:\s*11px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-pricingSourceIcon\s*\{[^}]*height:\s*11px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-sortLabel\s*\{[^}]*border-bottom:\s*1px dashed color-mix\(in srgb,\s*var\(--dsw-text-muted,\s*var\(--dsw-alias-label-tertiary\)\) 42%,\s*transparent\)/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-sortLabel\s*\{[^}]*padding-bottom:\s*1px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-sortButton:hover \.dsh-ai-usage-sortLabel[^{]*\{[^}]*color:\s*var\(--dsw-text,\s*var\(--dsw-alias-label-primary\)\)/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-sortButton:hover \.dsh-ai-usage-sortLabel[^{]*\{[^}]*border-bottom-style:\s*solid/)
})

test('formats explicit zero prices differently from missing quotes', () => {
  const card = setupCard()
  assert.equal(card.formatCatalogPrice(3), '$3/M')
  assert.equal(card.formatCatalogPrice(0.15), '$0.15/M')
  assert.equal(card.formatCatalogPrice(0), '$0/M')
  assert.equal(card.formatCatalogPrice(null), '—')
  assert.equal(card.formatCatalogPrice(Number.NaN), '—')
})

test('debounces keyword searches and queries with the trimmed keyword', async () => {
  const card = setupCard()
  let tree = card.render()
  card.calls[0]!.resolve({ ok: true, value: result() })
  await card.flush()
  tree = card.render()

  searchInput(tree).props.onChange({ target: { value: 'g' } })
  tree = card.render()
  await sleep(100)
  searchInput(tree).props.onChange({ target: { value: '  gpt ' } })
  tree = card.render()
  await sleep(120)
  assert.equal(card.calls.length, 1, 'no request while the keyword is still changing')
  await sleep(120)
  tree = card.render()
  assert.equal(card.calls.length, 2)
  assert.equal(card.calls[1]!.method, 'pricing.list')
  assert.deepEqual(card.calls[1]!.payload, { query: 'gpt', limit: 100 })
  tree = card.render()
  assert.equal(byClass(tree, 'dsh-ai-usage-refreshing').length, 1,
    'searching keeps the current list on screen in a light loading state')
  assert.equal(byClass(tree, 'dsh-ai-usage-tablePanel')[0]!.props['aria-busy'], true)
  assert.deepEqual(
    byClass(tree, 'dsh-ai-usage-modelName').map(node => collectText(node)),
    ['gpt-4o', 'deepseek-chat'],
  )

  card.calls[1]!.resolve({
    ok: true,
    value: result({ matched: 0, items: [] }),
  })
  await card.flush()
  tree = card.render()
  assert.equal(collectText(byClass(tree, 'dsh-ai-usage-empty')[0]!), 'No models or providers match this search.')
  const clear = byClass(tree, 'dsh-ai-usage-tableSearchClear')[0]
  assert.ok(clear, 'a non-empty query shows the clear button')
  clear!.props.onClick()
  tree = card.render()
  assert.equal(searchInput(tree).props.value, '')
  await sleep(card.PRICING_CATALOG_DEBOUNCE_MS + 60)
  tree = card.render()
  assert.equal(card.calls.length, 3)
  assert.deepEqual(card.calls[2]!.payload, { query: '', limit: 100 })
  card.hooks.dispose()
})

test('shows an empty state for an unsupported old Host and degrades listPricing without throwing', async () => {
  const rpcContext = {
    connection: {
      rpc: {
        call: async () => ({
          ok: false as const,
          error: { code: 'ai-usage/unknown-method', message: 'Unknown AI usage method: pricing.list' },
        }),
      },
    },
  }
  assert.deepEqual(await listPricing(rpcContext, { query: '', limit: 100 }), {
    updatedAt: null,
    total: 0,
    matched: 0,
    items: [],
  })
  const thrownContext = {
    connection: {
      rpc: {
        call: async () => { throw new Error('network down') },
      },
    },
  }
  assert.deepEqual(await listPricing(thrownContext), {
    updatedAt: null,
    total: 0,
    matched: 0,
    items: [],
  })

  const card = setupCard()
  let tree = card.render()
  card.calls[0]!.resolve({
    ok: false,
    error: { code: 'ai-usage/unknown-method', message: 'Unknown AI usage method: pricing.list' },
  })
  await card.flush()
  tree = card.render()
  assert.equal(findAllElements(tree, element => element.type === 'table').length, 0)
  assert.equal(collectText(byClass(tree, 'dsh-ai-usage-empty')[0]!), 'No prices for models used so far.')
  assert.equal(byClass(tree, 'dsh-ai-usage-tableSearchCount').length, 0)
  assert.equal(searchInput(tree).props.value, '')
  card.hooks.dispose()
})

test('reloads the catalog when refreshTick changes and after the page refresh button completes', async () => {
  const card = setupCard()
  let tree = card.render()
  card.calls[0]!.resolve({ ok: true, value: result() })
  await card.flush()
  tree = card.render()
  assert.equal(card.calls.length, 1)

  tree = card.render({ ...card.props, refreshTick: 1 })
  assert.equal(card.calls.length, 2)
  assert.equal(card.calls[1]!.method, 'pricing.list')
  assert.deepEqual(card.calls[1]!.payload, { query: '', limit: 100 })
  tree = card.render({ ...card.props, refreshTick: 1 })
  assert.equal(byClass(tree, 'dsh-ai-usage-refreshing').length, 1,
    'reloading keeps the current catalog rows visible while dimmed')
  assert.deepEqual(byClass(tree, 'dsh-ai-usage-modelName').map(node => collectText(node)), [
    'gpt-4o',
    'deepseek-chat',
  ])
  card.calls[1]!.resolve({ ok: true, value: result({ total: 10_400 }) })
  await card.flush()
  tree = card.render({ ...card.props, refreshTick: 1 })
  assert.equal(byClass(tree, 'dsh-ai-usage-tableSearchCount').length, 0)
  assert.deepEqual(byClass(tree, 'dsh-ai-usage-modelName').map(node => collectText(node)), [
    'gpt-4o',
    'deepseek-chat',
  ])
  card.hooks.dispose()

  // Integration: the page's top Refresh button hands a new tick to the card.
  const calls: RpcCall[] = []
  const connection = {
    rpc: {
      call: (_channel: string, method: string, payload: unknown) =>
        new Promise<unknown>((resolve, reject) => {
          calls.push({ method, payload, resolve, reject })
        }),
    },
  }
  const hooks = createHooks()
  const load = createLoader(hooks.react, createJsxRuntime())
  const { UsagePage } = load(
    path.join(projectRoot, 'src/client/components/UsagePage.tsx'),
  ).exports as { UsagePage: (props: unknown) => unknown }
  const pageProps = { t, connection }
  const renderPage = () => hooks.render(UsagePage, pageProps)
  const flush = async (count = 5): Promise<void> => {
    for (let index = 0; index < count; index += 1) await Promise.resolve()
  }

  let pageTree = renderPage()
  assert.equal(calls[0]!.method, 'usage.query')
  calls[0]!.resolve({
    ok: true,
    value: {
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
      series: [],
      breakdown: [],
      filters: { providers: [], models: [], modelsByProvider: {} },
      pricingMeta: { fetchedAt: 1, modelCount: 1 },
    },
  })
  await flush()
  pageTree = renderPage()
  assert.equal(findElement(pageTree, 'PricingCatalogCard')?.props.refreshTick, 0)
  assert.equal(
    findAllElements(pageTree, element => element.props.style?.gridColumn !== undefined).length,
    0,
    'the pricing catalog card no longer spans the full grid width',
  )
  const refresh = findAllElements(pageTree, element => (
    element.type === 'button'
    && String(element.props.className).includes('dsh-ai-usage-refreshButton')
  ))[0]
  assert.ok(refresh)
  refresh!.props.onClick()
  await flush()
  const pricingRefresh = calls.find(call => call.method === 'pricing.refresh')
  assert.ok(pricingRefresh, 'the refresh button requests a catalog refresh')
  pricingRefresh!.resolve({
    ok: true,
    value: { ok: true, modelCount: 5, fetchedAt: 200, fromCache: false },
  })
  await flush(8)
  pageTree = renderPage()
  assert.equal(findElement(pageTree, 'PricingCatalogCard')?.props.refreshTick, 1)
  hooks.dispose()
})
