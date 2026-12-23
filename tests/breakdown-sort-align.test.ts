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
import { UI_PREFS_STORAGE_KEY } from '../src/client/persisted-state.ts'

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

function row(overrides: Record<string, unknown> = {}) {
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
    costUsd: 5,
    costParts: { input: 1, output: 2, cacheRead: 2, cacheWrite: 0 },
    matchType: 'exact',
    pricingStatus: 'matched',
    isReferencePrice: false,
    ...overrides,
  }
}

interface FakeStorage {
  data: Map<string, string>
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
  removeItem: (key: string) => void
}

function memoryStorage(initial: Record<string, string> = {}): FakeStorage & Storage {
  const data = new Map(Object.entries(initial))
  const storage: FakeStorage = {
    data,
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value) },
    removeItem: (key) => { data.delete(key) },
  }
  return storage as FakeStorage & Storage
}

function installStorage(storage: Storage | undefined): () => void {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  })
  return () => {
    if (descriptor !== undefined) Object.defineProperty(globalThis, 'localStorage', descriptor)
    else delete (globalThis as { localStorage?: Storage }).localStorage
  }
}

function setupTable(rows: unknown[], extraProps: Record<string, unknown> = {}) {
  const hooks = createHooks()
  const load = createLoader(hooks.react, createJsxRuntime())
  const { BreakdownTable } = load(path.join(projectRoot, 'src/client/components/BreakdownTable.tsx')).exports as {
    BreakdownTable: (props: unknown) => unknown
  }
  const props = { rows, t, ...extraProps }
  return { render: () => hooks.render(BreakdownTable, props), hooks }
}

function byClass(node: unknown, className: string): JsxElement[] {
  return findAllElements(node, (element) => {
    const value = element.props.className
    return typeof value === 'string' && value.split(/\s+/).includes(className)
  })
}

function modelNames(tree: unknown): string[] {
  return byClass(tree, 'dsh-ai-usage-modelName').map(node => collectText(node))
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

function bodyCells(rowElement: JsxElement): JsxElement[] {
  return findAllElements(rowElement, element => element.type === 'td')
}

function modelCellStack(tree: unknown, index: number, column: number): { main: string; sub: string } {
  return cellStack(bodyCells(bodyRows(tree)[index]!)[column]!)
}

test('double-value columns swap main and sub lines with the chart metric', () => {
  const restore = installStorage(memoryStorage())
  try {
    const rows = [row({ totalTokens: 400 })]
    const tokensTree = setupTable(rows, { metric: 'tokens' }).render()
    assert.deepEqual(modelCellStack(tokensTree, 0, 2), { main: '100', sub: '$1.00' })
    assert.deepEqual(modelCellStack(tokensTree, 0, 3), { main: '50', sub: '$2.00' })
    assert.deepEqual(modelCellStack(tokensTree, 0, 4), { main: '200', sub: '$2.00' })
    assert.deepEqual(modelCellStack(tokensTree, 0, 6), { main: '400', sub: '$5.00' })

    const costTree = setupTable(rows, { metric: 'cost' }).render()
    assert.deepEqual(modelCellStack(costTree, 0, 2), { main: '$1.00', sub: '100' })
    assert.deepEqual(modelCellStack(costTree, 0, 3), { main: '$2.00', sub: '50' })
    assert.deepEqual(modelCellStack(costTree, 0, 4), { main: '$2.00', sub: '200' })
    assert.deepEqual(modelCellStack(costTree, 0, 6), { main: '$5.00', sub: '400' })
    assert.equal(collectText(bodyCells(bodyRows(costTree)[0]!)[1]!), '1', 'requests stays single-line')
    assert.equal(collectText(bodyCells(bodyRows(costTree)[0]!)[5]!), '66.7%', 'cache rate stays single-line')
  } finally {
    restore()
  }
})

test('clickable numeric headers cycle sort states with aria-sort, arrow indicators, and keyboard buttons', () => {
  const restore = installStorage(memoryStorage())
  try {
    const { render } = setupTable([
      row({
        provider: 'a', model: 'alpha', inputTokens: 100, totalTokens: 300, costUsd: 5,
        costParts: { input: 1, output: 1, cacheRead: 1, cacheWrite: 0 }, lastUsedAt: 300,
      }),
      row({
        provider: 'b', model: 'beta', inputTokens: 500, totalTokens: 200, costUsd: 1,
        costParts: { input: 0.2, output: 0.2, cacheRead: 0.2, cacheWrite: 0 }, lastUsedAt: 100,
      }),
      row({
        provider: 'c', model: 'gamma', inputTokens: 10, totalTokens: 100, costUsd: 9,
        costParts: { input: 1, output: 1, cacheRead: 1, cacheWrite: 0 }, lastUsedAt: 200,
      }),
    ])
    let tree = render()
    assert.deepEqual(modelNames(tree), ['alpha', 'gamma', 'beta'], 'default order is lastUsedAt descending')
    let headers = findAllElements(tree, element => element.type === 'th')
    assert.equal(headers.length, 7)
    assert.equal(headers[0]!.props['aria-sort'], undefined, 'the name column is not sortable')
    assert.equal(byClass(headers[0]!, 'dsh-ai-usage-sortButton').length, 0)
    assert.equal(byClass(headers[0]!, 'dsh-ai-usage-sortLabel').length, 0,
      'the static name header keeps no sortable underline')
    assert.deepEqual(headers.slice(1).map(header => header.props['aria-sort']), [
      'none', 'none', 'none', 'none', 'none', 'none',
    ])

    const inputHeader = headers[2]!
    const inputButton = byClass(inputHeader, 'dsh-ai-usage-sortButton')[0]!
    assert.equal(byClass(inputHeader, 'dsh-ai-usage-sortLabel').length, 1,
      'sortable labels carry the dashed-underline hint class')
    assert.equal(collectText(byClass(inputHeader, 'dsh-ai-usage-sortLabel')[0]!), 'Input')
    assert.equal(inputButton.type, 'button')
    assert.equal(typeof inputButton.props.onClick, 'function')
    let stopped = false
    inputButton.props.onClick({ stopPropagation: () => { stopped = true } })
    assert.equal(stopped, true)
    tree = render()
    assert.deepEqual(modelNames(tree), ['beta', 'alpha', 'gamma'], 'first click sorts descending')
    headers = findAllElements(tree, element => element.type === 'th')
    assert.equal(headers[2]!.props['aria-sort'], 'descending')
    assert.equal(collectText(headers[2]!), 'Input↓')
    assert.ok(byClass(headers[2]!, 'dsh-ai-usage-sortIndicator').length === 1)

    headers[2]!.props.onClick()
    tree = render()
    assert.deepEqual(modelNames(tree), ['gamma', 'alpha', 'beta'], 'second click sorts ascending')
    headers = findAllElements(tree, element => element.type === 'th')
    assert.equal(headers[2]!.props['aria-sort'], 'ascending')
    assert.equal(collectText(headers[2]!), 'Input↑')

    headers[2]!.props.onClick()
    tree = render()
    assert.deepEqual(modelNames(tree), ['alpha', 'gamma', 'beta'], 'third click restores the default order')
    headers = findAllElements(tree, element => element.type === 'th')
    assert.equal(headers[2]!.props['aria-sort'], 'none')
    assert.equal(collectText(headers[2]!), 'Input')

    // Clicking a different column starts directly at descending.
    headers[3]!.props.onClick()
    tree = render()
    headers = findAllElements(tree, element => element.type === 'th')
    assert.equal(headers[3]!.props['aria-sort'], 'descending')
    assert.equal(headers[2]!.props['aria-sort'], 'none')
    assert.equal(collectText(headers[3]!), 'Output↓')
  } finally {
    restore()
  }
})

test('cost metric header sort uses cost values while unknown quotes sink', () => {
  const restore = installStorage(memoryStorage())
  try {
    const { render } = setupTable([
      row({
        provider: 'a', model: 'expensive-input', inputTokens: 10, costUsd: 1,
        costParts: { input: 10, output: 0, cacheRead: 0, cacheWrite: 0 }, lastUsedAt: 1,
      }),
      row({
        provider: 'b', model: 'cheap-input', inputTokens: 1000, costUsd: 2,
        costParts: { input: 1, output: 0, cacheRead: 0, cacheWrite: 0 }, lastUsedAt: 2,
      }),
      row({
        provider: 'c', model: 'unpriced-input', inputTokens: 5000, costUsd: 0,
        pricingStatus: 'unmatched', costParts: undefined, lastUsedAt: 3,
      }),
    ], { metric: 'cost' })
    let tree = render()
    let headers = findAllElements(tree, element => element.type === 'th')
    headers[2]!.props.onClick()
    tree = render()
    assert.deepEqual(modelNames(tree), ['expensive-input', 'cheap-input', 'unpriced-input'],
      'cost input descending puts unknown quotes last even with the most tokens')
    headers = findAllElements(tree, element => element.type === 'th')
    headers[2]!.props.onClick()
    tree = render()
    assert.deepEqual(modelNames(tree), ['cheap-input', 'expensive-input', 'unpriced-input'],
      'cost input ascending keeps unknown quotes last too')
  } finally {
    restore()
  }
})

test('grouping preferences and header sort persist, while search text is never stored', () => {
  const storage = memoryStorage({
    [UI_PREFS_STORAGE_KEY]: JSON.stringify({
      preset: '7d',
      metric: 'cost',
      groupBy: 'model',
      sort: { column: 'requests', direction: 'asc' },
    }),
  })
  const restore = installStorage(storage)
  try {
    const { render } = setupTable([
      row({
        provider: 'openai', model: 'DeepSeek-V4.1-Flash', canonicalModel: 'deepseek-v4.1-flash',
        requests: 5, totalTokens: 100, costUsd: 1, lastUsedAt: 10,
      }),
      row({
        provider: 'fireworks', model: 'accounts/fireworks/models/deepseek-v4.1-flash',
        canonicalModel: 'deepseek-v4.1-flash', requests: 1, totalTokens: 50, costUsd: 0.5, lastUsedAt: 20,
      }),
      row({
        provider: 'meta', model: 'Llama-3', canonicalModel: 'llama-3',
        requests: 3, totalTokens: 80, costUsd: 0.8, lastUsedAt: 30,
      }),
    ])
    let tree = render()
    assert.deepEqual(modelNames(tree), ['llama-3', 'deepseek-v4.1-flash'],
      'group-by-model and requests ascending are restored')
    const menus = findAllElements(
      tree,
      element => typeof element.type === 'function' && element.type.name === 'SelectMenu',
    )
    assert.equal(menus[0]!.props.value, 'model')
    let headers = findAllElements(tree, element => element.type === 'th')
    assert.equal(headers[1]!.props['aria-sort'], 'ascending')
    assert.equal(collectText(headers[1]!), 'Requests↑')

    byClass(tree, 'dsh-ai-usage-tableSearchInput')[0]!.props.onChange({ target: { value: 'DeepSeek' } })
    tree = render()
    assert.deepEqual(modelNames(tree), ['deepseek-v4.1-flash'])
    const storedAfterSearch = JSON.parse(storage.data.get(UI_PREFS_STORAGE_KEY)!) as Record<string, unknown>
    assert.equal('search' in storedAfterSearch, false, 'search keywords are not persisted')
    assert.equal(storage.data.get(UI_PREFS_STORAGE_KEY)!.includes('DeepSeek'), false)
    assert.equal(storedAfterSearch.groupBy, 'model')
    assert.equal(storedAfterSearch.preset, '7d', 'other preferences survive table writes')
    assert.equal(storedAfterSearch.metric, 'cost')

    const groupMenu = findAllElements(
      tree,
      element => typeof element.type === 'function' && element.type.name === 'SelectMenu',
    )[0]!
    groupMenu.props.onChange('provider')
    tree = render()
    let stored = JSON.parse(storage.data.get(UI_PREFS_STORAGE_KEY)!) as Record<string, any>
    assert.equal(stored.groupBy, 'provider')
    assert.deepEqual(stored.sort, { column: 'requests', direction: 'asc' })

    headers = findAllElements(tree, element => element.type === 'th')
    headers[6]!.props.onClick()
    tree = render()
    stored = JSON.parse(storage.data.get(UI_PREFS_STORAGE_KEY)!) as Record<string, any>
    assert.deepEqual(stored.sort, { column: 'total', direction: 'desc' })
    assert.equal(stored.groupBy, 'provider')
  } finally {
    restore()
  }
})

test('model-group status hint keeps each raw provider / model when spellings differ', () => {
  const restore = installStorage(memoryStorage())
  try {
    const { render } = setupTable([
      row({
        provider: 'openai', model: 'DeepSeek-V4.1-Flash', canonicalModel: 'deepseek-v4.1-flash',
        totalTokens: 100, costUsd: 1, lastUsedAt: 10,
      }),
      row({
        provider: 'fireworks', model: 'accounts/fireworks/models/deepseek-v4.1-flash',
        canonicalModel: 'deepseek-v4.1-flash', totalTokens: 200, costUsd: 2, lastUsedAt: 20,
      }),
    ])
    let tree = render()
    const groupMenu = findAllElements(
      tree,
      element => typeof element.type === 'function' && element.type.name === 'SelectMenu',
    )[0]!
    groupMenu.props.onChange('model')
    tree = render()
    assert.deepEqual(modelNames(tree), ['deepseek-v4.1-flash'])
    const tooltip = findAllElements(tree, element => element.props.role === 'tooltip')[0]!
    assert.equal(
      collectText(tooltip),
      'Matched 2\nfireworks / accounts/fireworks/models/deepseek-v4.1-flash\nopenai / DeepSeek-V4.1-Flash',
    )
  } finally {
    restore()
  }
})

test('model-group status hint keeps raw provider / model for a single prefixed member', () => {
  const restore = installStorage(memoryStorage())
  try {
    const { render } = setupTable([
      row({
        provider: 'vendor', model: 'vendor/DeepSeek-V4.1-Flash:free',
        totalTokens: 100, costUsd: 0, pricingStatus: 'free', lastUsedAt: 10,
      }),
    ])
    let tree = render()
    const groupMenu = findAllElements(
      tree,
      element => typeof element.type === 'function' && element.type.name === 'SelectMenu',
    )[0]!
    groupMenu.props.onChange('model')
    tree = render()
    assert.deepEqual(modelNames(tree), ['DeepSeek-V4.1-Flash'],
      'the main row displays the cleaned model name')
    const tooltip = findAllElements(tree, element => element.props.role === 'tooltip')[0]!
    assert.equal(
      collectText(tooltip),
      'Free 1\nvendor / vendor/DeepSeek-V4.1-Flash:free',
      'the hint keeps the raw prefixed model id instead of dropping it',
    )
  } finally {
    restore()
  }
})

test('model-group status hint keeps raw ids when providers share the same prefixed model id', () => {
  const restore = installStorage(memoryStorage())
  try {
    const rawModel = 'accounts/fireworks/models/deepseek-v4.1-flash'
    const { render } = setupTable([
      row({
        provider: 'fireworks', model: rawModel, canonicalModel: 'deepseek-v4.1-flash',
        totalTokens: 100, costUsd: 1, lastUsedAt: 10,
      }),
      row({
        provider: 'openrouter', model: rawModel, canonicalModel: 'deepseek-v4.1-flash',
        totalTokens: 200, costUsd: 2, lastUsedAt: 20,
      }),
    ])
    let tree = render()
    const groupMenu = findAllElements(
      tree,
      element => typeof element.type === 'function' && element.type.name === 'SelectMenu',
    )[0]!
    groupMenu.props.onChange('model')
    tree = render()
    assert.deepEqual(modelNames(tree), ['deepseek-v4.1-flash'])
    const tooltip = findAllElements(tree, element => element.props.role === 'tooltip')[0]!
    assert.equal(
      collectText(tooltip),
      `Matched 2\nfireworks / ${rawModel}\nopenrouter / ${rawModel}`,
      'identical raw model ids from multiple providers still keep their raw pairs',
    )
  } finally {
    restore()
  }
})
