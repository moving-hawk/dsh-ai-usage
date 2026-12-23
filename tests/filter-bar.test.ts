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
  'filter.tempRange': 'Temp range',
  'filter.drilldownBack': 'Back to previous view (Double-click chart)',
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
  'filter.startHour': 'Start hour',
  'filter.endHour': 'End hour',
  'filter.customRangeMissing': 'Select both a start date and an end date.',
  'filter.customRangeOrder': 'The start date must not be after the end date.',
  'filter.customRangeInvalid': 'Select valid start and end dates.',
  'chart.metricTokens': 'Token',
  'chart.metricCost': 'Cost',
  'chart.metricToggleAria': 'Current metric: {metric}. Click to switch.',
}

function t(key: string, params: Record<string, unknown> = {}): string {
  const template = MESSAGES[key] ?? key
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (
    name in params ? String(params[name]) : match
  ))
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

function setup(
  value: Record<string, unknown>,
  filterOverrides: Record<string, unknown> = {},
  extraProps: Record<string, unknown> = {},
) {
  const hooks = createHooks()
  const load = createLoader(hooks.react, createJsxRuntime())
  const { FilterBar } = load(path.join(projectRoot, 'src/client/components/FilterBar.tsx')).exports as {
    FilterBar: (props: unknown) => unknown
  }
  const changes: Record<string, unknown>[] = []
  const metricChanges: unknown[] = []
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
    metric: 'tokens',
    onMetricChange: (metric: unknown) => { metricChanges.push(metric) },
    t,
    ...extraProps,
  }
  return { render: () => hooks.render(FilterBar, props), changes, metricChanges, hooks }
}

function menus(tree: unknown): JsxElement[] {
  return findAllElements(tree, element => typeof element.type === 'function' && element.type.name === 'SelectMenu')
}

function dateInputs(tree: unknown): JsxElement[] {
  return findAllElements(tree, element => typeof element.type === 'function' && element.type.name === 'DateInput')
}

function clearButtonOf(tree: unknown): JsxElement | undefined {
  return findAllElements(tree, (element) => {
    const value = element.props.className
    return element.type === 'button'
      && typeof value === 'string'
      && value.split(/\s+/).includes('dsh-ai-usage-drilldownClear')
  })[0]
}

function byClass(node: unknown, className: string): JsxElement[] {
  return findAllElements(node, (element) => {
    const value = element.props.className
    return typeof value === 'string' && value.split(/\s+/).includes(className)
  })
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

test('the metric toggle is a single capsule that switches Token and Cost in place', () => {
  const tokens = setup(baseValue())
  let tree = tokens.render()
  const toggle = byClass(tree, 'dsh-ai-usage-metricToggle')[0]
  assert.ok(toggle, 'the metric toggle renders in the filter capsule row')
  assert.equal(toggle!.type, 'button')
  assert.equal(toggle!.props.type, 'button')
  assert.equal(collectText(toggle!), 'Token')
  assert.equal(toggle!.props['aria-label'], 'Current metric: Token. Click to switch.')
  const icon = byClass(toggle!, 'dsh-ai-usage-metricToggleIcon')[0]
  assert.ok(icon, 'the capsule carries a lightweight switch icon')
  assert.equal(icon!.type, 'svg')
  assert.equal(icon!.props['aria-hidden'], 'true')
  assert.equal(findAllElements(toggle!, element => element.type === 'path').length, 2)
  assert.equal(byClass(tree, 'dsh-ai-usage-filterTabs').length, 0,
    'the old segmented control is gone')
  assert.equal(menus(tree).length, 5, 'the metric toggle adds no extra dropdown')
  const filtersRow = byClass(tree, 'dsh-ai-usage-filters')[0]!
  assert.equal(byClass(filtersRow, 'dsh-ai-usage-metricToggle').length, 1)
  toggle!.props.onClick()
  assert.deepEqual(tokens.metricChanges, ['cost'])

  const cost = setup(baseValue(), {}, { metric: 'cost' })
  tree = cost.render()
  const costToggle = byClass(tree, 'dsh-ai-usage-metricToggle')[0]!
  assert.equal(collectText(costToggle), 'Cost')
  assert.equal(costToggle.props['aria-label'], 'Current metric: Cost. Click to switch.')
  costToggle.props.onClick()
  assert.deepEqual(cost.metricChanges, ['tokens'])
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

test('selecting all uses daily granularity and selecting custom reveals date pickers in the same wrapping filter row', () => {
  const { render, changes } = setup(baseValue())
  const tree = render()
  menus(tree)[0]!.props.onChange('all')
  assert.deepEqual(changes.at(-1), baseValue({ range: 'all', granularity: 'day' }))
  menus(tree)[0]!.props.onChange('custom')
  assert.deepEqual(changes.at(-1), baseValue({ range: 'custom', granularity: 'day' }))

  const custom = setup(baseValue({ range: 'custom', startDate: '', endDate: '2025-01-07' }))
  const customTree = custom.render()
  assert.equal((customTree as JsxElement).type, 'div')
  assert.equal((customTree as JsxElement).props.className, 'dsh-ai-usage-filters',
    'FilterBar returns one wrapping row container')
  assert.equal(byClass(customTree, 'dsh-ai-usage-filters').length, 1)
  const inputs = dateInputs(customTree)
  assert.equal(inputs.length, 2)
  assert.deepEqual(inputs.map(input => input.props.ariaLabel), ['Start date', 'End date'])
  assert.deepEqual(inputs.map(input => input.props.value), ['', '2025-01-07'])
  assert.deepEqual(inputs.map(input => input.props.invalid), [true, true])
  const metricToggle = byClass(customTree, 'dsh-ai-usage-metricToggle')[0]!
  const dateRow = byClass(customTree, 'dsh-ai-usage-customRangeRow')[0]!
  const all = findAllElements(customTree, () => true)
  assert.ok(all.indexOf(metricToggle) < all.indexOf(dateRow),
    'the custom date group follows the metric toggle inside the same row')
  assert.equal(byClass(customTree, 'dsh-ai-usage-customRange').length, 1)
  assert.equal(dateInputs(dateRow).length, 2, 'the date inputs live inside the date group')
  const hint = findAllElements(customTree, element => element.props.role === 'alert')[0]
  assert.ok(hint)
  assert.equal(collectText(hint!), 'Select both a start date and an end date.')
  assert.equal(byClass(customTree, 'dsh-ai-usage-filterHint').length, 1)
  assert.equal(byClass(dateRow, 'dsh-ai-usage-filterHint').length, 0,
    'the validation hint spans the filter row after the date group')
})

test('numeric date inputs stay visible during temp ranges and promote edits to formal custom', () => {
  const { render, changes } = setup(baseValue({ range: 'custom' }))
  let tree = render()
  const inputs = dateInputs(tree)
  assert.equal(inputs.length, 2)
  inputs[0]!.props.onChange('2025-02-03')
  assert.deepEqual(changes.at(-1), baseValue({ range: 'custom', startDate: '2025-02-03' }))
  inputs[1]!.props.onChange('2025-02-09')
  assert.deepEqual(changes.at(-1), baseValue({ range: 'custom', endDate: '2025-02-09' }))

  // Temporary drill-down/zoom views keep the date/time input row visible and
  // promote any manual edit into a formal custom range.
  const zoomed = setup(
    baseValue({
      range: '24h',
      granularity: 'hour',
      startDate: '2026-12-19 08:00',
      endDate: '2026-12-19 14:00',
    }),
    {},
    { drilldownDate: '08:00~14:00', onClearDrilldown: () => {} },
  )
  tree = zoomed.render()
  const zoomedInputs = dateInputs(tree)
  assert.equal(zoomedInputs.length, 2)
  assert.equal(byClass(tree, 'dsh-ai-usage-customRangeRow').length, 1)
  assert.equal(byClass(tree, 'dsh-ai-usage-drilldownRange').length, 1)
  assert.equal(menus(tree)[0]!.props.displayValue, 'Temp range')
  assert.deepEqual(zoomedInputs.map(input => input.props.granularity), ['hour', 'hour'])
  assert.deepEqual(zoomedInputs.map(input => input.props.value), ['2026-12-19 08:00', '2026-12-19 14:00'])
  zoomedInputs[0]!.props.onChange('2026-12-19 06:00')
  assert.equal(zoomed.changes.at(-1)!.range, 'custom')
  assert.equal(zoomed.changes.at(-1)!.startDate, '2026-12-19 06:00')

  // Switching granularity in custom mode appends/strips hours automatically.
  menus(tree)[1]!.props.onChange('day')
  assert.equal(zoomed.changes.at(-1)!.granularity, 'day')
  assert.equal(zoomed.changes.at(-1)!.startDate, '2026-12-19')
  assert.equal(zoomed.changes.at(-1)!.endDate, '2026-12-19')

  const customDaily = setup(baseValue({ range: 'custom', granularity: 'day', startDate: '2026-12-17', endDate: '2026-12-23' }))
  menus(customDaily.render())[1]!.props.onChange('hour')
  assert.equal(customDaily.changes.at(-1)!.granularity, 'hour')
  assert.equal(customDaily.changes.at(-1)!.startDate, '2026-12-17 00:00')
  assert.equal(customDaily.changes.at(-1)!.endDate, '2026-12-23 23:00')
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

test('drilldown capsule shows the date with a clear button that does not open the menu', () => {
  const cleared: number[] = []
  const { render } = setup(
    baseValue({
      range: 'custom',
      granularity: 'hour',
      startDate: '2026-12-20',
      endDate: '2026-12-20',
    }),
    {},
    { drilldownDate: '2026-12-20', onClearDrilldown: () => { cleared.push(1) } },
  )
  let tree = render()

  const capsule = findAllElements(tree, element => element.props.className === 'dsh-ai-usage-drilldownRange')[0]
  assert.ok(capsule, 'the range control sits in a drilldown capsule')
  const rangeMenu = menus(tree)[0]!
  assert.equal(rangeMenu.props.displayValue, 'Temp range', 'the capsule shows the fixed temp range label')
  assert.equal(rangeMenu.props.hideCaret, true, 'the drilled capsule hides the dropdown caret')
  assert.equal((rangeMenu.props.options as Array<{ label: string }>).length, 5,
    'the range menu stays available inside the capsule')

  const clear = clearButtonOf(tree)
  assert.ok(clear, 'the capsule carries a clear button')
  assert.equal(clear!.type, 'button')
  assert.equal(collectText(clear!), '×')
  assert.equal(clear!.props['aria-label'], 'Back to previous view (Double-click chart)')
  assert.equal(clear!.props.title, undefined, 'the clear button no longer uses a native title')
  assert.equal(clear!.props.disabled, undefined, 'the clear button stays keyboard focusable')
  const tooltip = findAllElements(tree, element => element.props.role === 'tooltip')[0]
  assert.ok(tooltip, 'the clear button is wrapped in a HintBubble')
  assert.equal(collectText(tooltip!), 'Back to previous view (Double-click chart)')
  assert.equal(clear!.props['aria-describedby'], tooltip!.props.id)
  assert.ok(byClass(tree, 'dsh-ai-usage-capsuleClearHint').length === 1)
  assert.ok(byClass(tree, 'dsh-ai-usage-capsuleClearBubble').length === 1)

  // No button may be nested inside another button.
  for (const button of findAllElements(tree, element => element.type === 'button')) {
    assert.equal(findAllElements(button.props.children, element => element.type === 'button').length, 0)
  }

  let stopped = 0
  clear!.props.onClick({ stopPropagation: () => { stopped += 1 } })
  assert.equal(stopped, 1, 'the clear click does not reach the capsule trigger')
  assert.equal(cleared.length, 1)
  tree = render()
  assert.deepEqual(menus(tree).map(menu => menu.props.open), [false, false, false, false, false],
    'clearing never opens the range dropdown')

  // Render the real SelectMenu with the drilldown props: the trigger shows only
  // the date (no caret) and clicking it still opens the range dropdown.
  const rangeHooks = createHooks()
  const rangeLoad = createLoader(rangeHooks.react, createJsxRuntime())
  const { SelectMenu } = rangeLoad(path.join(projectRoot, 'src/client/components/SelectMenu.tsx')).exports as {
    SelectMenu: (props: unknown) => unknown
  }
  const rangeTree = rangeHooks.render(SelectMenu, rangeMenu.props)
  const rangeTrigger = findAllElements(rangeTree, element => element.type === 'button'
    && typeof element.props.className === 'string'
    && element.props.className.split(/\s+/).includes('dsh-ai-usage-selectTrigger'))[0]
  assert.ok(rangeTrigger)
  assert.equal(collectText(rangeTrigger!), 'Temp range')
  assert.equal(findAllElements(rangeTrigger!, element => element.props.className === 'dsh-ai-usage-selectCaret').length, 0,
    'the trigger renders the date only, without the dropdown caret')
  assert.equal(findAllElements(rangeTree, element => element.props.className === 'dsh-ai-usage-selectCaret').length, 0)

  rangeTrigger!.props.onClick()
  tree = render()
  assert.equal(menus(tree)[0]!.props.open, true, 'clicking the date still opens the range dropdown')
  const openRangeTree = rangeHooks.render(SelectMenu, { ...rangeMenu.props, open: true })
  assert.equal(findAllElements(openRangeTree, element => element.props.role === 'option').length, 5)
})

test('without an active drilldown the range control is a plain menu without a clear button', () => {
  const plain = setup(baseValue())
  let tree = plain.render()
  assert.equal(menus(tree)[0]!.props.displayValue, undefined)
  assert.equal(menus(tree)[0]!.props.hideCaret, false)
  assert.equal(clearButtonOf(tree), undefined)
  assert.equal(findAllElements(tree, element => element.props.className === 'dsh-ai-usage-drilldownRange').length, 0)

  const nullDate = setup(baseValue(), {}, { drilldownDate: null, onClearDrilldown: () => {} })
  tree = nullDate.render()
  assert.equal(menus(tree)[0]!.props.displayValue, undefined)
  assert.equal(clearButtonOf(tree), undefined)

  const missingHandler = setup(baseValue(), {}, { drilldownDate: '2026-12-20' })
  tree = missingHandler.render()
  assert.equal(menus(tree)[0]!.props.displayValue, undefined)
  assert.equal(clearButtonOf(tree), undefined)
})
