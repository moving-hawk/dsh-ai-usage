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
  type JsxElement,
} from './support/tsx-harness.ts'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))

const MESSAGES: Record<string, string> = {
  'table.title': 'Breakdown',
  'table.rowCount': 'Rows: {count}',
  'table.model': 'Model',
  'table.requests': 'Requests',
  'table.inputTokens': 'Input tokens',
  'table.outputTokens': 'Output tokens',
  'table.cacheReadTokens': 'Cache read tokens',
  'table.cacheTokens': 'Cache tokens (read / write)',
  'table.cost': 'Cost',
  'table.empty': 'No usage matches the current filters.',
  'table.short.requests': 'Requests',
  'table.short.input': 'Input',
  'table.short.output': 'Output',
  'table.short.cache': 'Read / Write',
  'table.short.cacheRead': 'Cache read',
  'table.short.cost': 'Cost',
  'table.unitPricingAria': 'Standard API price per 1M tokens: {prices}',
  'table.statusValue.matched': 'Matched',
  'table.statusValue.reference': 'Reference price',
  'table.statusValue.free': 'Free',
  'table.statusValue.noPrice': 'No price',
  'table.statusValue.unmatched': 'Unmatched',
}

function t(key: string, params: Record<string, unknown> = {}): string {
  const template = MESSAGES[key] ?? key
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (
    name in params ? String(params[name]) : match
  ))
}

function row(overrides: Record<string, unknown>) {
  return {
    provider: 'openai',
    model: 'gpt-4o',
    inputTokens: 100,
    outputTokens: 50,
    cacheReadTokens: 200,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 1,
    totalTokens: 350,
    costUsd: 0.5,
    matchType: 'exact',
    pricingStatus: 'matched',
    isReferencePrice: false,
    ...overrides,
  }
}

function renderTable(rows: unknown[]) {
  const hooks = createHooks()
  const load = createLoader(hooks.react, createJsxRuntime())
  const { BreakdownTable } = load(path.join(projectRoot, 'src/client/components/BreakdownTable.tsx')).exports as {
    BreakdownTable: (props: unknown) => unknown
  }
  return hooks.render(BreakdownTable, { rows, t })
}

function byClass(node: unknown, className: string): JsxElement[] {
  return findAllElements(node, (element) => {
    const value = element.props.className
    return typeof value === 'string' && value.split(/\s+/).includes(className)
  })
}

test('breakdown headers slim to six columns, no native title, and Cache read only without cache writes', () => {
  const tree = renderTable([
    row({
      pricingStatus: 'matched',
      costUsd: 5,
      totalTokens: 350,
      unitPricing: { input: 2.5, output: 10, cacheRead: 0.25 },
    }),
  ])
  const headers = findAllElements(tree, element => element.type === 'th')
  assert.equal(headers.length, 6)
  assert.deepEqual(
    headers.map(header => collectText(header)),
    ['Model', 'Requests', 'Input', 'Output', 'Cache read', 'Cost'],
  )
  assert.deepEqual(
    headers.map(header => header.props['aria-label']),
    ['Model', 'Requests', 'Input tokens', 'Output tokens', 'Cache read tokens', 'Cost'],
  )
  assert.deepEqual(
    findAllElements(tree, element => element.props.title !== undefined),
    [],
    'no native title attributes are used in the table',
  )
  assert.equal(byClass(tree, 'dsh-ai-usage-badge').length, 0)
  const cells = findAllElements(tree, element => element.type === 'td')
  assert.equal(cells.length, 6)
  assert.equal(collectText(cells[1]!), '1')
  assert.equal(collectText(cells[2]!), '100')
  assert.equal(collectText(cells[3]!), '50')
  assert.equal(collectText(cells[4]!), '200')
})

test('merged model column shows model over muted provider and maps status dots to green/yellow/red', () => {
  const tree = renderTable([
    row({ provider: 'openai', model: 'gpt-4o', costUsd: 5, totalTokens: 500, pricingStatus: 'matched' }),
    row({ provider: 'anthropic', model: 'claude-3', costUsd: 4, totalTokens: 400, pricingStatus: 'reference' }),
    row({ provider: 'local', model: 'free-model', costUsd: 0, totalTokens: 300, pricingStatus: 'free' }),
    row({ provider: 'x', model: 'unknown', costUsd: 0, totalTokens: 200, pricingStatus: 'unmatched' }),
    row({ provider: 'y', model: 'no-price', costUsd: 0, totalTokens: 100, pricingStatus: 'no-price' }),
  ])
  const modelCells = byClass(tree, 'dsh-ai-usage-tdModel')
  assert.deepEqual(
    modelCells.map(cell => collectText(byClass(cell, 'dsh-ai-usage-modelName')[0]!)),
    ['gpt-4o', 'claude-3', 'free-model', 'unknown', 'no-price'],
  )
  assert.deepEqual(
    modelCells.map(cell => collectText(byClass(cell, 'dsh-ai-usage-modelProvider')[0]!)),
    ['openai', 'anthropic', 'local', 'x', 'y'],
  )
  const dots = byClass(tree, 'dsh-ai-usage-statusDot')
  assert.deepEqual(dots.map(dot => dot.props['data-tone']), ['success', 'warn', 'success', 'error', 'error'])
  assert.deepEqual(
    dots.map(dot => dot.props['aria-label']),
    ['Matched', 'Reference price', 'Free', 'Unmatched', 'No price'],
  )
  assert.deepEqual(
    dots.map(dot => dot.props.tabIndex),
    [0, 0, 0, 0, 0],
  )
  const bubbles = findAllElements(tree, element => element.props.role === 'tooltip')
  assert.equal(bubbles.length, 5)
  assert.deepEqual(
    bubbles.map(bubble => collectText(bubble)),
    ['Matched', 'Reference price', 'Free', 'Unmatched', 'No price'],
  )
  // Rows stay sorted by cost descending even though the Host supplied a different order.
  assert.deepEqual(
    findAllElements(tree, element => element.type === 'tr').slice(1)
      .map(tr => collectText(byClass(tr, 'dsh-ai-usage-modelName')[0]!)),
    ['gpt-4o', 'claude-3', 'free-model', 'unknown', 'no-price'],
  )
})

test('cost cell shows the total with standard API unit prices below; cache write price only when independent', () => {
  const tree = renderTable([
    row({
      provider: 'openai',
      model: 'gpt-4o',
      costUsd: 5,
      totalTokens: 500,
      unitPricing: { input: 2.5, output: 10, cacheRead: 0.25 },
    }),
    row({
      provider: 'anthropic',
      model: 'claude-3',
      costUsd: 4,
      totalTokens: 400,
      pricingStatus: 'reference',
      unitPricing: { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75 },
    }),
    row({
      provider: 'zhipu',
      model: 'glm-4',
      costUsd: 3,
      totalTokens: 300,
      pricingStatus: 'free',
      unitPricing: { input: 1.5, output: 6 },
    }),
    row({
      provider: 'deepseek',
      model: 'deepseek-chat',
      costUsd: 2,
      totalTokens: 200,
      unitPricing: { input: 2, output: 8, cacheRead: 0.2, cacheWrite: 2 },
    }),
    row({
      provider: 'unknown',
      model: 'unpriced',
      costUsd: 0,
      totalTokens: 100,
      pricingStatus: 'unmatched',
    }),
  ])
  const costCells = byClass(tree, 'dsh-ai-usage-tdCost')
  assert.deepEqual(
    costCells.map(cell => collectText(byClass(cell, 'dsh-ai-usage-costValue')[0]!)),
    ['$5.00', '$4.00', '$3.00', '$2.00', '—'],
  )
  const unitPrices = byClass(tree, 'dsh-ai-usage-unitPrice')
  assert.deepEqual(
    unitPrices.map(node => collectText(node)),
    [
      '$2.5 / $10 / $0.25',
      '$3 / $15 / $0.3 / $3.75',
      '$1.5 / $6 / $1.5',
      '$2 / $8 / $0.2',
    ],
  )
  assert.equal(unitPrices[0]!.props['aria-label'], 'Standard API price per 1M tokens: $2.5 / $10 / $0.25')
  // An unmatched row has no unitPricing and must not show a fabricated $0 secondary line.
  assert.equal(byClass(costCells[4]!, 'dsh-ai-usage-unitPrice').length, 0)
})

test('cache write column appears only when at least one row has non-zero cache write tokens', () => {
  const zeroWrites = renderTable([
    row({ cacheReadTokens: 200, cacheWriteTokens: 0 }),
  ])
  assert.equal(collectText(findAllElements(zeroWrites, element => element.type === 'th')[4]!), 'Cache read')
  assert.equal(collectText(findAllElements(zeroWrites, element => element.type === 'td')[4]!), '200')

  const withWrite = renderTable([
    row({ cacheReadTokens: 200, cacheWriteTokens: 50 }),
    row({ provider: 'other', model: 'm', cacheReadTokens: 10, cacheWriteTokens: 0 }),
  ])
  const headers = findAllElements(withWrite, element => element.type === 'th')
  assert.equal(collectText(headers[4]!), 'Read / Write')
  assert.equal(headers[4]!.props['aria-label'], 'Cache tokens (read / write)')
  const rows = findAllElements(withWrite, element => element.type === 'tr').slice(1)
  assert.equal(collectText(findAllElements(rows[0]!, element => element.type === 'td')[4]!), '200 / 50')
  assert.equal(collectText(findAllElements(rows[1]!, element => element.type === 'td')[4]!), '10 / 0')
})

test('hides only the empty unknown/unknown placeholder row and counts displayed rows after filtering', () => {
  const tree = renderTable([
    row({ provider: 'unknown', model: 'unknown', totalTokens: 0, costUsd: 0, requests: 0, pricingStatus: 'unmatched' }),
    row({ provider: 'unknown', model: 'unknown', totalTokens: 120, costUsd: 0, pricingStatus: 'unmatched' }),
    row({ provider: 'unknown', model: 'unknown', totalTokens: 0, costUsd: 0.4, pricingStatus: 'matched' }),
    row({ provider: 'unknown', model: 'gpt-4o', totalTokens: 0, costUsd: 0, pricingStatus: 'unmatched' }),
    row({ provider: 'openai', model: 'unknown', totalTokens: 0, costUsd: 0, pricingStatus: 'unmatched' }),
  ])
  const modelCells = byClass(tree, 'dsh-ai-usage-tdModel')
  assert.equal(modelCells.length, 4, 'only the fully empty unknown/unknown row is hidden')
  assert.deepEqual(
    byClass(tree, 'dsh-ai-usage-panelMeta').map(node => collectText(node)),
    ['Rows: 4'],
  )
  const tableRows = findAllElements(tree, element => element.type === 'tr').slice(1)
  assert.equal(tableRows.length, 4)
  const names = tableRows.map(tr => collectText(byClass(tr, 'dsh-ai-usage-modelName')[0]!))
  assert.ok(names.includes('unknown'), 'non-zero unknown/unknown rows are kept')
  assert.equal(names.filter(name => name === 'unknown').length, 3,
    'the two non-zero unknown/unknown rows plus the openai/unknown row remain')
  assert.ok(names.includes('gpt-4o'), 'the unknown-provider row with a real model remains')
  assert.match(collectText(tree), /\$0\.40/)
})

test('all placeholder rows render the empty state with a zero row count', () => {
  const tree = renderTable([
    row({ provider: 'unknown', model: 'unknown', totalTokens: 0, costUsd: 0, requests: 0, pricingStatus: 'unmatched' }),
  ])
  assert.equal(byClass(tree, 'dsh-ai-usage-tdModel').length, 0)
  assert.deepEqual(
    byClass(tree, 'dsh-ai-usage-panelMeta').map(node => collectText(node)),
    ['Rows: 0'],
  )
  const empty = byClass(tree, 'dsh-ai-usage-empty')[0]
  assert.ok(empty)
  assert.equal(collectText(empty!), 'No usage matches the current filters.')
})
