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
  'filter.workdirLabel': 'Workdir',
  'filter.workdirAll': 'All Workdirs',
  'filter.workdirUncategorized': 'Uncategorized',
  'filter.startDate': 'Start date',
  'filter.endDate': 'End date',
  'filter.customRangeMissing': 'Select both a start date and an end date.',
  'filter.customRangeOrder': 'The start date must not be after the end date.',
  'filter.customRangeInvalid': 'Select valid start and end dates.',
  'datePicker.monthLabel': '{month} {year}',
  'datePicker.monthNames': 'Jan,Feb,Mar,Apr,May,Jun,Jul,Aug,Sep,Oct,Nov,Dec',
  'datePicker.weekdays': 'Su,Mo,Tu,We,Th,Fr,Sa',
  'datePicker.placeholder': 'YYYY-MM-DD',
  'datePicker.previousMonth': 'Previous month',
  'datePicker.nextMonth': 'Next month',
  'datePicker.selectDate': 'Select {date}',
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
    workdir: '',
    ...overrides,
  }
}

function setup(value: Record<string, unknown>, filterOverrides: Record<string, unknown> = {}) {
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
      workdirs: [],
      ...filterOverrides,
    },
    onChange: (next: Record<string, unknown>) => { changes.push(next) },
    t,
  }
  return { render: () => hooks.render(FilterBar, props), changes, hooks }
}

function menus(tree: unknown): JsxElement[] {
  return findAllElements(tree, element => typeof element.type === 'function' && element.type.name === 'SelectMenu')
}

function datePickers(tree: unknown): JsxElement[] {
  return findAllElements(tree, element => typeof element.type === 'function' && element.type.name === 'DatePickerMenu')
}

test('filters use five custom dropdowns with all-history and custom options', () => {
  const { render } = setup(baseValue())
  const tree = render()
  assert.equal(findAllElements(tree, element => element.type === 'select').length, 0,
    'filters no longer use native selects')
  const controls = menus(tree)
  assert.equal(controls.length, 5)
  assert.deepEqual(controls.map(menu => menu.props.ariaLabel), [
    'Time range',
    'Granularity',
    'Provider',
    'Model',
    'Workdir',
  ])
  assert.deepEqual(controls.map(menu => menu.props.open), [false, false, false, false, false])
  const rangeOptions = controls[0]!.props.options as Array<{ value: string; label: string }>
  assert.deepEqual(rangeOptions.map(option => option.value), ['24h', '7d', '30d', 'all', 'custom'])
  assert.deepEqual(rangeOptions.map(option => option.label), ['24h', '7d', '30d', 'All', 'Custom'])
  const granularityOptions = controls[1]!.props.options as Array<{ value: string; label: string }>
  assert.deepEqual(granularityOptions.map(option => option.value), ['hour', 'day'])
  const providerOptions = controls[2]!.props.options as Array<{ value: string; label: string }>
  assert.deepEqual(providerOptions.map(option => option.value), ['', 'openai', 'anthropic'])
  assert.equal(providerOptions[0]!.label, 'All providers')
  const workdirOptions = controls[4]!.props.options as Array<{ value: string; label: string }>
  assert.deepEqual(workdirOptions, [{ value: '', label: 'All Workdirs' }])
  // Custom date inputs only appear while the custom range is selected.
  assert.equal(findAllElements(tree, element => element.type === 'input').length, 0)
})

test('only one filter menu can be open at a time', () => {
  const { render } = setup(baseValue())
  let tree = render()
  menus(tree)[0]!.props.onOpenChange(true)
  tree = render()
  assert.deepEqual(menus(tree).map(menu => menu.props.open), [true, false, false, false, false])
  menus(tree)[1]!.props.onOpenChange(true)
  tree = render()
  assert.deepEqual(menus(tree).map(menu => menu.props.open), [false, true, false, false, false])
  menus(tree)[1]!.props.onOpenChange(false)
  tree = render()
  assert.deepEqual(menus(tree).map(menu => menu.props.open), [false, false, false, false, false])
})

test('selecting all uses daily granularity and selecting custom reveals custom date pickers below', () => {
  const { render, changes } = setup(baseValue())
  const tree = render()
  menus(tree)[0]!.props.onChange('all')
  assert.deepEqual(changes.at(-1), baseValue({ range: 'all', granularity: 'day' }))
  menus(tree)[0]!.props.onChange('custom')
  assert.deepEqual(changes.at(-1), baseValue({ range: 'custom', granularity: 'day' }))

  const custom = setup(baseValue({ range: 'custom', startDate: '', endDate: '2025-01-07' }))
  const customTree = custom.render()
  assert.equal(findAllElements(customTree, element => element.type === 'input').length, 0,
    'custom dates no longer use native date inputs')
  const pickers = datePickers(customTree)
  assert.equal(pickers.length, 2)
  assert.deepEqual(pickers.map(picker => picker.props.ariaLabel), ['Start date', 'End date'])
  assert.deepEqual(pickers.map(picker => picker.props.value), ['', '2025-01-07'])
  assert.deepEqual(pickers.map(picker => picker.props.invalid), [true, true])
  assert.deepEqual(pickers.map(picker => picker.props.open), [false, false])
  const hint = findAllElements(customTree, element => element.props.role === 'alert')[0]
  assert.ok(hint)
  assert.equal(collectText(hint!), 'Select both a start date and an end date.')
})

test('date pickers update the custom range and stay mutually exclusive with the other dropdowns', () => {
  const { render, changes } = setup(baseValue({ range: 'custom' }))
  let tree = render()
  assert.deepEqual(datePickers(tree).map(picker => picker.props.open), [false, false])

  // Opening a date picker closes any open select menu.
  menus(tree)[0]!.props.onOpenChange(true)
  tree = render()
  assert.deepEqual(menus(tree).map(menu => menu.props.open), [true, false, false, false, false])
  datePickers(tree)[0]!.props.onOpenChange(true)
  tree = render()
  assert.deepEqual(menus(tree).map(menu => menu.props.open), [false, false, false, false, false])
  assert.deepEqual(datePickers(tree).map(picker => picker.props.open), [true, false])

  // The two date pickers close each other, and a select menu closes them too.
  datePickers(tree)[1]!.props.onOpenChange(true)
  tree = render()
  assert.deepEqual(datePickers(tree).map(picker => picker.props.open), [false, true])
  menus(tree)[2]!.props.onOpenChange(true)
  tree = render()
  assert.deepEqual(datePickers(tree).map(picker => picker.props.open), [false, false])
  assert.deepEqual(menus(tree).map(menu => menu.props.open), [false, false, true, false, false])
  datePickers(tree)[0]!.props.onOpenChange(true)
  tree = render()
  assert.deepEqual(menus(tree).map(menu => menu.props.open), [false, false, false, false, false])

  // Picking a day updates only that side of the custom range.
  datePickers(tree)[0]!.props.onChange('2025-02-03')
  assert.deepEqual(changes.at(-1), baseValue({ range: 'custom', startDate: '2025-02-03' }))
  datePickers(tree)[1]!.props.onChange('2025-02-09')
  assert.deepEqual(changes.at(-1), baseValue({ range: 'custom', endDate: '2025-02-09' }))
})

test('provider selection clears a model that is not available for that provider', () => {
  const { render, changes } = setup(baseValue({ model: 'claude-3' }))
  const tree = render()
  menus(tree)[2]!.props.onChange('openai')
  assert.deepEqual(changes.at(-1), baseValue({ provider: 'openai', model: '' }))
})

test('workdir menu shows basenames, disambiguates duplicate names, and localizes uncategorized', () => {
  const { render, changes } = setup(baseValue(), {
    workdirs: ['/a/app', '/b/app', '/repo/dsh-ai-usage', ''],
  })
  const tree = render()
  const workdirMenu = menus(tree)[4]!
  assert.equal(workdirMenu.props.ariaLabel, 'Workdir')
  assert.equal(workdirMenu.props.value, '')
  assert.deepEqual(workdirMenu.props.options, [
    { value: '', label: 'All Workdirs' },
    { value: '/a/app', label: 'a/app', title: '/a/app' },
    { value: '/b/app', label: 'b/app', title: '/b/app' },
    { value: '/repo/dsh-ai-usage', label: 'dsh-ai-usage', title: '/repo/dsh-ai-usage' },
    { value: '__uncategorized__', label: 'Uncategorized' },
  ])

  workdirMenu.props.onChange('/repo/dsh-ai-usage')
  assert.deepEqual(changes.at(-1), baseValue({ workdir: '/repo/dsh-ai-usage' }))
  menus(tree)[4]!.props.onChange('__uncategorized__')
  assert.deepEqual(changes.at(-1), baseValue({ workdir: '__uncategorized__' }))
})

test('workdir menu keeps a current selection missing from the new filter list', () => {
  const { render } = setup(baseValue({ workdir: '/repo/selected' }), {
    workdirs: ['/repo/other', ''],
  })
  const menu = menus(render())[4]!
  assert.deepEqual(menu.props.options, [
    { value: '', label: 'All Workdirs' },
    { value: '/repo/selected', label: 'selected', title: '/repo/selected' },
    { value: '/repo/other', label: 'other', title: '/repo/other' },
    { value: '__uncategorized__', label: 'Uncategorized' },
  ])

  const uncategorizedSelected = setup(
    baseValue({ workdir: '__uncategorized__' }),
    { workdirs: ['/repo/other'] },
  )
  const options = menus(uncategorizedSelected.render())[4]!.props.options as Array<{ value: string }>
  assert.equal(options.at(-1)?.value, '__uncategorized__')
})
