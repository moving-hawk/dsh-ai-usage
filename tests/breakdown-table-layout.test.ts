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

function setupTable(rows: unknown[]) {
  const hooks = createHooks()
  const load = createLoader(hooks.react, createJsxRuntime())
  const { BreakdownTable } = load(path.join(projectRoot, 'src/client/components/BreakdownTable.tsx')).exports as {
    BreakdownTable: (props: unknown) => unknown
  }
  const props = { rows, t }
  return {
    render: () => hooks.render(BreakdownTable, props),
  }
}

function renderTable(rows: unknown[]) {
  return setupTable(rows).render()
}

function byClass(node: unknown, className: string): JsxElement[] {
  return findAllElements(node, (element) => {
    const value = element.props.className
    return typeof value === 'string' && value.split(/\s+/).includes(className)
  })
}

function cellStack(cell: JsxElement): { main: string; sub: string } {
  return {
    main: collectText(byClass(cell, 'dsh-ai-usage-cellMain')[0]!),
    sub: collectText(byClass(cell, 'dsh-ai-usage-cellSub')[0]!),
  }
}

function bodyRows(tree: unknown): JsxElement[] {
  return findAllElements(tree, element => element.type === 'tr').slice(1)
}

function bodyCells(row: JsxElement): JsxElement[] {
  return findAllElements(row, element => element.type === 'td')
}

function modelNames(tree: unknown): string[] {
  return byClass(tree, 'dsh-ai-usage-modelName').map(node => collectText(node))
}

function selectMenus(tree: unknown): JsxElement[] {
  return findAllElements(
    tree,
    element => typeof element.type === 'function' && element.type.name === 'SelectMenu',
  )
}

test('breakdown has no title bar, slims to seven columns, and starts directly at the table header', () => {
  const tree = renderTable([
    row({
      pricingStatus: 'matched',
      costUsd: 5,
      totalTokens: 350,
      unitPricing: { input: 2.5, output: 10, cacheRead: 0.25 },
    }),
  ])
  const headers = findAllElements(tree, element => element.type === 'th')
  assert.equal(headers.length, 7)
  assert.deepEqual(
    headers.map(header => collectText(header)),
    ['Model', 'Requests', 'Input', 'Output', 'Cache read', 'Cache rate', 'Total'],
  )
  assert.deepEqual(
    headers.map(header => header.props['aria-label']),
    ['Model', 'Requests', 'Input tokens', 'Output tokens', 'Cache read tokens', 'Cache hit rate', 'Total'],
  )
  assert.equal(byClass(tree, 'dsh-ai-usage-panelHead').length, 0, 'the 明细 / 共 N 行 title bar is gone')
  assert.equal(byClass(tree, 'dsh-ai-usage-panelTitle').length, 0)
  assert.equal(byClass(tree, 'dsh-ai-usage-panelMeta').length, 0)
  assert.equal(findAllElements(tree, element => element.type === 'h2').length, 0)
  const panel = byClass(tree, 'dsh-ai-usage-tablePanel')[0]!
  assert.equal(byClass(panel, 'dsh-ai-usage-tableWrap').length, 1,
    'the table container is the panel’s content')
  const orderedRegions = findAllElements(panel, (element) => {
    const value = element.props.className
    return typeof value === 'string'
      && (value.split(/\s+/).includes('dsh-ai-usage-tableWrap')
        || value.split(/\s+/).includes('dsh-ai-usage-tableSearch'))
  })
  assert.deepEqual(
    orderedRegions.map(region => (
      String(region.props.className).split(/\s+/).includes('dsh-ai-usage-tableSearch')
        ? 'search'
        : 'table'
    )),
    ['table', 'search'],
    'the search bar sits below the table at the card bottom',
  )
  assert.equal(byClass(panel, 'dsh-ai-usage-empty').length, 0)
  assert.deepEqual(
    findAllElements(tree, element => element.props.title !== undefined),
    [],
    'no native title attributes are used in the table',
  )
  assert.equal(byClass(tree, 'dsh-ai-usage-badge').length, 0)
  const cells = findAllElements(tree, element => element.type === 'td')
  assert.equal(cells.length, 7)
  assert.equal(collectText(cells[1]!), '1')
  // Old Host rows without costParts keep the token line and dash the cost line.
  assert.deepEqual(cellStack(cells[2]!), { main: '100', sub: '—' })
  assert.deepEqual(cellStack(cells[3]!), { main: '50', sub: '—' })
  assert.deepEqual(cellStack(cells[4]!), { main: '200', sub: '—' })
  assert.equal(collectText(cells[5]!), '66.7%')
  assert.deepEqual(cellStack(cells[6]!), { main: '350', sub: '$5.00' })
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

test('token columns stack their cost share above a single total column, and unit prices move into the status bubble', () => {
  const tree = renderTable([
    row({
      provider: 'openai',
      model: 'gpt-4o',
      cacheReadTokens: 200,
      cacheWriteTokens: 50,
      costUsd: 5,
      costParts: { input: 1, output: 2, cacheRead: 1.5, cacheWrite: 0.5 },
      totalTokens: 500,
      unitPricing: { input: 2.5, output: 10, cacheRead: 0.25 },
    }),
    row({
      provider: 'anthropic',
      model: 'claude-3',
      cacheReadTokens: 100,
      cacheWriteTokens: 100,
      costUsd: 4,
      costParts: { input: 0.5, output: 1.5, cacheRead: 1, cacheWrite: 1 },
      totalTokens: 400,
      pricingStatus: 'reference',
      unitPricing: { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75 },
    }),
    row({
      provider: 'zhipu',
      model: 'glm-4',
      costUsd: 3,
      costParts: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      totalTokens: 300,
      pricingStatus: 'free',
      unitPricing: { input: 1.5, output: 6 },
    }),
    row({
      provider: 'deepseek',
      model: 'deepseek-chat',
      costUsd: 2,
      costParts: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0 },
      totalTokens: 200,
      unitPricing: { input: 2, output: 8, cacheRead: 0.2, cacheWrite: 2 },
    }),
    row({
      provider: 'unknown',
      model: 'unpriced',
      costUsd: 0,
      costParts: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      totalTokens: 100,
      pricingStatus: 'unmatched',
    }),
  ])
  const totalCells = byClass(tree, 'dsh-ai-usage-tdTotal')
  assert.deepEqual(
    totalCells.map(cell => cellStack(cell).main),
    ['500', '400', '300', '200', '100'],
  )
  assert.deepEqual(
    totalCells.map(cell => cellStack(cell).sub),
    ['$5.00', '$4.00', '$3.00', '$2.00', '—'],
  )
  const rows = bodyRows(tree)
  assert.deepEqual(
    rows.map(cellRow => cellStack(bodyCells(cellRow)[2]!).sub),
    ['$1.00', '$0.50', '$0.00', '$1.00', '—'],
    'input cost sits under the input tokens',
  )
  assert.deepEqual(
    rows.map(cellRow => cellStack(bodyCells(cellRow)[3]!).sub),
    ['$2.00', '$1.50', '$0.00', '$1.00', '—'],
    'output cost sits under the output tokens',
  )
  assert.deepEqual(
    rows.map(cellRow => cellStack(bodyCells(cellRow)[4]!).main),
    ['200 / 50', '100 / 100', '200 / 0', '200 / 0', '200 / 0'],
  )
  assert.deepEqual(
    rows.map(cellRow => cellStack(bodyCells(cellRow)[4]!).sub),
    ['$2.00', '$2.00', '$0.00', '$0.00', '—'],
    'cache cost includes cache-write cost when the read/write column is shown',
  )
  assert.equal(byClass(tree, 'dsh-ai-usage-unitPrice').length, 0,
    'unit prices no longer take a line in the total column')
  assert.equal(byClass(tree, 'dsh-ai-usage-costValue').length, 0)
  const bubbles = findAllElements(tree, element => element.props.role === 'tooltip')
  assert.deepEqual(
    bubbles.map(bubble => collectText(bubble)),
    [
      'Matched\n$2.5 / $10 / $0.25 /M',
      'Reference price\n$3 / $15 / $0.3 / $3.75 /M',
      'Free\n$1.5 / $6 / $1.5 /M',
      'Matched\n$2 / $8 / $0.2 /M',
      'Unmatched',
    ],
    'the row status bubble carries the standard API unit price on a second line',
  )
  // An unmatched row has no unitPricing and must not show a fabricated second line.
  assert.doesNotMatch(collectText(bubbles[4]!), /\n|\$/)
})

test('cache write column appears only when at least one row has non-zero cache write tokens', () => {
  const zeroWrites = renderTable([
    row({ cacheReadTokens: 200, cacheWriteTokens: 0 }),
  ])
  assert.equal(collectText(findAllElements(zeroWrites, element => element.type === 'th')[4]!), 'Cache read')
  assert.deepEqual(
    cellStack(findAllElements(zeroWrites, element => element.type === 'td')[4]!),
    { main: '200', sub: '—' },
  )

  const withWrite = renderTable([
    row({ cacheReadTokens: 200, cacheWriteTokens: 50 }),
    row({ provider: 'other', model: 'm', cacheReadTokens: 10, cacheWriteTokens: 0 }),
  ])
  const headers = findAllElements(withWrite, element => element.type === 'th')
  assert.equal(collectText(headers[4]!), 'Read / Write')
  assert.equal(headers[4]!.props['aria-label'], 'Cache tokens (read / write)')
  const rows = findAllElements(withWrite, element => element.type === 'tr').slice(1)
  assert.deepEqual(
    cellStack(findAllElements(rows[0]!, element => element.type === 'td')[4]!),
    { main: '200 / 50', sub: '—' },
  )
  assert.deepEqual(
    cellStack(findAllElements(rows[1]!, element => element.type === 'td')[4]!),
    { main: '10 / 0', sub: '—' },
  )
})

test('cache rate is a single-line numeric text cell computed from input, cache read, and cache write', () => {
  const withWrite = renderTable([
    row({
      provider: 'openai',
      model: 'gpt-4o',
      inputTokens: 100,
      cacheReadTokens: 100,
      cacheWriteTokens: 200,
      totalTokens: 400,
    }),
  ])
  const headers = findAllElements(withWrite, element => element.type === 'th')
  assert.equal(collectText(headers[4]!), 'Read / Write')
  assert.equal(collectText(headers[5]!), 'Cache rate')
  assert.equal(headers[5]!.props['aria-label'], 'Cache hit rate')
  const rateCell = findAllElements(withWrite, element => element.type === 'td')[5]!
  assert.match(String(rateCell.props.className), /\bdsh-ai-usage-num\b/)
  assert.equal(collectText(rateCell), '25.0%')
  assert.equal(byClass(rateCell, 'dsh-ai-usage-cellMain').length, 0,
    'the rate stays on one line instead of stacking a subtitle')

  const zeroDenominator = renderTable([
    row({
      provider: 'openai',
      model: 'gpt-4o',
      inputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      totalTokens: 0,
      costUsd: 0,
    }),
  ])
  const zeroHeaders = findAllElements(zeroDenominator, element => element.type === 'th')
  assert.equal(collectText(zeroHeaders[4]!), 'Cache read')
  assert.equal(collectText(zeroHeaders[5]!), 'Cache rate')
  assert.equal(
    collectText(findAllElements(zeroDenominator, element => element.type === 'td')[5]!),
    '—',
  )
})

test('bottom bar pairs the search field with an upward right-aligned grouping menu defaulting to details', () => {
  const { render } = setupTable([
    row({ provider: 'openai', model: 'gpt-4o', costUsd: 5, totalTokens: 500 }),
    row({ provider: 'anthropic', model: 'claude-3', costUsd: 4, totalTokens: 400 }),
  ])
  let tree = render()
  const bar = byClass(tree, 'dsh-ai-usage-tableSearch')[0]!
  assert.equal(byClass(bar, 'dsh-ai-usage-tableSearchField').length, 1,
    'the search field stays in the bottom bar')
  const controls = selectMenus(bar)
  assert.equal(controls.length, 1, 'the bottom bar contains the grouping menu')
  let menu = controls[0]!
  assert.equal(menu.props.id, 'dsh-ai-usage-table-group')
  assert.equal(menu.props.ariaLabel, 'Group rows')
  assert.equal(menu.props.value, 'none')
  assert.equal(menu.props.placement, 'up')
  assert.equal(menu.props.align, 'right')
  assert.equal(menu.props.className, 'dsh-ai-usage-tableGroupMenu')
  assert.equal(menu.props.open, false)
  assert.deepEqual(menu.props.options, [
    { value: 'none', label: 'Details (no grouping)' },
    { value: 'model', label: 'Group by model' },
    { value: 'provider', label: 'Group by provider' },
  ])
  assert.deepEqual(modelNames(tree), ['gpt-4o', 'claude-3'])

  menu.props.onOpenChange(true)
  tree = render()
  menu = selectMenus(tree)[0]!
  assert.equal(menu.props.open, true)
  const openPanelClass = String(byClass(tree, 'dsh-ai-usage-tablePanel')[0]!.props.className)
  assert.doesNotMatch(
    openPanelClass,
    /\bdsh-ai-usage-menuOpen\b/,
    'opening the menu never toggles the card overflow state',
  )
  menu.props.onOpenChange(false)
  tree = render()
  assert.equal(selectMenus(tree)[0]!.props.open, false)
  assert.equal(
    String(byClass(tree, 'dsh-ai-usage-tablePanel')[0]!.props.className),
    openPanelClass,
    'the card keeps the same classes while the menu opens and closes',
  )
})

function groupFixture() {
  return [
    row({
      provider: 'openai',
      model: 'gpt-4o',
      requests: 2,
      inputTokens: 100,
      outputTokens: 100,
      cacheReadTokens: 200,
      cacheWriteTokens: 0,
      totalTokens: 400,
      costUsd: 5,
      costParts: { input: 1, output: 2, cacheRead: 2, cacheWrite: 0 },
      pricingStatus: 'matched',
    }),
    row({
      provider: 'anthropic',
      model: 'gpt-4o',
      requests: 3,
      inputTokens: 50,
      outputTokens: 100,
      cacheReadTokens: 250,
      cacheWriteTokens: 0,
      totalTokens: 400,
      costUsd: 4,
      costParts: { input: 0.5, output: 1.5, cacheRead: 2, cacheWrite: 0 },
      pricingStatus: 'reference',
      isReferencePrice: true,
    }),
    row({
      provider: 'openai',
      model: 'gpt-4o-mini',
      requests: 1,
      inputTokens: 50,
      outputTokens: 50,
      cacheReadTokens: 50,
      cacheWriteTokens: 0,
      totalTokens: 150,
      costUsd: 0,
      costParts: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      pricingStatus: 'unmatched',
    }),
  ]
}

test('grouping by model merges tokens, recomputes the cache rate, and lists providers in the status hint', () => {
  const { render } = setupTable(groupFixture())
  let tree = render()
  assert.deepEqual(modelNames(tree), ['gpt-4o', 'gpt-4o', 'gpt-4o-mini'],
    'details is the default view')
  assert.deepEqual(
    byClass(tree, 'dsh-ai-usage-modelProvider').map(node => collectText(node)),
    ['openai', 'anthropic', 'openai'],
  )

  selectMenus(tree)[0]!.props.onChange('model')
  tree = render()
  assert.equal(selectMenus(tree)[0]!.props.value, 'model')
  assert.equal(collectText(findAllElements(tree, element => element.type === 'th')[0]!), 'Model')
  assert.deepEqual(modelNames(tree), ['gpt-4o', 'gpt-4o-mini'])
  assert.deepEqual(
    byClass(tree, 'dsh-ai-usage-modelProvider').map(node => collectText(node)),
    ['2 providers', 'openai'],
    'a single-provider group names its provider, a multi-provider group counts them',
  )
  const rows = bodyRows(tree)
  assert.deepEqual(rows.map(cellRow => cellStack(bodyCells(cellRow)[2]!).main), ['150', '50'])
  assert.deepEqual(rows.map(cellRow => cellStack(bodyCells(cellRow)[4]!).main), ['450', '50'])
  assert.deepEqual(
    rows.map(cellRow => collectText(bodyCells(cellRow)[5]!)),
    ['75.0%', '50.0%'],
    'the merged cache rate uses the summed input/read/write tokens',
  )
  assert.deepEqual(rows.map(cellRow => cellStack(bodyCells(cellRow)[6]!).sub), ['$9.00', '—'])
  assert.deepEqual(
    byClass(tree, 'dsh-ai-usage-statusDot').map(dot => dot.props['data-tone']),
    ['warn', 'error'],
    'the weakest status wins: reference is warn, unmatched is error',
  )
  assert.deepEqual(
    findAllElements(tree, element => element.props.role === 'tooltip').map(bubble => collectText(bubble)),
    [
      'Matched 1 · Reference price 1\nProviders: anthropic, openai',
      'Unmatched 1\nProviders: openai',
    ],
  )
})

test('grouping by provider merges tokens, sums known costs, and matches its provider header and model count', () => {
  const { render } = setupTable(groupFixture())
  let tree = render()
  selectMenus(tree)[0]!.props.onChange('provider')
  tree = render()
  const headers = findAllElements(tree, element => element.type === 'th')
  assert.equal(collectText(headers[0]!), 'Provider')
  assert.deepEqual(modelNames(tree), ['openai', 'anthropic'])
  assert.deepEqual(
    byClass(tree, 'dsh-ai-usage-modelProvider').map(node => collectText(node)),
    ['2 models', 'gpt-4o'],
  )
  const rows = bodyRows(tree)
  assert.deepEqual(
    rows.map(cellRow => collectText(bodyCells(cellRow)[5]!)),
    ['62.5%', '83.3%'],
  )
  assert.deepEqual(
    rows.map(cellRow => cellStack(bodyCells(cellRow)[6]!).sub),
    ['$5.00', '$4.00'],
    'a mixed group still sums its known pricing even though its dot is the weakest status',
  )
  assert.deepEqual(
    byClass(tree, 'dsh-ai-usage-statusDot').map(dot => dot.props['data-tone']),
    ['error', 'warn'],
  )
  assert.deepEqual(
    findAllElements(tree, element => element.props.role === 'tooltip').map(bubble => collectText(bubble)),
    [
      'Matched 1 · Unmatched 1\nModels: gpt-4o, gpt-4o-mini',
      'Reference price 1\nModels: gpt-4o',
    ],
  )

  byClass(tree, 'dsh-ai-usage-tableSearchInput')[0]!.props.onChange({ target: { value: 'gpt-4o-mini' } })
  tree = render()
  assert.deepEqual(modelNames(tree), ['openai'],
    'search matches models inside a provider group')
  byClass(tree, 'dsh-ai-usage-tableSearchInput')[0]!.props.onChange({ target: { value: 'anthropic' } })
  tree = render()
  assert.deepEqual(modelNames(tree), ['anthropic'],
    'search still matches the group provider itself')
})

test('hides only the empty unknown/unknown placeholder row without any row-count header', () => {
  const tree = renderTable([
    row({ provider: 'unknown', model: 'unknown', totalTokens: 0, costUsd: 0, requests: 0, pricingStatus: 'unmatched' }),
    row({ provider: 'unknown', model: 'unknown', totalTokens: 120, costUsd: 0, pricingStatus: 'unmatched' }),
    row({ provider: 'unknown', model: 'unknown', totalTokens: 0, costUsd: 0.4, pricingStatus: 'matched' }),
    row({ provider: 'unknown', model: 'gpt-4o', totalTokens: 0, costUsd: 0, pricingStatus: 'unmatched' }),
    row({ provider: 'openai', model: 'unknown', totalTokens: 0, costUsd: 0, pricingStatus: 'unmatched' }),
  ])
  const modelCells = byClass(tree, 'dsh-ai-usage-tdModel')
  assert.equal(modelCells.length, 4, 'only the fully empty unknown/unknown row is hidden')
  assert.equal(byClass(tree, 'dsh-ai-usage-panelHead').length, 0)
  const tableRows = findAllElements(tree, element => element.type === 'tr').slice(1)
  assert.equal(tableRows.length, 4)
  const names = tableRows.map(tr => collectText(byClass(tr, 'dsh-ai-usage-modelName')[0]!))
  assert.ok(names.includes('unknown'), 'non-zero unknown/unknown rows are kept')
  assert.equal(names.filter(name => name === 'unknown').length, 3,
    'the two non-zero unknown/unknown rows plus the openai/unknown row remain')
  assert.ok(names.includes('gpt-4o'), 'the unknown-provider row with a real model remains')
  assert.match(collectText(tree), /\$0\.40/)
})

test('all placeholder rows render the empty state without a title bar', () => {
  const tree = renderTable([
    row({ provider: 'unknown', model: 'unknown', totalTokens: 0, costUsd: 0, requests: 0, pricingStatus: 'unmatched' }),
  ])
  assert.equal(byClass(tree, 'dsh-ai-usage-tdModel').length, 0)
  assert.equal(byClass(tree, 'dsh-ai-usage-panelHead').length, 0)
  assert.equal(byClass(tree, 'dsh-ai-usage-tableSearch').length, 0)
  assert.equal(findAllElements(tree, element => element.type === 'table').length, 0)
  const empty = byClass(tree, 'dsh-ai-usage-empty')[0]
  assert.ok(empty)
  assert.equal(collectText(empty!), 'No usage matches the current filters.')
})

test('search filters rows case-insensitively by model or provider and clear restores all rows', () => {
  const { render } = setupTable([
    row({ provider: 'OpenAI', model: 'GPT-4o', costUsd: 5, totalTokens: 500 }),
    row({ provider: 'anthropic', model: 'Claude-3', costUsd: 4, totalTokens: 400 }),
    row({ provider: 'ollama', model: 'llama3', costUsd: 1, totalTokens: 100 }),
  ])
  let tree = render()
  assert.equal(byClass(tree, 'dsh-ai-usage-tableSearch').length, 1)
  assert.equal(byClass(tree, 'dsh-ai-usage-tableSearchIcon').length, 1)
  let input = byClass(tree, 'dsh-ai-usage-tableSearchInput')[0]!
  assert.equal(input.props.type, 'text')
  assert.equal(input.props.value, '')
  assert.equal(input.props.placeholder, 'Filter model or provider…')
  assert.equal(input.props['aria-label'], 'Filter model or provider…')
  assert.equal(byClass(tree, 'dsh-ai-usage-tableSearchClear').length, 0)
  assert.deepEqual(modelNames(tree), ['GPT-4o', 'Claude-3', 'llama3'])

  input.props.onChange({ target: { value: 'gPt' } })
  tree = render()
  assert.deepEqual(modelNames(tree), ['GPT-4o'], 'model match ignores case')
  assert.equal(byClass(tree, 'dsh-ai-usage-tableSearchClear').length, 1)
  assert.equal(byClass(tree, 'dsh-ai-usage-tableSearchClear')[0]!.props['aria-label'], 'Clear filter')

  byClass(tree, 'dsh-ai-usage-tableSearchInput')[0]!.props.onChange({ target: { value: 'ANTHROPIC' } })
  tree = render()
  assert.deepEqual(modelNames(tree), ['Claude-3'], 'provider match ignores case')

  byClass(tree, 'dsh-ai-usage-tableSearchInput')[0]!.props.onChange({ target: { value: '  ollama  ' } })
  tree = render()
  assert.deepEqual(modelNames(tree), ['llama3'], 'surrounding whitespace is ignored')

  byClass(tree, 'dsh-ai-usage-tableSearchClear')[0]!.props.onClick()
  tree = render()
  assert.deepEqual(modelNames(tree), ['GPT-4o', 'Claude-3', 'llama3'])
  input = byClass(tree, 'dsh-ai-usage-tableSearchInput')[0]!
  assert.equal(input.props.value, '')
  assert.equal(byClass(tree, 'dsh-ai-usage-tableSearchClear').length, 0)
})

test('search with no matching model or provider shows an empty result while keeping the search and clear controls', () => {
  const { render } = setupTable([
    row({ provider: 'openai', model: 'gpt-4o', costUsd: 5, totalTokens: 500 }),
    row({ provider: 'anthropic', model: 'claude-3', costUsd: 4, totalTokens: 400 }),
  ])
  let tree = render()
  byClass(tree, 'dsh-ai-usage-tableSearchInput')[0]!.props.onChange({ target: { value: 'no-such-model' } })
  tree = render()
  assert.equal(findAllElements(tree, element => element.type === 'table').length, 0)
  assert.equal(byClass(tree, 'dsh-ai-usage-tdModel').length, 0)
  const empty = byClass(tree, 'dsh-ai-usage-tableEmpty')[0]!
  assert.ok(empty)
  assert.equal(collectText(empty), 'No models or providers match this filter.')
  assert.equal(byClass(tree, 'dsh-ai-usage-tableSearchInput').length, 1)
  assert.equal(byClass(tree, 'dsh-ai-usage-tableSearchClear').length, 1)

  byClass(tree, 'dsh-ai-usage-tableSearchClear')[0]!.props.onClick()
  tree = render()
  assert.equal(byClass(tree, 'dsh-ai-usage-tableEmpty').length, 0)
  assert.equal(findAllElements(tree, element => element.type === 'table').length, 1)
  assert.deepEqual(modelNames(tree), ['gpt-4o', 'claude-3'])
})
