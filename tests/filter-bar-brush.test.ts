import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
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
  'filter.drilldownBack': 'Back to previous view (Esc / Backspace)',
  'filter.brushClear': 'Clear brush selection (Esc / Backspace)',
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

function setup(value: Record<string, unknown>, extraProps: Record<string, unknown> = {}) {
  const hooks = createHooks()
  const load = createLoader(hooks.react, createJsxRuntime())
  const { FilterBar } = load(path.join(projectRoot, 'src/client/components/FilterBar.tsx')).exports as {
    FilterBar: (props: unknown) => unknown
  }
  const props = {
    value,
    filters: {
      providers: [],
      models: [],
      modelsByProvider: {},
      workdirs: [],
    },
    onChange: () => {},
    t,
    ...extraProps,
  }
  return { render: () => hooks.render(FilterBar, props), hooks }
}

function menus(tree: unknown): JsxElement[] {
  return findAllElements(tree, element => typeof element.type === 'function' && element.type.name === 'SelectMenu')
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

test('an active brush turns the range control into a prefixed capsule for every range preset', () => {
  const cases: Array<[string, string]> = [
    ['24h', '<24h'],
    ['7d', '<7d'],
    ['30d', '<30d'],
    ['all', '<All'],
    ['custom', '<Custom'],
  ]
  for (const [range, expected] of cases) {
    const cleared: number[] = []
    const drillCleared: number[] = []
    const { render, hooks } = setup(baseValue({ range }), {
      brushActive: true,
      onClearBrush: () => { cleared.push(1) },
      onClearDrilldown: () => { drillCleared.push(1) },
    })
    const tree = render()
    const capsule = findAllElements(tree, element => element.props.className === 'dsh-ai-usage-drilldownRange')[0]
    assert.ok(capsule, `${range} shows the range capsule`)
    const rangeMenu = menus(tree)[0]!
    assert.equal(rangeMenu.props.displayValue, expected, `${range} label`)
    assert.equal(rangeMenu.props.hideCaret, true)
    const clear = clearButtonOf(tree)
    assert.ok(clear)
    assert.equal(collectText(clear!), '×')
    assert.equal(clear!.props['aria-label'], 'Clear brush selection (Esc / Backspace)')
    assert.equal(clear!.props.title, undefined, 'the clear button no longer uses a native title')
    const tooltip = findAllElements(tree, element => element.props.role === 'tooltip')[0]
    assert.ok(tooltip, 'the clear button is wrapped in a HintBubble')
    assert.equal(collectText(tooltip!), 'Clear brush selection (Esc / Backspace)')
    assert.equal(clear!.props['aria-describedby'], tooltip!.props.id)
    assert.ok(byClass(tree, 'dsh-ai-usage-capsuleClearHint').length === 1)
    let stopped = 0
    clear!.props.onClick({ stopPropagation: () => { stopped += 1 } })
    assert.equal(stopped, 1)
    assert.deepEqual(cleared, [1])
    assert.deepEqual(drillCleared, [], 'clearing the brush must not clear a drill-down on the same click')
    hooks.dispose()
  }
})

test('inside a drill-down the brush capsule shows the date prefixed and its × clears only the brush first', () => {
  const cleared: number[] = []
  const drillCleared: number[] = []
  const value = baseValue({
    range: 'custom',
    granularity: 'hour',
    startDate: '2026-12-20',
    endDate: '2026-12-20',
  })
  const brushed = setup(value, {
    drilldownDate: '2026-12-20',
    onClearDrilldown: () => { drillCleared.push(1) },
    brushActive: true,
    onClearBrush: () => { cleared.push(1) },
  })
  let tree = brushed.render()
  assert.equal(menus(tree)[0]!.props.displayValue, '<2026-12-20')
  assert.equal(menus(tree)[0]!.props.hideCaret, true)
  let clear = clearButtonOf(tree)!
  assert.equal(clear.props['aria-label'], 'Clear brush selection (Esc / Backspace)')
  clear.props.onClick({ stopPropagation: () => {} })
  assert.deepEqual(cleared, [1])
  assert.equal(drillCleared.length, 0, 'the first × clears the brush, not the drill-down')

  // After the brush is cleared only the drill-down capsule (date, no prefix) remains.
  const drillOnly = setup(value, {
    drilldownDate: '2026-12-20',
    onClearDrilldown: () => { drillCleared.push(1) },
    brushActive: false,
    onClearBrush: () => { cleared.push(1) },
  })
  tree = drillOnly.render()
  assert.equal(menus(tree)[0]!.props.displayValue, '2026-12-20')
  clear = clearButtonOf(tree)!
  assert.equal(clear.props['aria-label'], 'Back to previous view (Esc / Backspace)')
  clear.props.onClick({ stopPropagation: () => {} })
  assert.deepEqual(drillCleared, [1])
  brushed.hooks.dispose()
  drillOnly.hooks.dispose()
})

test('brushActive without a matching clear handler leaves the plain range menu', () => {
  const plain = setup(baseValue(), { brushActive: true })
  let tree = plain.render()
  assert.equal(menus(tree)[0]!.props.displayValue, undefined)
  assert.equal(menus(tree)[0]!.props.hideCaret, false)
  assert.equal(clearButtonOf(tree), undefined)

  const inactive = setup(baseValue(), { brushActive: false, onClearBrush: () => {} })
  tree = inactive.render()
  assert.equal(menus(tree)[0]!.props.displayValue, undefined)
  assert.equal(clearButtonOf(tree), undefined)
  plain.hooks.dispose()
  inactive.hooks.dispose()
})

test('locale files carry the brush-clear copy in both languages', () => {
  const zh = JSON.parse(fs.readFileSync(path.join(projectRoot, 'locale/zh.json'), 'utf8')) as {
    filter: { brushClear: string; drilldownBack: string }
  }
  const en = JSON.parse(fs.readFileSync(path.join(projectRoot, 'locale/en.json'), 'utf8')) as {
    filter: { brushClear: string; drilldownBack: string }
  }
  assert.equal(zh.filter.brushClear, '清除局部选中 (Esc / Backspace)')
  assert.equal(en.filter.brushClear, 'Clear brush selection (Esc / Backspace)')
  assert.equal(zh.filter.drilldownBack, '返回上一次视图 (Esc / Backspace)')
  assert.equal(en.filter.drilldownBack, 'Back to previous view (Esc / Backspace)')
})
