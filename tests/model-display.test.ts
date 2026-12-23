import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { modelDisplayName } from '../src/client/model-display.ts'
import {
  collectText,
  createHooks,
  createJsxRuntime,
  createLoader,
  findAllElements,
  type JsxElement,
} from './support/tsx-harness.ts'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))

const TABLE_MESSAGES: Record<string, string> = {
  'table.model': 'Model',
  'table.requests': 'Requests',
  'table.inputTokens': 'Input tokens',
  'table.outputTokens': 'Output tokens',
  'table.cacheReadTokens': 'Cache read tokens',
  'table.cacheTokens': 'Cache tokens (read / write)',
  'table.cacheHitRate': 'Cache hit rate',
  'table.cost': 'Cost',
  'table.total': 'Total',
  'table.empty': 'No usage matches the current filters.',
  'table.short.requests': 'Requests',
  'table.short.input': 'Input',
  'table.short.output': 'Output',
  'table.short.cache': 'Read / Write',
  'table.short.cacheRead': 'Cache read',
  'table.short.cacheRate': 'Cache rate',
  'table.short.cost': 'Cost',
  'table.short.total': 'Total',
  'table.unitPricingAria': 'Standard API price per 1M tokens: {prices}',
  'table.unitPricingLine': '{prices} /M',
  'table.statusValue.matched': 'Matched',
  'table.statusValue.reference': 'Reference price',
  'table.statusValue.free': 'Free',
  'table.statusValue.noPrice': 'No price',
  'table.statusValue.unmatched': 'Unmatched',
  'table.filterPlaceholder': 'Filter model or provider…',
  'table.clearFilter': 'Clear filter',
  'table.noMatch': 'No models or providers match this filter.',
  'table.groupByLabel': 'Group rows',
  'table.groupBy.none': 'Details (no grouping)',
  'table.groupBy.model': 'Group by model',
  'table.groupBy.provider': 'Group by provider',
  'table.group.providerHeader': 'Provider',
  'table.group.providerCount': '{count} providers',
  'table.group.modelCount': '{count} models',
  'table.group.providers': 'Providers: {list}',
  'table.group.models': 'Models: {list}',
}

const PRICING_MESSAGES: Record<string, string> = {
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

function translator(messages: Record<string, string>) {
  return (key: string, params: Record<string, unknown> = {}): string => {
    const template = messages[key] ?? key
    return template.replace(/\{(\w+)\}/g, (match, name: string) => (
      name in params ? String(params[name]) : match
    ))
  }
}

function byClass(node: unknown, className: string): JsxElement[] {
  return findAllElements(node, (element) => {
    const value = element.props.className
    return typeof value === 'string' && value.split(/\s+/).includes(className)
  })
}

function row(model: string, overrides: Record<string, unknown> = {}) {
  return {
    provider: 'openai',
    model,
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
    ...overrides,
  }
}

function setupTable(props: Record<string, unknown>) {
  const hooks = createHooks()
  const load = createLoader(hooks.react, createJsxRuntime())
  const { BreakdownTable } = load(path.join(projectRoot, 'src/client/components/BreakdownTable.tsx')).exports as {
    BreakdownTable: (props: unknown) => unknown
  }
  return {
    render: () => hooks.render(BreakdownTable, { t: translator(TABLE_MESSAGES), ...props }),
  }
}

test('modelDisplayName keeps only the segment after the last slash', () => {
  assert.equal(modelDisplayName('deepseek/deepseek-v4.1-flash-fast'), 'deepseek-v4.1-flash-fast')
  assert.equal(modelDisplayName('accounts/fireworks/models/deepseek-v4.1-flash'), 'deepseek-v4.1-flash')
  assert.equal(modelDisplayName('/leading/model'), 'model')
  assert.equal(modelDisplayName('gpt-4o'), 'gpt-4o')
  assert.equal(modelDisplayName(''), '')
  assert.equal(modelDisplayName('vendor/'), 'vendor/')
  assert.equal(modelDisplayName('  '), '  ')
})

test('breakdown details display the short model while search keeps the full raw id', () => {
  const table = setupTable({
    rows: [row('deepseek/deepseek-v4.1-flash-fast')],
  })
  let tree = table.render()
  const name = byClass(tree, 'dsh-ai-usage-modelName')[0]!
  assert.equal(collectText(name), 'deepseek-v4.1-flash-fast')
  assert.equal(name.props.title, 'deepseek/deepseek-v4.1-flash-fast')

  const search = byClass(tree, 'dsh-ai-usage-tableSearchInput')[0]!
  search.props.onChange({ target: { value: 'deepseek/deepseek' } })
  tree = table.render()
  assert.equal(byClass(tree, 'dsh-ai-usage-modelName').length, 1,
    'filtering matches the full raw model id, not only the display name')
  search.props.onChange({ target: { value: 'no-such-model' } })
  tree = table.render()
  assert.equal(byClass(tree, 'dsh-ai-usage-modelName').length, 0)
})

test('provider grouping shows a single model subtitle with the short name and full title', () => {
  const single = setupTable({
    groupBy: 'provider',
    rows: [row('vendor/model-x', { provider: 'openai' })],
  })
  let tree = single.render()
  assert.deepEqual(byClass(tree, 'dsh-ai-usage-modelName').map(node => collectText(node)), ['openai'])
  const subtitle = byClass(tree, 'dsh-ai-usage-modelProvider')[0]!
  assert.equal(collectText(subtitle), 'model-x')
  assert.equal(subtitle.props.title, 'vendor/model-x')

  const multiple = setupTable({
    groupBy: 'provider',
    rows: [
      row('vendor/model-x', { provider: 'openai' }),
      row('vendor/model-y', { provider: 'openai' }),
    ],
  })
  tree = multiple.render()
  const countSubtitle = byClass(tree, 'dsh-ai-usage-modelProvider')[0]!
  assert.equal(collectText(countSubtitle), '2 models')
  assert.equal(countSubtitle.props.title, undefined)
})

test('pricing catalog displays the short model and keeps the full id as its title', async () => {
  const calls: Array<{ method: string; payload: unknown; resolve: (value: unknown) => void }> = []
  const connection = {
    rpc: {
      call: (_channel: string, method: string, payload: unknown) =>
        new Promise<unknown>((resolve) => {
          calls.push({ method, payload, resolve })
        }),
    },
  }
  const hooks = createHooks()
  const load = createLoader(hooks.react, createJsxRuntime())
  const { PricingCatalogCard } = load(
    path.join(projectRoot, 'src/client/components/PricingCatalogCard.tsx'),
  ).exports as { PricingCatalogCard: (props: unknown) => unknown }
  const props = { t: translator(PRICING_MESSAGES), connection, refreshTick: 0 }
  let tree = hooks.render(PricingCatalogCard, props)
  calls[0]!.resolve({
    ok: true,
    value: {
      updatedAt: 1,
      total: 1,
      matched: 1,
      items: [{
        provider: 'deepseek',
        model: 'deepseek/deepseek-v4.1-flash-fast',
        input: 1,
        output: 2,
        cacheRead: null,
        cacheWrite: null,
      }],
    },
  })
  for (let index = 0; index < 5; index += 1) await Promise.resolve()
  tree = hooks.render(PricingCatalogCard, props)
  const name = byClass(tree, 'dsh-ai-usage-modelName')[0]!
  assert.equal(collectText(name), 'deepseek-v4.1-flash-fast')
  assert.equal(name.props.title, 'deepseek/deepseek-v4.1-flash-fast')
  // The search query sent to the Host keeps the full raw id.
  const search = byClass(tree, 'dsh-ai-usage-tableSearchInput')[0]!
  search.props.onChange({ target: { value: 'deepseek/deepseek' } })
  tree = hooks.render(PricingCatalogCard, props)
  await new Promise(resolve => setTimeout(resolve, 300))
  tree = hooks.render(PricingCatalogCard, props)
  assert.equal(calls[1]?.method, 'pricing.list')
  assert.deepEqual(calls[1]?.payload, { query: 'deepseek/deepseek', limit: 100 })
  hooks.dispose()
})
