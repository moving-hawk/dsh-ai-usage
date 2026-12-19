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
  'filter.rangeLabel': 'Time range',
  'filter.range.24h': '24h',
  'filter.range.7d': '7d',
  'filter.range.30d': '30d',
  'filter.range.all': 'All',
  'filter.range.custom': 'Custom',
  'filter.granularityLabel': 'Granularity',
  'filter.granularity.hour': 'Hourly',
  'filter.granularity.day': 'Daily',
  'filter.providerLabel': 'Provider',
  'filter.providerAll': 'All providers',
  'filter.modelLabel': 'Model',
  'filter.modelAll': 'All models',
  'filter.startDate': 'Start date',
  'filter.endDate': 'End date',
  'filter.customRangeMissing': 'Select both a start date and an end date.',
  'filter.customRangeOrder': 'The start date must not be after the end date.',
  'filter.customRangeInvalid': 'Select valid start and end dates.',
}

function t(key: string): string {
  return MESSAGES[key] ?? key
}

function baseValue(overrides: Record<string, unknown> = {}) {
  return {
    range: '24h',
    granularity: 'hour',
    startDate: '2025-01-01',
    endDate: '2025-01-07',
    provider: '',
    model: '',
    ...overrides,
  }
}

function setup(value: Record<string, unknown>) {
  const hooks = createHooks()
  const load = createLoader(hooks.react, createJsxRuntime())
  const { FilterBar } = load(path.join(projectRoot, 'src/client/components/FilterBar.tsx')).exports as {
    FilterBar: (props: unknown) => unknown
  }
  const changes: Record<string, unknown>[] = []
  const props = {
    value,
    filters: {
      providers: ['openai', 'anthropic'],
      models: ['gpt-4o', 'claude-3'],
      modelsByProvider: { openai: ['gpt-4o'], anthropic: ['claude-3'] },
    },
    onChange: (next: Record<string, unknown>) => { changes.push(next) },
    t,
  }
  return { render: () => hooks.render(FilterBar, props), changes, hooks }
}

function menus(tree: unknown): JsxElement[] {
  return findAllElements(tree, element => typeof element.type === 'function' && element.type.name === 'SelectMenu')
}

test('filters use four custom dropdowns with all-history and custom options', () => {
  const { render } = setup(baseValue())
  const tree = render()
  assert.equal(findAllElements(tree, element => element.type === 'select').length, 0,
    'filters no longer use native selects')
  const controls = menus(tree)
  assert.equal(controls.length, 4)
  assert.deepEqual(controls.map(menu => menu.props.ariaLabel), [
    'Time range',
    'Granularity',
    'Provider',
    'Model',
  ])
  assert.deepEqual(controls.map(menu => menu.props.open), [false, false, false, false])
  const rangeOptions = controls[0]!.props.options as Array<{ value: string; label: string }>
  assert.deepEqual(rangeOptions.map(option => option.value), ['24h', '7d', '30d', 'all', 'custom'])
  assert.deepEqual(rangeOptions.map(option => option.label), ['24h', '7d', '30d', 'All', 'Custom'])
  const granularityOptions = controls[1]!.props.options as Array<{ value: string; label: string }>
  assert.deepEqual(granularityOptions.map(option => option.value), ['hour', 'day'])
  const providerOptions = controls[2]!.props.options as Array<{ value: string; label: string }>
  assert.deepEqual(providerOptions.map(option => option.value), ['', 'openai', 'anthropic'])
  assert.equal(providerOptions[0]!.label, 'All providers')
  // Custom date inputs only appear while the custom range is selected.
  assert.equal(findAllElements(tree, element => element.type === 'input').length, 0)
})

test('only one filter menu can be open at a time', () => {
  const { render } = setup(baseValue())
  let tree = render()
  menus(tree)[0]!.props.onOpenChange(true)
  tree = render()
  assert.deepEqual(menus(tree).map(menu => menu.props.open), [true, false, false, false])
  menus(tree)[1]!.props.onOpenChange(true)
  tree = render()
  assert.deepEqual(menus(tree).map(menu => menu.props.open), [false, true, false, false])
  menus(tree)[1]!.props.onOpenChange(false)
  tree = render()
  assert.deepEqual(menus(tree).map(menu => menu.props.open), [false, false, false, false])
})

test('selecting all uses daily granularity and selecting custom reveals date inputs below', () => {
  const { render, changes } = setup(baseValue())
  const tree = render()
  menus(tree)[0]!.props.onChange('all')
  assert.deepEqual(changes.at(-1), baseValue({ range: 'all', granularity: 'day' }))
  menus(tree)[0]!.props.onChange('custom')
  assert.deepEqual(changes.at(-1), baseValue({ range: 'custom', granularity: 'day' }))

  const custom = setup(baseValue({ range: 'custom', startDate: '', endDate: '2025-01-07' }))
  const customTree = custom.render()
  const inputs = findAllElements(customTree, element => element.type === 'input')
  assert.equal(inputs.length, 2)
  assert.deepEqual(inputs.map(input => input.props['aria-label']), ['Start date', 'End date'])
  assert.deepEqual(inputs.map(input => input.props['aria-invalid']), [true, true])
  const hint = findAllElements(customTree, element => element.props.role === 'alert')[0]
  assert.ok(hint)
  assert.equal(collectText(hint!), 'Select both a start date and an end date.')
})

test('provider selection clears a model that is not available for that provider', () => {
  const { render, changes } = setup(baseValue({ model: 'claude-3' }))
  const tree = render()
  menus(tree)[2]!.props.onChange('openai')
  assert.deepEqual(changes.at(-1), baseValue({ provider: 'openai', model: '' }))
})
