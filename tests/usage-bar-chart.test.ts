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
  'chart.ariaLabel': 'Usage bar chart',
  'chart.slotAria': 'Usage at {time}',
  'chart.allFree': 'Estimated cost for this period: $0.00',
  'chart.empty': 'No usage in this range.',
  'chart.noPricing': 'No pricing available',
  'summary.knownOnly': 'Known prices only',
}

function t(key: string, params: Record<string, unknown> = {}): string {
  const template = MESSAGES[key] ?? key
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (
    name in params ? String(params[name]) : match
  ))
}

function makePoint(index: number, totalTokens: number, costUsd: number) {
  return {
    bucketMs: 1_700_000_000_000 + index * 3_600_000,
    inputTokens: totalTokens,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 1,
    totalTokens,
    costUsd,
  }
}

function byClass(node: unknown, className: string): JsxElement[] {
  return findAllElements(node, (element) => {
    const value = element.props.className
    return typeof value === 'string' && value.split(/\s+/).includes(className)
  })
}

function setup(series: unknown[], overrides: Record<string, unknown> = {}) {
  const hooks = createHooks()
  const load = createLoader(hooks.react, createJsxRuntime())
  const { UsageBarChart } = load(path.join(projectRoot, 'src/client/components/UsageBarChart.tsx')).exports as {
    UsageBarChart: (props: unknown) => unknown
  }
  const metricChanges: unknown[] = []
  const props = {
    series,
    granularity: 'hour',
    metric: 'tokens',
    onMetricChange: (metric: unknown) => { metricChanges.push(metric) },
    costCoverage: 'full',
    t,
    ...overrides,
  }
  return {
    hooks,
    UsageBarChart,
    props,
    metricChanges,
    render: () => hooks.render(UsageBarChart, props),
  }
}

test('single bucket renders one full-slot bar, focus shows the detail tooltip, and metric is controlled', () => {
  const { render, props, metricChanges } = setup([makePoint(0, 100, 2)])
  const tree = render()

  const svg = findAllElements(tree, element => element.type === 'svg')[0]
  assert.ok(svg)
  assert.equal(svg.props.role, 'group')
  assert.equal(svg.props['aria-label'], 'Usage bar chart')
  assert.equal(findAllElements(tree, element => element.type === 'path').length, 0)
  assert.equal(findAllElements(tree, element => element.type === 'circle').length, 0)

  const bars = byClass(tree, 'dsh-ai-usage-bar')
  assert.equal(bars.length, 1)
  assert.equal(bars[0]!.props.x, 366)
  assert.equal(bars[0]!.props.width, 36)
  assert.equal(bars[0]!.props.y, 16)
  assert.equal(bars[0]!.props.height, 216)
  assert.equal(bars[0]!.props.className, 'dsh-ai-usage-bar')

  const slots = byClass(tree, 'dsh-ai-usage-barSlot')
  assert.equal(slots.length, 1)
  assert.equal(slots[0]!.props.x, 64)
  assert.equal(slots[0]!.props.width, 640)
  assert.equal(slots[0]!.props.height, 216)
  assert.equal(slots[0]!.props.tabIndex, 0)
  assert.equal(slots[0]!.props.role, 'img')
  assert.match(String(slots[0]!.props['aria-label']), /^Usage at /)
  assert.equal(byClass(tree, 'dsh-ai-usage-barBaseline').length, 1)
  assert.equal(byClass(tree, 'dsh-ai-usage-tooltip').length, 0)
  assert.equal(findAllElements(tree, element => element.type === 'h2').length, 0)
  const chartText = collectText(tree)
  assert.doesNotMatch(chartText, /chart\.title/)
  assert.match(chartText, /chart\.tokens/)
  assert.match(chartText, /chart\.cost/)

  slots[0]!.props.onFocus()
  const focusedTree = render()
  const activeBars = byClass(focusedTree, 'dsh-ai-usage-bar')
  assert.equal(activeBars.length, 1)
  assert.match(String(activeBars[0]!.props.className), /dsh-ai-usage-barActive/)
  const tooltip = byClass(focusedTree, 'dsh-ai-usage-tooltip')[0]
  assert.ok(tooltip)
  assert.equal(tooltip.props.role, 'tooltip')
  assert.equal(tooltip.props.id, 'dsh-ai-usage-bar-tooltip')
  const text = collectText(tooltip)
  assert.match(text, /100/)
  assert.match(text, /\$2\.00/)

  byClass(focusedTree, 'dsh-ai-usage-barSlot')[0]!.props.onBlur()
  const blurredTree = render()
  assert.equal(byClass(blurredTree, 'dsh-ai-usage-tooltip').length, 0)
  assert.equal(byClass(blurredTree, 'dsh-ai-usage-barActive').length, 0)

  byClass(blurredTree, 'dsh-ai-usage-barSlot')[0]!.props.onPointerEnter()
  assert.equal(byClass(render(), 'dsh-ai-usage-tooltip').length, 1)

  const buttons = findAllElements(tree, element => element.type === 'button')
  const costButton = buttons.find(button => button.props.children === 'chart.cost')
  assert.ok(costButton)
  costButton.props.onClick()
  assert.deepEqual(metricChanges, ['cost'])
  assert.equal(props.metric, 'tokens')
})

test('dense buckets keep 72% equal-width non-overlapping slots and sparse x labels', () => {
  const count = 720
  const series = Array.from({ length: count }, (_, index) => makePoint(index, 100, 1))
  const { render } = setup(series)
  const tree = render()

  const bars = byClass(tree, 'dsh-ai-usage-bar')
  assert.equal(bars.length, count)
  const plotWidth = 640
  const slotWidth = plotWidth / count
  const expectedBarWidth = Math.min(36, slotWidth * 0.72)
  assert.ok(expectedBarWidth < 1)

  for (let index = 0; index < count; index += 1) {
    const bar = bars[index]!
    assert.ok(Math.abs(Number(bar.props.width) - expectedBarWidth) < 1e-9)
    const slotLeft = 64 + index * slotWidth
    const left = Number(bar.props.x)
    const right = left + Number(bar.props.width)
    assert.ok(left >= slotLeft - 1e-9)
    assert.ok(right <= slotLeft + slotWidth + 1e-9)
    if (index > 0) {
      const previous = bars[index - 1]!
      const previousRight = Number(previous.props.x) + Number(previous.props.width)
      assert.ok(left > previousRight, `bars ${index - 1} and ${index} overlap`)
    }
  }
  const slots = byClass(tree, 'dsh-ai-usage-barSlot')
  assert.equal(slots.length, count)
  const tabbable = slots.filter(slot => slot.props.tabIndex === 0)
  assert.equal(tabbable.length, 1)
  assert.equal(slots[0]!.props.tabIndex, 0)
  assert.equal(slots.filter(slot => slot.props.tabIndex === -1).length, count - 1)

  const xLabels = findAllElements(tree, element => element.type === 'text' && element.props.y === 252)
  assert.ok(xLabels.length > 0)
  assert.ok(xLabels.length <= Math.floor(plotWidth / 90))
})

test('roving tabindex moves one tabbable slot with arrows, Home, and End', () => {
  const series = Array.from({ length: 5 }, (_, index) => makePoint(index, 100, 1))
  const { render } = setup(series)
  let tree = render()
  let slots = byClass(tree, 'dsh-ai-usage-barSlot')
  assert.deepEqual(slots.map(slot => slot.props.tabIndex), [0, -1, -1, -1, -1])

  slots[0]!.props.onFocus()
  tree = render()
  slots = byClass(tree, 'dsh-ai-usage-barSlot')

  let prevented = 0
  const key = (name: string) => ({ key: name, preventDefault() { prevented += 1 } })
  slots[0]!.props.onKeyDown(key('ArrowRight'))
  tree = render()
  slots = byClass(tree, 'dsh-ai-usage-barSlot')
  assert.deepEqual(slots.map(slot => slot.props.tabIndex), [-1, 0, -1, -1, -1])
  assert.equal(prevented, 1)
  assert.equal(byClass(tree, 'dsh-ai-usage-tooltip').length, 1)

  slots[1]!.props.onKeyDown(key('End'))
  tree = render()
  slots = byClass(tree, 'dsh-ai-usage-barSlot')
  assert.deepEqual(slots.map(slot => slot.props.tabIndex), [-1, -1, -1, -1, 0])

  slots[4]!.props.onKeyDown(key('Home'))
  tree = render()
  slots = byClass(tree, 'dsh-ai-usage-barSlot')
  assert.deepEqual(slots.map(slot => slot.props.tabIndex), [0, -1, -1, -1, -1])

  slots[0]!.props.onKeyDown(key('ArrowLeft'))
  tree = render()
  slots = byClass(tree, 'dsh-ai-usage-barSlot')
  assert.deepEqual(slots.map(slot => slot.props.tabIndex), [0, -1, -1, -1, -1])
  assert.equal(prevented, 4)
})

test('hover A then keyboard right to B clears stale hover and keeps highlight, tooltip, and aria-describedby on B', () => {
  const { render } = setup([
    makePoint(0, 111, 1),
    makePoint(1, 222, 2),
    makePoint(2, 333, 3),
  ])
  const activeBarIndex = (tree: unknown): number => {
    const bars = byClass(tree, 'dsh-ai-usage-bar')
    return bars.findIndex(bar => String(bar.props.className).includes('dsh-ai-usage-barActive'))
  }
  const describedSlots = (tree: unknown): number[] => {
    const slots = byClass(tree, 'dsh-ai-usage-barSlot')
    return slots
      .map((slot, index) => slot.props['aria-describedby'] === 'dsh-ai-usage-bar-tooltip' ? index : -1)
      .filter(index => index >= 0)
  }

  let tree = render()
  let slots = byClass(tree, 'dsh-ai-usage-barSlot')
  slots[0]!.props.onPointerEnter()
  tree = render()
  assert.equal(activeBarIndex(tree), 0)
  assert.match(collectText(byClass(tree, 'dsh-ai-usage-tooltip')[0]), /111/)
  assert.deepEqual(describedSlots(tree), [0])

  // Focus the hovered slot, then move keyboard focus right to slot B.
  slots = byClass(tree, 'dsh-ai-usage-barSlot')
  slots[0]!.props.onFocus()
  tree = render()
  slots = byClass(tree, 'dsh-ai-usage-barSlot')
  slots[0]!.props.onKeyDown({ key: 'ArrowRight', preventDefault() {} })
  tree = render()
  slots = byClass(tree, 'dsh-ai-usage-barSlot')
  assert.equal(slots[1]!.props.tabIndex, 0)
  assert.equal(slots[0]!.props.tabIndex, -1)
  assert.equal(activeBarIndex(tree), 1)
  const tooltipB = byClass(tree, 'dsh-ai-usage-tooltip')[0]
  assert.ok(tooltipB)
  const textB = collectText(tooltipB)
  assert.match(textB, /222/)
  assert.match(textB, /\$2\.00/)
  assert.doesNotMatch(textB, /111/)
  assert.deepEqual(describedSlots(tree), [1])

  // Moving the pointer after keyboard navigation restores hover selection.
  slots[2]!.props.onPointerMove()
  tree = render()
  assert.equal(activeBarIndex(tree), 2)
  assert.match(collectText(byClass(tree, 'dsh-ai-usage-tooltip')[0]), /333/)
  assert.deepEqual(describedSlots(tree), [2])

  // Focusing another slot clears the stale hover and returns all indicators to the focused slot.
  slots = byClass(tree, 'dsh-ai-usage-barSlot')
  slots[1]!.props.onFocus()
  tree = render()
  assert.equal(activeBarIndex(tree), 1)
  assert.match(collectText(byClass(tree, 'dsh-ai-usage-tooltip')[0]), /222/)
  assert.deepEqual(describedSlots(tree), [1])
  assert.equal(byClass(tree, 'dsh-ai-usage-barSlot')[1]!.props.tabIndex, 0)
})

test('all-zero cost plots a zero baseline with the zero-cost note, not empty or inflated bars', () => {
  const series = Array.from({ length: 24 }, (_, index) => makePoint(index, 100, 0))
  const { render, hooks, UsageBarChart, props } = setup(series, { metric: 'cost' })
  const tree = render()

  assert.equal(byClass(tree, 'dsh-ai-usage-bar').length, 0)
  assert.equal(byClass(tree, 'dsh-ai-usage-barBaseline').length, 1)
  assert.equal(byClass(tree, 'dsh-ai-usage-barChartEmpty').length, 0)
  const notes = byClass(tree, 'dsh-ai-usage-barChartNote')
  assert.equal(notes.length, 1)
  assert.equal(collectText(notes[0]), 'Estimated cost for this period: $0.00')
  const texts = findAllElements(tree, element => element.type === 'text')
  assert.ok(texts.some(element => collectText(element) === '$0'))

  const slots = byClass(tree, 'dsh-ai-usage-barSlot')
  assert.equal(slots.length, 24)
  slots[0]!.props.onFocus()
  const focused = hooks.render(UsageBarChart, props)
  const tooltip = byClass(focused, 'dsh-ai-usage-tooltip')[0]
  assert.ok(tooltip)
  assert.match(collectText(tooltip), /\$0\.00/)

  const empty = setup(Array.from({ length: 24 }, (_, index) => makePoint(index, 0, 0)), {
    metric: 'cost',
    costCoverage: 'empty',
  })
  const emptyTree = empty.render()
  const emptyNode = byClass(emptyTree, 'dsh-ai-usage-barChartEmpty')[0]
  assert.ok(emptyNode)
  assert.equal(collectText(emptyNode), 'No usage in this range.')
  assert.equal(byClass(emptyTree, 'dsh-ai-usage-barChartSvg').length, 0)
})

test('tiny non-zero bars get the 1px minimum while zero buckets are not inflated', () => {
  const series = [
    makePoint(0, 100, 100),
    makePoint(1, 100, 0.000001),
    makePoint(2, 100, 0),
  ]
  const { render } = setup(series, { metric: 'cost' })
  const tree = render()
  const bars = byClass(tree, 'dsh-ai-usage-bar')
  assert.equal(bars.length, 2)
  assert.equal(bars[0]!.props.height, 216)
  assert.equal(bars[1]!.props.height, 1)
  assert.equal(bars[1]!.props.y, 231)
})
