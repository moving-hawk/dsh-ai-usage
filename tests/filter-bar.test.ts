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

function selects(tree: unknown): JsxElement[] {
  return findAllElements(tree, element => element.type === 'select')
}

test('filters are four compact dropdowns with all-history and custom options', () => {
  const { render } = setup(baseValue())
  const tree = render()
  const controls = selects(tree)
  assert.equal(controls.length, 4)
  assert.deepEqual(controls.map(select => select.props['aria-label']), [
    'Time range',
    'Granularity',
    'Provider',
    'Model',
  ])
  const rangeOptions = findAllElements(controls[0]!, element => element.type === 'option')
  assert.deepEqual(rangeOptions.map(option => option.props.value), ['24h', '7d', '30d', 'all', 'custom'])
  assert.deepEqual(rangeOptions.map(option => collectText(option)), ['24h', '7d', '30d', 'All', 'Custom'])
  const granularityOptions = findAllElements(controls[1]!, element => element.type === 'option')
  assert.deepEqual(granularityOptions.map(option => option.props.value), ['hour', 'day'])
  // No tab/chip filter buttons remain in the filter bar.
  assert.equal(findAllElements(tree, element => element.type === 'button').length, 0)
  // Custom date inputs only appear while the custom range is selected.
  assert.equal(findAllElements(tree, element => element.type === 'input').length, 0)
})

test('selecting all uses daily granularity and selecting custom reveals date inputs below', () => {
  const { render, changes } = setup(baseValue())
  const tree = render()
  selects(tree)[0]!.props.onChange({ target: { value: 'all' } })
  assert.deepEqual(changes.at(-1), baseValue({ range: 'all', granularity: 'day' }))
  selects(tree)[0]!.props.onChange({ target: { value: 'custom' } })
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
  selects(tree)[2]!.props.onChange({ target: { value: 'openai' } })
  assert.deepEqual(changes.at(-1), baseValue({ provider: 'openai', model: '' }))
})
