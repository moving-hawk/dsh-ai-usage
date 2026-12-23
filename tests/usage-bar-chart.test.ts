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
import { installFakeBrowser } from './support/fake-browser.ts'
import { installFakeTimers } from './support/fake-timers.ts'
import { CHART_CSS } from '../src/client/chart-styles.ts'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))

const MESSAGES: Record<string, string> = {
  'chart.ariaLabel': 'Usage bar chart',
  'chart.slotAria': 'Usage at {time}',
  'chart.empty': 'No usage in this range.',
  'chart.noPricing': 'No cost data in this range.',
  'chart.tokens': 'Token',
  'chart.cost': 'Cost',
  'chart.other': 'Other',
  'chart.sources': 'Sources',
  'chart.legendItems': '{count} items',
  'chart.totalTokens': 'Total tokens',
  'chart.tooltipCost': 'Cost',
  'table.short.total': 'Total',
  'table.group.providerCount': '{count} providers',
  'table.group.modelCount': '{count} models',
  'summary.input': 'Input',
  'summary.output': 'Output',
  'summary.cacheRead': 'Cache read',
  'summary.cacheWrite': 'Cache write',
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

function makeSource(
  provider: string,
  model: string,
  totalTokens: number,
  costUsd: number,
  pricingStatus = 'matched',
  canonicalModel?: string,
) {
  return {
    provider,
    model,
    inputTokens: totalTokens,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: totalTokens > 0 ? 1 : 0,
    totalTokens,
    costUsd,
    pricingStatus,
    ...(canonicalModel === undefined ? {} : { canonicalModel }),
  }
}

function makeSourcePoint(index: number, sources: Array<ReturnType<typeof makeSource>>) {
  const totalTokens = sources.reduce((sum, source) => sum + source.totalTokens, 0)
  const costUsd = sources.reduce((sum, source) => sum + source.costUsd, 0)
  return { ...makePoint(index, totalTokens, costUsd), sources }
}

function byClass(node: unknown, className: string): JsxElement[] {
  return findAllElements(node, (element) => {
    const value = element.props.className
    return typeof value === 'string' && value.split(/\s+/).includes(className)
  })
}

function headerValues(tooltip: JsxElement): { main: string; sub: string } {
  const values = byClass(tooltip, 'dsh-ai-usage-tooltipHeaderValues')[0]!
  return {
    main: collectText(byClass(values, 'dsh-ai-usage-tooltipHeaderMain')[0]!),
    sub: collectText(byClass(values, 'dsh-ai-usage-tooltipHeaderSub')[0]!),
  }
}

function setup(series: unknown[], overrides: Record<string, unknown> = {}) {
  const hooks = createHooks()
  const load = createLoader(hooks.react, createJsxRuntime())
  const { UsageBarChart, TOOLTIP_HOVER_DELAY_MS } = load(path.join(projectRoot, 'src/client/components/UsageBarChart.tsx')).exports as {
    UsageBarChart: (props: unknown) => unknown
    TOOLTIP_HOVER_DELAY_MS: number
  }
  const props = {
    series,
    granularity: 'hour',
    metric: 'tokens',
    costCoverage: 'full',
    t,
    ...overrides,
  }
  return {
    hooks,
    UsageBarChart,
    TOOLTIP_HOVER_DELAY_MS,
    props,
    render: () => hooks.render(UsageBarChart, props),
  }
}

function slotHoverHit(slot: JsxElement): JsxElement {
  const hit = findAllElements(slot.props.children, (element) => {
    const value = element.props.className
    return typeof value === 'string' && value.split(/\s+/).includes('dsh-ai-usage-barHoverHit')
  })[0]
  assert.ok(hit, 'the slot renders a hover hit rect')
  return hit
}

function hoverHitAt(tree: unknown, index: number): JsxElement {
  return slotHoverHit(byClass(tree, 'dsh-ai-usage-barSlot')[index]!)
}

function hoverSlot(slot: JsxElement): void {
  const timers = installFakeTimers()
  try {
    slotHoverHit(slot).props.onPointerEnter()
    timers.tick(350)
  } finally {
    timers.restore()
  }
}

test('single bucket renders one full-slot bar, focus shows the detail tooltip, and the chart has no metric switch', () => {
  const { render } = setup([makePoint(0, 100, 2)])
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
  const slotAreas = byClass(tree, 'dsh-ai-usage-barSlotArea')
  assert.equal(slotAreas.length, 1)
  assert.equal(slotAreas[0]!.props.x, 64)
  assert.equal(slotAreas[0]!.props.width, 640)
  assert.equal(slotAreas[0]!.props.height, 216)
  assert.equal(slots[0]!.props.tabIndex, 0)
  assert.equal(slots[0]!.props.role, 'img')
  assert.match(String(slots[0]!.props['aria-label']), /^Usage at /)
  assert.equal(byClass(tree, 'dsh-ai-usage-barBaseline').length, 1)
  assert.equal(byClass(tree, 'dsh-ai-usage-tooltip').length, 0)
  assert.equal(findAllElements(tree, element => element.type === 'h2').length, 0)
  const chartText = collectText(tree)
  assert.doesNotMatch(chartText, /chart\.title/)
  assert.equal(findAllElements(tree, element => element.type === 'button').length, 0,
    'the metric toggle now lives in the FilterBar toolbar')
  assert.equal(byClass(tree, 'dsh-ai-usage-filterTabs').length, 0)
  assert.equal(byClass(tree, 'dsh-ai-usage-metricToggle').length, 0)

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

  hoverSlot(byClass(blurredTree, 'dsh-ai-usage-barSlot')[0]!)
  assert.equal(byClass(render(), 'dsh-ai-usage-tooltip').length, 1)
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

  // Dense slots cap the hover hit at the slot width so neighbours never overlap.
  const hits = byClass(tree, 'dsh-ai-usage-barHoverHit')
  assert.equal(hits.length, count)
  for (let index = 0; index < count; index += 1) {
    const hit = hits[index]!
    assert.ok(Math.abs(Number(hit.props.width) - slotWidth) < 1e-9)
    assert.ok(Math.abs(Number(hit.props.x) - (64 + index * slotWidth)) < 1e-9)
    assert.ok(Math.abs(Number(hit.props.height) - 216) < 1e-9)
  }

  const xLabels = findAllElements(tree, element => element.type === 'text' && element.props.y === 246)
  assert.ok(xLabels.length > 0)
  assert.ok(xLabels.length <= Math.floor(plotWidth / 90))
  assert.equal(findAllElements(xLabels[0]!, child => child.type === 'tspan').length, 2)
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
  hoverSlot(slots[0]!)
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
  const moveTimers = installFakeTimers()
  try {
    hoverHitAt(tree, 2).props.onPointerMove()
    moveTimers.tick(350)
  } finally {
    moveTimers.restore()
  }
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

test('all-zero cost plots a zero baseline without a redundant hint row or inflated bars', () => {
  const series = Array.from({ length: 24 }, (_, index) => makePoint(index, 100, 0))
  const { render, hooks, UsageBarChart, props } = setup(series, { metric: 'cost' })
  const tree = render()

  assert.equal(byClass(tree, 'dsh-ai-usage-bar').length, 0)
  assert.equal(byClass(tree, 'dsh-ai-usage-barBaseline').length, 1)
  assert.equal(byClass(tree, 'dsh-ai-usage-barChartEmpty').length, 0)
  assert.equal(byClass(tree, 'dsh-ai-usage-barChartNote').length, 0)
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

test('hover hit rects hug each non-zero bar, cap at bar width + 12, floor at 36px, and skip zero buckets', () => {
  const series = [
    makePoint(0, 1000, 1),
    makePoint(1, 500, 1),
    makePoint(2, 1, 1),
    makePoint(3, 0, 0),
  ]
  const { render } = setup(series, {
    granularity: 'day',
    onDayDoubleClick: () => {},
  })
  const tree = render()

  const slots = byClass(tree, 'dsh-ai-usage-barSlot')
  assert.equal(slots.length, 4)
  for (const slot of slots) {
    assert.equal(typeof slot.props.onPointerDown, 'function', 'the slot owns brush drag')
    assert.equal(typeof slot.props.onDoubleClick, 'function', 'the slot owns double-click drilldown')
    assert.equal(slot.props.onPointerEnter, undefined, 'hover no longer triggers on the wide slot')
    assert.equal(slot.props.onPointerMove, undefined)
    assert.equal(slot.props.onPointerLeave, undefined)
  }

  const bars = byClass(tree, 'dsh-ai-usage-bar')
  assert.equal(bars.length, 3)
  const hits = byClass(tree, 'dsh-ai-usage-barHoverHit')
  assert.equal(hits.length, 3, 'the zero-usage bucket renders no hover hit')
  assert.deepEqual(
    hits.map(hit => hit.type),
    ['rect', 'rect', 'rect'],
  )
  const hitInSlot = (slot: JsxElement): JsxElement[] =>
    findAllElements(slot.props.children, (element) => {
      const value = element.props.className
      return typeof value === 'string' && value.split(/\s+/).includes('dsh-ai-usage-barHoverHit')
    })
  assert.equal(hitInSlot(slots[3]!).length, 0)
  for (const hit of hits) {
    assert.equal(typeof hit.props.onPointerEnter, 'function')
    assert.equal(typeof hit.props.onPointerMove, 'function')
    assert.equal(typeof hit.props.onPointerLeave, 'function')
  }

  // Two buckets leave a 320px slot around a 36px bar: the hit stops at 36 + 12.
  const slotWidth = 640 / 4
  assert.equal(slotWidth, 160)
  const barWidth = 36
  for (const [index, hit] of hits.entries()) {
    assert.equal(hit.props.width, barWidth + 12)
    const bar = bars[index]!
    assert.equal(
      Number(hit.props.x) + Number(hit.props.width) / 2,
      Number(bar.props.x) + Number(bar.props.width) / 2,
      'the hover hit stays centered on its bar',
    )
  }

  // Full-height tall bar clamps to the plot height (216), a mid bar adds 8px,
  // and the 1px minimum bar gets the 36px comfortable floor.
  assert.equal(hits[0]!.props.height, 216)
  assert.equal(hits[0]!.props.y, 16)
  assert.equal(bars[1]!.props.height, 108)
  assert.equal(hits[1]!.props.height, 116)
  assert.equal(hits[1]!.props.y, 232 - 116)
  assert.equal(bars[2]!.props.height, 1)
  assert.equal(hits[2]!.props.height, 36)
  assert.equal(hits[2]!.props.y, 232 - 36)
  for (const hit of hits) {
    assert.equal(Number(hit.props.y) + Number(hit.props.height) <= 232, true)
  }
})

test('stacked bars color the range-wide top four sources, fold the rest into other, and show a compact short-name legend', () => {
  const sources = [
    makeSource('p1', 'vendor/model-a', 50, 1),
    makeSource('p2', 'vendor/model-b', 40, 1),
    makeSource('p3', 'vendor/model-c', 30, 1),
    makeSource('p4', 'vendor/model-d', 20, 1),
    makeSource('p5', 'vendor/model-e', 10, 1),
  ]
  const series = [makeSourcePoint(0, sources), makeSourcePoint(1, [sources[0]!, sources[1]!])]
  const { render } = setup(series)
  const tree = render()

  const segments = byClass(tree, 'dsh-ai-usage-barSegment')
  // Bucket 0 draws four top sources plus the folded other; bucket 1 draws only its two top sources.
  assert.equal(segments.length, 7)
  assert.ok(segments.some(segment => String(segment.props.className).includes('dsh-ai-usage-sourceOther')))
  const slotWidth = 640 / 2
  assert.equal(byClass(tree, 'dsh-ai-usage-bar')[0]!.props.x, 64 + (slotWidth - 36) / 2)

  const legend = byClass(tree, 'dsh-ai-usage-chartLegend')[0]
  assert.ok(legend)
  assert.equal(legend.props['aria-label'], 'Sources')
  const items = byClass(tree, 'dsh-ai-usage-chartLegendItem')
  assert.equal(items.length, 5)
  assert.deepEqual(
    items.map(item => collectText(byClass(item, 'dsh-ai-usage-chartLegendModel')[0]!)),
    ['model-a', 'model-b', 'model-c', 'model-d', 'Other'],
  )
  assert.deepEqual(
    items.slice(0, 4).map(item => collectText(byClass(item, 'dsh-ai-usage-chartLegendProvider')[0]!)),
    ['p1', 'p2', 'p3', 'p4'],
  )
  assert.equal(byClass(items[4]!, 'dsh-ai-usage-chartLegendProvider').length, 0,
    'the folded other legend entry has no provider line')

  // Legend swatches and stacked segments share the same stable source color class.
  for (let index = 0; index < 4; index += 1) {
    const swatch = byClass(items[index]!, 'dsh-ai-usage-chartLegendSwatch')[0]!
    const colorClass = String(swatch.props.className)
      .split(/\s+/)
      .find(name => name.startsWith('dsh-ai-usage-source'))
    assert.ok(colorClass)
    assert.ok(segments.some(segment => String(segment.props.className).includes(colorClass)))
  }
})

test('stacked cost bars skip zero and unknown quotes and never inflate tiny segments to 1px', () => {
  const point = makeSourcePoint(0, [
    makeSource('p1', 'm-big', 100, 10),
    makeSource('p2', 'm-tiny', 10, 0.001),
    makeSource('p3', 'm-unknown', 50, 0, 'no-price'),
    makeSource('p4', 'm-free', 5, 0, 'free'),
  ])
  const { render } = setup([point], { metric: 'cost', costCoverage: 'partial' })
  const tree = render()

  const segments = byClass(tree, 'dsh-ai-usage-barSegment')
  assert.equal(segments.length, 2, 'zero-cost and unknown-priced sources add no visible segment')
  const heights = segments.map(segment => Number(segment.props.height))
  assert.ok(heights.some(height => height > 1))
  assert.ok(heights.some(height => height > 0 && height < 1), 'tiny source keeps its exact proportional height')
  assert.ok(heights.every(height => height !== 1), 'no segment is rounded up to the 1px minimum')
  const topY = Math.min(...segments.map(segment => Number(segment.props.y)))
  const totalHeight = 232 - topY
  assert.ok(Math.abs(heights.reduce((sum, height) => sum + height, 0) - totalHeight) < 1e-9)

  assert.equal(byClass(tree, 'dsh-ai-usage-barChartNote').length, 0)

  byClass(tree, 'dsh-ai-usage-barSlot')[0]!.props.onFocus()
  const focused = render()
  const tooltip = byClass(focused, 'dsh-ai-usage-tooltip')[0]!
  assert.equal(byClass(tooltip, 'dsh-ai-usage-sourceRow').length, 3,
    'two cost-bearing sources plus the folded other group')
  const text = collectText(tooltip)
  assert.match(text, /—/)
  assert.match(text, /\$10\.00/)
  assert.match(text, /100/)
  assert.doesNotMatch(text, /Known prices only/)
})

test('hover and keyboard focus expose bucket sources in the tooltip without pinning a detail panel', () => {
  const point = makeSourcePoint(0, [
    makeSource('pa', 'vendor/model-a', 1_000, 1),
    makeSource('pb', 'vendor/model-b', 500, 5),
    makeSource('pc', 'vendor/model-c', 100, 0.5),
    makeSource('pd', 'vendor/model-d', 50, 0, 'no-price'),
    makeSource('pe', 'vendor/model-e', 10, 0.2),
    makeSource('pf', 'vendor/model-f', 5, 0.1),
  ])
  const { render } = setup([point], { metric: 'cost', costCoverage: 'partial' })
  const modelTexts = (node: unknown): string[] =>
    byClass(node, 'dsh-ai-usage-sourceModel').map(element => collectText(element))

  let tree = render()
  hoverSlot(byClass(tree, 'dsh-ai-usage-barSlot')[0]!)
  tree = render()
  const tooltip = byClass(tree, 'dsh-ai-usage-tooltip')[0]!
  assert.equal(tooltip.props.role, 'tooltip')
  assert.equal(tooltip.props.id, 'dsh-ai-usage-bar-tooltip')
  assert.equal(byClass(tree, 'dsh-ai-usage-barSlot')[0]!.props['aria-describedby'], 'dsh-ai-usage-bar-tooltip')
  assert.equal(byClass(tooltip, 'dsh-ai-usage-sourceRow').length, 5,
    'the compact tooltip fits all four top sources plus the folded other group')
  assert.deepEqual(
    modelTexts(tooltip),
    ['model-b', 'model-a', 'model-c', 'model-e', 'Other'],
    'cost mode promotes model-e into the top four and folds the unpriced model-d into Other',
  )
  const tooltipText = collectText(tooltip)
  assert.match(tooltipText, /\$5\.00/)
  assert.match(tooltipText, /1,000/)
  assert.match(tooltipText, /model-e/)
  assert.doesNotMatch(tooltipText, /vendor\/model-f/)
  assert.doesNotMatch(tooltipText, /Known prices only/)
  const more = byClass(tooltip, 'dsh-ai-usage-tooltipMore')[0]
  assert.equal(more, undefined, 'overflowing sources no longer show a click-through hint')

  // Tapping/clicking no longer pins the bucket or opens a detail panel below the chart.
  const clickedSlot = byClass(tree, 'dsh-ai-usage-barSlot')[0]!
  assert.equal(clickedSlot.props.onClick, undefined)
  tree = render()
  assert.equal(byClass(tree, 'dsh-ai-usage-sourceDetails').length, 0)
  assert.equal(collectText(tree).includes('Source details'), false)

  // Keyboard focus shows the tooltip; Enter, Space, and Escape do nothing.
  byClass(tree, 'dsh-ai-usage-barSlot')[0]!.props.onFocus()
  tree = render()
  assert.ok(byClass(tree, 'dsh-ai-usage-tooltip')[0])
  let prevented = 0
  byClass(tree, 'dsh-ai-usage-barSlot')[0]!.props.onKeyDown({ key: 'Enter', preventDefault() { prevented += 1 } })
  byClass(tree, 'dsh-ai-usage-barSlot')[0]!.props.onKeyDown({ key: ' ', preventDefault() {} })
  byClass(tree, 'dsh-ai-usage-barSlot')[0]!.props.onKeyDown({ key: 'Escape', preventDefault() {} })
  tree = render()
  assert.equal(prevented, 0)
  assert.equal(byClass(tree, 'dsh-ai-usage-sourceDetails').length, 0)
  assert.ok(byClass(tree, 'dsh-ai-usage-tooltip')[0])
})

test('legend order follows the active metric while shared sources keep their anchored colors and tooltip values flip', () => {
  const tokensHeavy = makeSource('pa', 'm-tokens-heavy', 1_000, 1)
  const costHeavy = makeSource('pb', 'm-cost-heavy', 100, 10)
  const point = makeSourcePoint(0, [tokensHeavy, costHeavy])
  const { render, hooks, UsageBarChart, props } = setup([point])

  let tree = render()
  let items = byClass(tree, 'dsh-ai-usage-chartLegendItem')
  assert.deepEqual(
    items.map(item => collectText(byClass(item, 'dsh-ai-usage-chartLegendModel')[0]!)),
    ['m-tokens-heavy', 'm-cost-heavy'],
  )
  const tokensSwatches = items.map(item => String(byClass(item, 'dsh-ai-usage-chartLegendSwatch')[0]!.props.className))

  tree = hooks.render(UsageBarChart, { ...props, metric: 'cost' })
  items = byClass(tree, 'dsh-ai-usage-chartLegendItem')
  assert.deepEqual(
    items.map(item => collectText(byClass(item, 'dsh-ai-usage-chartLegendModel')[0]!)),
    ['m-cost-heavy', 'm-tokens-heavy'],
    'cost mode ranks the legend by cost',
  )
  const costSwatches = items.map(item => String(byClass(item, 'dsh-ai-usage-chartLegendSwatch')[0]!.props.className))
  const swatchByModel = (names: string[], swatches: string[]): Map<string, string> => (
    new Map(names.map((name, index) => [name, swatches[index]!]))
  )
  const tokenSwatchByModel = swatchByModel(['m-tokens-heavy', 'm-cost-heavy'], tokensSwatches)
  const costSwatchByModel = swatchByModel(['m-cost-heavy', 'm-tokens-heavy'], costSwatches)
  assert.equal(
    costSwatchByModel.get('m-tokens-heavy'),
    tokenSwatchByModel.get('m-tokens-heavy'),
    'the token-anchored heavy source keeps its color',
  )
  assert.equal(
    costSwatchByModel.get('m-cost-heavy'),
    tokenSwatchByModel.get('m-cost-heavy'),
  )

  hoverSlot(byClass(tree, 'dsh-ai-usage-barSlot')[0]!)
  tree = hooks.render(UsageBarChart, { ...props, metric: 'cost' })
  const tooltip = byClass(tree, 'dsh-ai-usage-tooltip')[0]!
  assert.deepEqual(
    byClass(tooltip, 'dsh-ai-usage-sourceModel').map(element => collectText(element)),
    ['m-cost-heavy', 'm-tokens-heavy'],
  )
})

test('dense stacked buckets keep each source segment inside its own equal-width slot without overlapping neighbors', () => {
  const count = 720
  const series = Array.from({ length: count }, (_, index) => makeSourcePoint(index, [
    makeSource('p1', 'm1', 1, 0),
    makeSource('p2', 'm2', 1, 0),
  ]))
  const { render } = setup(series)
  const tree = render()
  const segments = byClass(tree, 'dsh-ai-usage-barSegment')
  assert.equal(segments.length, count * 2)
  const plotWidth = 640
  const slotWidth = plotWidth / count
  const expectedWidth = Math.min(36, slotWidth * 0.72)
  for (let index = 0; index < count; index += 1) {
    const lower = segments[index * 2]!
    const upper = segments[index * 2 + 1]!
    const slotLeft = 64 + index * slotWidth
    for (const segment of [lower, upper]) {
      assert.ok(Math.abs(Number(segment.props.width) - expectedWidth) < 1e-9)
      const left = Number(segment.props.x)
      assert.ok(left >= slotLeft - 1e-9)
      assert.ok(left + Number(segment.props.width) <= slotLeft + slotWidth + 1e-9)
    }
    // Segments stack contiguously in the same bar, never horizontally.
    assert.ok(
      Math.abs(Number(lower.props.y) - (Number(upper.props.y) + Number(upper.props.height))) < 1e-9,
    )
    if (index > 0) {
      const previous = segments[index * 2 - 1]!
      const previousRight = Number(previous.props.x) + Number(previous.props.width)
      assert.ok(Number(lower.props.x) > previousRight, `bars ${index - 1} and ${index} overlap`)
    }
  }
  const slots = byClass(tree, 'dsh-ai-usage-barSlot')
  assert.equal(slots.filter(slot => slot.props.tabIndex === 0).length, 1)
})

test('new-source tooltips use the current bucket coverage; only legacy points fall back to the range coverage', () => {
  const unknownA = makeSource('pa', 'm-unknown-a', 100, 0, 'no-price')
  const unknownB = makeSource('pb', 'm-unknown-b', 50, 0, 'unmatched')
  const known = makeSource('pc', 'm-known', 100, 2, 'matched')
  const free = makeSource('pd', 'm-free', 50, 0, 'free')
  const { render } = setup([
    makeSourcePoint(0, [unknownA, unknownB]),
    makeSourcePoint(1, [known]),
    makeSourcePoint(2, [free]),
  ], { metric: 'cost', costCoverage: 'partial' })

  let tree = render()
  byClass(tree, 'dsh-ai-usage-barSlot')[0]!.props.onFocus()
  tree = render()
  let tooltip = byClass(tree, 'dsh-ai-usage-tooltip')[0]!
  let header = headerValues(tooltip)
  assert.equal(header.main, '—', 'the cost metric shows an unknown cost quote as the primary value')
  assert.equal(header.sub, '150')
  assert.doesNotMatch(collectText(tooltip), /\$0\.00/)

  byClass(tree, 'dsh-ai-usage-barSlot')[1]!.props.onFocus()
  tree = render()
  tooltip = byClass(tree, 'dsh-ai-usage-tooltip')[0]!
  header = headerValues(tooltip)
  assert.equal(header.main, '$2.00')
  assert.equal(header.sub, '100')
  assert.doesNotMatch(collectText(tooltip), /Known prices only/)

  byClass(tree, 'dsh-ai-usage-barSlot')[2]!.props.onFocus()
  tree = render()
  tooltip = byClass(tree, 'dsh-ai-usage-tooltip')[0]!
  header = headerValues(tooltip)
  assert.equal(header.main, '$0.00')
  assert.equal(header.sub, '50')
  assert.doesNotMatch(collectText(tooltip), /Known prices only/)

  // Legacy points have no per-bucket rows and keep the range-wide coverage without a note.
  const legacy = setup([makePoint(0, 100, 0)], { metric: 'cost', costCoverage: 'partial' })
  tree = legacy.render()
  byClass(tree, 'dsh-ai-usage-barSlot')[0]!.props.onFocus()
  tree = legacy.render()
  tooltip = byClass(tree, 'dsh-ai-usage-tooltip')[0]!
  header = headerValues(tooltip)
  assert.equal(header.main, '$0.00')
  assert.equal(header.sub, '100')
})

test('tap and Enter/Space never open a pinned panel, and keyboard movement still moves the roving tabindex', () => {
  const sourcePoint = makeSourcePoint(0, [makeSource('pa', 'm-a', 10, 1)])
  const emptyPoint = { ...makePoint(1, 0, 0), sources: [] }
  const legacyPoint = makePoint(2, 100, 1)
  const { render } = setup([sourcePoint, emptyPoint, legacyPoint])
  const slots = (tree: unknown): JsxElement[] => byClass(tree, 'dsh-ai-usage-barSlot')

  let tree = render()
  for (const slot of slots(tree)) assert.equal(slot.props.onClick, undefined)

  // Tapping or Enter/Space on any slot (source, empty, legacy) never pins a panel.
  for (const index of [0, 1, 2]) {
    slots(tree)[index]!.props.onFocus()
    tree = render()
    for (const key of ['Enter', ' ']) {
      let prevented = 0
      slots(tree)[index]!.props.onKeyDown({ key, preventDefault() { prevented += 1 } })
      assert.equal(prevented, 0)
    }
    tree = render()
    assert.equal(byClass(tree, 'dsh-ai-usage-sourceDetails').length, 0)
  }

  // Arrow keys still move the single roving tabindex; zero-usage buckets show no tooltip.
  slots(tree)[0]!.props.onFocus()
  tree = render()
  slots(tree)[0]!.props.onKeyDown({ key: 'ArrowRight', preventDefault() {} })
  tree = render()
  assert.equal(slots(tree)[1]!.props.tabIndex, 0)
  assert.equal(slots(tree)[0]!.props.tabIndex, -1)
  assert.equal(byClass(tree, 'dsh-ai-usage-tooltip').length, 0)
  slots(tree)[1]!.props.onKeyDown({ key: 'ArrowRight', preventDefault() {} })
  tree = render()
  assert.equal(slots(tree)[2]!.props.tabIndex, 0)
  assert.ok(byClass(tree, 'dsh-ai-usage-tooltip')[0])
  slots(tree)[2]!.props.onKeyDown({ key: 'ArrowLeft', preventDefault() {} })
  tree = render()
  assert.equal(slots(tree)[1]!.props.tabIndex, 0)
  slots(tree)[1]!.props.onKeyDown({ key: 'ArrowLeft', preventDefault() {} })
  tree = render()
  assert.equal(slots(tree)[0]!.props.tabIndex, 0)
})

test('zero-usage buckets hide the tooltip and aria-describedby on hover and focus while buckets with usage keep them', () => {
  const series = [
    makePoint(0, 0, 0),
    makePoint(1, 100, 0),
    makePoint(2, 0, 2),
    makePoint(3, 100, 2),
  ]
  const { render } = setup(series)
  const describedSlots = (tree: unknown): number[] =>
    byClass(tree, 'dsh-ai-usage-barSlot')
      .map((slot, index) => slot.props['aria-describedby'] === 'dsh-ai-usage-bar-tooltip' ? index : -1)
      .filter(index => index >= 0)
  const hoverHitsInSlot = (slot: JsxElement): number =>
    findAllElements(slot.props.children, (element) => {
      const value = element.props.className
      return typeof value === 'string' && value.split(/\s+/).includes('dsh-ai-usage-barHoverHit')
    }).length

  let tree = render()
  const slots = byClass(tree, 'dsh-ai-usage-barSlot')
  assert.equal(hoverHitsInSlot(slots[0]!), 0, 'zero-usage buckets render no hover hit')
  assert.equal(hoverHitsInSlot(slots[1]!), 1)
  assert.equal(byClass(tree, 'dsh-ai-usage-barHoverHit').length, 3)
  assert.equal(byClass(tree, 'dsh-ai-usage-tooltip').length, 0)
  assert.deepEqual(describedSlots(tree), [])

  // Token-only and cost-only buckets both count as usage.
  hoverSlot(byClass(tree, 'dsh-ai-usage-barSlot')[1]!)
  tree = render()
  assert.ok(byClass(tree, 'dsh-ai-usage-tooltip')[0])
  assert.deepEqual(describedSlots(tree), [1])
  hoverSlot(byClass(tree, 'dsh-ai-usage-barSlot')[2]!)
  tree = render()
  assert.match(collectText(byClass(tree, 'dsh-ai-usage-tooltip')[0]!), /\$2\.00/)
  assert.deepEqual(describedSlots(tree), [2])

  // Moving off the hovered bar clears the tooltip and its description link.
  slotHoverHit(byClass(tree, 'dsh-ai-usage-barSlot')[2]!).props.onPointerLeave()
  tree = render()
  assert.equal(byClass(tree, 'dsh-ai-usage-tooltip').length, 0)
  assert.deepEqual(describedSlots(tree), [])

  // Keyboard focus on the zero-usage bucket also hides both, and focusing a used bucket restores them.
  byClass(tree, 'dsh-ai-usage-barSlot')[0]!.props.onFocus()
  tree = render()
  assert.equal(byClass(tree, 'dsh-ai-usage-tooltip').length, 0)
  assert.deepEqual(describedSlots(tree), [])
  byClass(tree, 'dsh-ai-usage-barSlot')[3]!.props.onFocus()
  tree = render()
  assert.ok(byClass(tree, 'dsh-ai-usage-tooltip')[0])
  assert.deepEqual(describedSlots(tree), [3])
})

test('tooltip source rows show swatch + model/provider on the left and right-aligned tokens/cost without repeated labels', () => {
  const point = makeSourcePoint(0, [
    makeSource('deepseek', 'deepseek-v4-flash', 1_000, 0.123),
    makeSource('google', 'gemini-4-neon', 900, 0.456),
    makeSource('openai', 'gpt-5-preview', 800, 0.789),
    makeSource('anthropic', 'claude-sonnet-4', 700, 1.234),
  ])
  const { render } = setup([point])
  let tree = render()
  hoverSlot(byClass(tree, 'dsh-ai-usage-barSlot')[0]!)
  tree = render()
  const tooltip = byClass(tree, 'dsh-ai-usage-tooltip')[0]!
  const rows = byClass(tooltip, 'dsh-ai-usage-sourceRow')
  assert.equal(rows.length, 4)
  assert.equal(byClass(tooltip, 'dsh-ai-usage-tooltipMore').length, 0)
  assert.deepEqual(
    rows.map(row => collectText(byClass(row, 'dsh-ai-usage-sourceModel')[0]!)),
    ['deepseek-v4-flash', 'gemini-4-neon', 'gpt-5-preview', 'claude-sonnet-4'],
  )
  assert.deepEqual(
    rows.map(row => collectText(byClass(row, 'dsh-ai-usage-sourceProvider')[0]!)),
    ['deepseek', 'google', 'openai', 'anthropic'],
  )
  assert.deepEqual(
    rows.map(row => collectText(byClass(row, 'dsh-ai-usage-sourceTokens')[0]!)),
    ['1,000', '900', '800', '700'],
  )
  assert.deepEqual(
    rows.map(row => collectText(byClass(row, 'dsh-ai-usage-sourceCost')[0]!)),
    ['$0.12', '$0.46', '$0.79', '$1.23'],
  )
  for (const row of rows) {
    assert.equal(byClass(row, 'dsh-ai-usage-sourceMetricLabel').length, 0)
    assert.equal(byClass(row, 'dsh-ai-usage-sourceMeta').length, 0)
  }
  const tooltipText = collectText(tooltip)
  assert.match(tooltipText, /deepseek-v4-flash/)
  assert.match(tooltipText, /gemini-4-neon/)
  assert.match(tooltipText, /deepseek1,000\$0\.12/)
  assert.doesNotMatch(tooltipText, /Token1,000|\$0\.12Cost/)
  assert.doesNotMatch(tooltipText, /…/)
})

test('over-budget tooltip hides overflowing source rows without a click-through hint or detail panel', () => {
  const longModel = 'm'.repeat(400)
  const point = makeSourcePoint(0, [makeSource('openrouter', longModel, 100, 1)])
  const { render } = setup([point])
  let tree = render()
  hoverSlot(byClass(tree, 'dsh-ai-usage-barSlot')[0]!)
  tree = render()
  const tooltip = byClass(tree, 'dsh-ai-usage-tooltip')[0]!
  assert.equal(byClass(tooltip, 'dsh-ai-usage-sourceRow').length, 0)
  assert.equal(byClass(tooltip, 'dsh-ai-usage-sourceList').length, 0)
  assert.equal(byClass(tooltip, 'dsh-ai-usage-tooltipMore').length, 0)
  assert.equal(collectText(tooltip).includes(longModel), false)

  // No detail panel renders a source row for the overflowing model.
  tree = render()
  assert.equal(byClass(tree, 'dsh-ai-usage-sourceDetails').length, 0)
  assert.equal(byClass(tree, 'dsh-ai-usage-sourceModel').length, 0)
})

test('tooltip edges are clamped to the chart width and long source content hides instead of scrolling', () => {
  const series = Array.from({ length: 10 }, (_, index) => makeSourcePoint(index, [
    makeSource('pa', 'vendor/model-a', 10 + index, 1),
  ]))
  const { render } = setup(series)
  let tree = render()
  hoverSlot(byClass(tree, 'dsh-ai-usage-barSlot')[0]!)
  tree = render()
  let tooltip = byClass(tree, 'dsh-ai-usage-tooltip')[0]!
  // First bar sits in the left half: the card is placed beside it on the right.
  assert.equal(tooltip.props.style.left, '126px')
  assert.equal(tooltip.props.style.top, '118px')
  assert.equal(tooltip.props.style.maxHeight, '106px')
  assert.equal(tooltip.props.style.width, '204px')
  assert.equal(tooltip.props.style.maxWidth, '204px')
  assert.equal(tooltip.props.style.minWidth, 0)
  assert.equal(tooltip.props.style.boxSizing, 'border-box')

  hoverSlot(byClass(tree, 'dsh-ai-usage-barSlot')[9]!)
  tree = render()
  tooltip = byClass(tree, 'dsh-ai-usage-tooltip')[0]!
  // The rightmost bar is in the right half: the card flips to its left side.
  assert.equal(tooltip.props.style.left, '438px')
  assert.equal(tooltip.props.style.top, '20.8px')
  assert.equal(tooltip.props.style.maxHeight, '203.2px')
  assert.equal(tooltip.props.style.width, '204px')
  assert.equal(tooltip.props.style.maxWidth, '204px')
  assert.equal(tooltip.props.style.boxSizing, 'border-box')

  const autoScrollRules = CHART_CSS.match(/overflow-y\s*:\s*auto/g) ?? []
  assert.equal(autoScrollRules.length, 0)
  assert.doesNotMatch(CHART_CSS, /sourceDetails|tooltipMore|sourceClose/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-tooltip\s*\{[^}]*box-sizing:\s*border-box/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-tooltip\s*\{[^}]*min-width:\s*0/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-tooltip\s*\{[^}]*max-height:\s*calc\(100% - 44px\)/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-tooltip\s*\{[^}]*overflow:\s*hidden/)
  assert.doesNotMatch(CHART_CSS, /text-overflow:\s*ellipsis/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-sourceModel\s*\{[^}]*overflow-wrap:\s*anywhere/)
})

test('short-bar tooltips rest above the X-axis baseline and never cover time labels', () => {
  const { render } = setup([
    makePoint(0, 1000, 1),
    makePoint(1, 1, 1),
  ])
  let tree = render()
  hoverSlot(byClass(tree, 'dsh-ai-usage-barSlot')[1]!)
  tree = render()
  const tooltip = byClass(tree, 'dsh-ai-usage-tooltip')[0]!
  const top = parseFloat(String(tooltip.props.style.top))
  const maxHeight = parseFloat(String(tooltip.props.style.maxHeight))
  assert.equal(top, 116)
  assert.equal(maxHeight, 108)
  assert.equal(top + maxHeight, 224, 'the card bottom stops above the 36px axis band')
  assert.ok(top + maxHeight < 232, 'the card bottom stays above the plot baseline')
  const xLabels = findAllElements(tree, element => element.type === 'text' && element.props.y === 252)
  assert.ok(xLabels.length > 0)
  assert.ok(top + maxHeight <= 252 - 8, 'time labels keep their clearance')
})

test('the legend owns the whole chart header row, and every source shows its muted provider on a second line', () => {
  const { render } = setup([
    makeSourcePoint(0, [
      makeSource('openai', 'vendor/gpt-4o', 50, 1),
      makeSource('azure', 'other/gpt-4o', 40, 1),
      makeSource('anthropic', 'vendor/claude', 30, 1),
      makeSource('google', 'vendor/gemini', 20, 1),
      makeSource('p5', 'vendor/other', 10, 1),
    ]),
  ])
  const tree = render()
  const head = byClass(tree, 'dsh-ai-usage-barChartHead')[0]!
  assert.ok(head)
  assert.equal(findAllElements(head, element => element.type === 'button').length, 0,
    'the chart header no longer renders the metric switch')
  assert.equal(byClass(head, 'dsh-ai-usage-filterTabs').length, 0)
  assert.equal(byClass(head, 'dsh-ai-usage-metricToggle').length, 0)
  const legend = byClass(head, 'dsh-ai-usage-chartLegend')[0]
  assert.ok(legend, 'the legend alone owns the chart header row')
  assert.equal(byClass(head, 'dsh-ai-usage-chartLegend').length, 1)
  const container = byClass(tree, 'dsh-ai-usage-barChartContainer')[0]!
  assert.equal(byClass(container, 'dsh-ai-usage-chartLegend').length, 0,
    'the legend no longer takes a separate line above the plot')
  assert.match(CHART_CSS, /\.dsh-ai-usage-barChartHead\s*\{[^}]*flex:\s*none/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-barChartHead\s*\{[^}]*padding-bottom:\s*14px/)
  const items = byClass(legend!, 'dsh-ai-usage-chartLegendItem')
  assert.equal(items.length, 5)
  assert.deepEqual(
    items.map(item => collectText(byClass(item, 'dsh-ai-usage-chartLegendModel')[0]!)),
    ['gpt-4o', 'gpt-4o', 'claude', 'gemini', 'Other'],
  )
  assert.deepEqual(
    items.slice(0, 4).map(item => collectText(byClass(item, 'dsh-ai-usage-chartLegendProvider')[0]!)),
    ['openai', 'azure', 'anthropic', 'google'],
  )
  assert.equal(byClass(items[4]!, 'dsh-ai-usage-chartLegendProvider').length, 0,
    'the folded other entry keeps a single label line')
  for (const item of items) assert.doesNotMatch(collectText(item), /\//)

  assert.match(CHART_CSS, /\.dsh-ai-usage-chartLegendItem\s*\{[^}]*align-items:\s*flex-start/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-chartLegendSwatch\s*\{[^}]*margin-top:\s*3px/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-chartLegendSwatch\s*\{[^}]*border-radius:\s*2px/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-chartLegendLabel\s*\{[^}]*display:\s*flex/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-chartLegendLabel\s*\{[^}]*flex-direction:\s*column/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-chartLegendLabel\s*\{[^}]*line-height:\s*1\.2/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-chartLegendProvider\s*\{[^}]*font-size:\s*(?:10|11)px/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-sourceSwatch\s*\{[^}]*border-radius:\s*2px/)
  assert.doesNotMatch(CHART_CSS, /\.dsh-ai-usage-(?:chartLegendSwatch|sourceSwatch)\s*\{[^}]*border-radius:(?!\s*2px)/)
})

test('tooltip source values stack main and sub lines on the right and flip with the metric', () => {
  const point = makeSourcePoint(0, [
    makeSource('deepseek', 'deepseek-v4-flash', 1_000, 2),
    makeSource('google', 'gemini-4', 500, 5),
  ])
  const { render, hooks, UsageBarChart, props } = setup([point])
  let tree = render()
  hoverSlot(byClass(tree, 'dsh-ai-usage-barSlot')[0]!)
  tree = render()

  let tooltip = byClass(tree, 'dsh-ai-usage-tooltip')[0]!
  let rows = byClass(tooltip, 'dsh-ai-usage-sourceRow')
  let values = byClass(rows[0]!, 'dsh-ai-usage-sourceValues')[0]!
  let main = byClass(values, 'dsh-ai-usage-sourceValueMain')[0]!
  let sub = byClass(values, 'dsh-ai-usage-sourceValueSub')[0]!
  assert.match(String(main.props.className), /dsh-ai-usage-sourceTokens/)
  assert.equal(collectText(main), '1,000')
  assert.match(String(sub.props.className), /dsh-ai-usage-sourceCost/)
  assert.equal(collectText(sub), '$2.00')
  assert.equal(collectText(values), '1,000$2.00', 'tokens are the main (first) line under the token metric')

  tree = hooks.render(UsageBarChart, { ...props, metric: 'cost' })
  hoverSlot(byClass(tree, 'dsh-ai-usage-barSlot')[0]!)
  tree = hooks.render(UsageBarChart, { ...props, metric: 'cost' })
  tooltip = byClass(tree, 'dsh-ai-usage-tooltip')[0]!
  rows = byClass(tooltip, 'dsh-ai-usage-sourceRow')
  assert.equal(collectText(byClass(rows[0]!, 'dsh-ai-usage-sourceModel')[0]!), 'gemini-4')
  values = byClass(rows[0]!, 'dsh-ai-usage-sourceValues')[0]!
  main = byClass(values, 'dsh-ai-usage-sourceValueMain')[0]!
  sub = byClass(values, 'dsh-ai-usage-sourceValueSub')[0]!
  assert.match(String(main.props.className), /dsh-ai-usage-sourceCost/)
  assert.equal(collectText(main), '$5.00')
  assert.match(String(sub.props.className), /dsh-ai-usage-sourceTokens/)
  assert.equal(collectText(sub), '500')
  assert.equal(collectText(values), '$5.00500', 'cost becomes the main (first) line under the cost metric')
})

test('tooltip header is a two-line date/total summary whose main and sub values flip with the metric', () => {
  const point = makeSourcePoint(0, [makeSource('openai', 'vendor/gpt-4o', 1_000, 2)])
  const { render, hooks, UsageBarChart, props } = setup([point])
  let tree = render()
  hoverSlot(byClass(tree, 'dsh-ai-usage-barSlot')[0]!)
  tree = render()
  let tooltip = byClass(tree, 'dsh-ai-usage-tooltip')[0]!
  assert.equal(byClass(tooltip, 'dsh-ai-usage-tooltipTitle').length, 0)
  const header = byClass(tooltip, 'dsh-ai-usage-tooltipHeader')[0]!
  assert.ok(header)
  const meta = byClass(header, 'dsh-ai-usage-tooltipHeaderMeta')[0]!
  assert.equal(byClass(meta, 'dsh-ai-usage-tooltipHeaderMain').length, 1)
  assert.notEqual(collectText(byClass(meta, 'dsh-ai-usage-tooltipHeaderMain')[0]!), '')
  assert.equal(collectText(byClass(meta, 'dsh-ai-usage-tooltipHeaderSub')[0]!), 'Total')
  assert.deepEqual(headerValues(tooltip), { main: '1,000', sub: '$2.00' })
  assert.equal(byClass(tooltip, 'dsh-ai-usage-tooltipRow').length, 0,
    'sources replace the old three-line title and summary rows')

  tree = hooks.render(UsageBarChart, { ...props, metric: 'cost' })
  hoverSlot(byClass(tree, 'dsh-ai-usage-barSlot')[0]!)
  tree = hooks.render(UsageBarChart, { ...props, metric: 'cost' })
  tooltip = byClass(tree, 'dsh-ai-usage-tooltip')[0]!
  assert.deepEqual(headerValues(tooltip), { main: '$2.00', sub: '1,000' })

  // Legacy points keep their compact token breakdown rows below the same header.
  const legacy = setup([makePoint(0, 100, 2)], { metric: 'cost' })
  let legacyTree = legacy.render()
  byClass(legacyTree, 'dsh-ai-usage-barSlot')[0]!.props.onFocus()
  legacyTree = legacy.render()
  const legacyTooltip = byClass(legacyTree, 'dsh-ai-usage-tooltip')[0]!
  assert.deepEqual(headerValues(legacyTooltip), { main: '$2.00', sub: '100' })
  assert.equal(byClass(legacyTooltip, 'dsh-ai-usage-tooltipRow').length, 4)
})

test('chart model grouping merges aligned cross-provider sources and keeps colors stable across metrics', () => {
  const point = makeSourcePoint(0, [
    makeSource('openai', 'DeepSeek-V4.1-Flash', 100, 1, 'matched', 'deepseek-v4.1-flash'),
    makeSource(
      'fireworks',
      'accounts/fireworks/models/deepseek-v4.1-flash',
      80,
      2,
      'matched',
      'deepseek-v4.1-flash',
    ),
    makeSource('google', 'gemini-4', 60, 3),
    makeSource('deepseek-ai', 'deepseek-ai/Qwen-3:free', 20, 0, 'free'),
  ])
  const { render, hooks, UsageBarChart, props } = setup([point], { groupBy: 'model' })
  let tree = render()
  const legendLabels = (node: unknown): string[] =>
    byClass(node, 'dsh-ai-usage-chartLegendModel').map(element => collectText(element))
  const legendSubtitles = (node: unknown): string[] =>
    byClass(node, 'dsh-ai-usage-chartLegendProvider').map(element => collectText(element))
  const legendSwatches = (node: unknown): string[] =>
    byClass(node, 'dsh-ai-usage-chartLegendSwatch').map(element => String(element.props.className))
  assert.deepEqual(legendLabels(tree), ['deepseek-v4.1-flash', 'gemini-4', 'Qwen-3'])
  assert.deepEqual(legendSubtitles(tree), ['2 providers', 'google', 'deepseek-ai'])
  const swatches = legendSwatches(tree)
  assert.equal(new Set(swatches).size, 3)
  assert.equal(byClass(tree, 'dsh-ai-usage-barSegment').length, 3,
    'each aligned model group is one stacked segment in the bucket')

  hoverSlot(byClass(tree, 'dsh-ai-usage-barSlot')[0]!)
  tree = render()
  let tooltip = byClass(tree, 'dsh-ai-usage-tooltip')[0]!
  assert.deepEqual(
    byClass(tooltip, 'dsh-ai-usage-sourceModel').map(element => collectText(element)),
    ['deepseek-v4.1-flash', 'gemini-4', 'Qwen-3'],
  )
  assert.deepEqual(
    byClass(tooltip, 'dsh-ai-usage-sourceProvider').map(element => collectText(element)),
    ['2 providers', 'google', 'deepseek-ai'],
  )
  let deepseekValues = byClass(byClass(tooltip, 'dsh-ai-usage-sourceRow')[0]!, 'dsh-ai-usage-sourceValues')[0]!
  assert.equal(collectText(byClass(deepseekValues, 'dsh-ai-usage-sourceValueMain')[0]!), '180')
  assert.equal(collectText(byClass(deepseekValues, 'dsh-ai-usage-sourceValueSub')[0]!), '$3.00')

  tree = hooks.render(UsageBarChart, { ...props, metric: 'cost' })
  assert.deepEqual(
    legendLabels(tree),
    ['deepseek-v4.1-flash', 'gemini-4', 'Other'],
    'the free model leaves the cost top four and folds into Other',
  )
  assert.deepEqual(legendSubtitles(tree), ['2 providers', 'google'])
  const costSwatches = legendSwatches(tree)
  assert.equal(costSwatches[0], swatches[0])
  assert.equal(costSwatches[1], swatches[1], 'models shared with the token top four keep their colors')
  assert.ok(costSwatches[2]!.includes('dsh-ai-usage-sourceOther'))
  hoverSlot(byClass(tree, 'dsh-ai-usage-barSlot')[0]!)
  tree = hooks.render(UsageBarChart, { ...props, metric: 'cost' })
  tooltip = byClass(tree, 'dsh-ai-usage-tooltip')[0]!
  assert.deepEqual(
    byClass(tooltip, 'dsh-ai-usage-sourceModel').map(element => collectText(element)),
    ['deepseek-v4.1-flash', 'gemini-4', 'Other'],
  )
  const costRow = byClass(tooltip, 'dsh-ai-usage-sourceRow')[0]!
  const costValues = byClass(costRow, 'dsh-ai-usage-sourceValues')[0]!
  assert.equal(collectText(byClass(costValues, 'dsh-ai-usage-sourceValueMain')[0]!), '$3.00')
  assert.equal(collectText(byClass(costValues, 'dsh-ai-usage-sourceValueSub')[0]!), '180')
})

test('chart provider grouping folds models per provider and shows model count subtitles', () => {
  const point = makeSourcePoint(0, [
    makeSource('openai', 'gpt-4o', 50, 1),
    makeSource('openai', 'gpt-4o-mini', 30, 2),
    makeSource('anthropic', 'claude-sonnet', 40, 3),
  ])
  const { render, hooks, UsageBarChart, props } = setup([point], { groupBy: 'provider' })
  let tree = render()
  assert.deepEqual(
    byClass(tree, 'dsh-ai-usage-chartLegendModel').map(element => collectText(element)),
    ['openai', 'anthropic'],
  )
  assert.deepEqual(
    byClass(tree, 'dsh-ai-usage-chartLegendProvider').map(element => collectText(element)),
    ['2 models', 'claude-sonnet'],
  )
  assert.equal(byClass(tree, 'dsh-ai-usage-barSegment').length, 2)
  const swatches = byClass(tree, 'dsh-ai-usage-chartLegendSwatch').map(element => String(element.props.className))

  hoverSlot(byClass(tree, 'dsh-ai-usage-barSlot')[0]!)
  tree = render()
  const tooltip = byClass(tree, 'dsh-ai-usage-tooltip')[0]!
  assert.deepEqual(
    byClass(tooltip, 'dsh-ai-usage-sourceModel').map(element => collectText(element)),
    ['openai', 'anthropic'],
  )
  assert.deepEqual(
    byClass(tooltip, 'dsh-ai-usage-sourceProvider').map(element => collectText(element)),
    ['2 models', 'claude-sonnet'],
  )
  const rowValues = byClass(tooltip, 'dsh-ai-usage-sourceRow')
    .map(row => collectText(byClass(row, 'dsh-ai-usage-sourceValues')[0]!))
  assert.deepEqual(rowValues, ['80$3.00', '40$3.00'])

  tree = hooks.render(UsageBarChart, { ...props, metric: 'cost' })
  assert.deepEqual(
    byClass(tree, 'dsh-ai-usage-chartLegendSwatch').map(element => String(element.props.className)),
    swatches,
  )
  assert.deepEqual(
    byClass(tree, 'dsh-ai-usage-chartLegendModel').map(element => collectText(element)),
    ['openai', 'anthropic'],
  )
})

function breakdownRow(
  provider: string,
  model: string,
  tokens: { input: number; output?: number; cacheRead?: number; cacheWrite?: number },
  costUsd: number,
  pricingStatus = 'matched',
) {
  const output = tokens.output ?? 0
  const cacheRead = tokens.cacheRead ?? 0
  const cacheWrite = tokens.cacheWrite ?? 0
  return {
    provider,
    model,
    inputTokens: tokens.input,
    outputTokens: output,
    cacheReadTokens: cacheRead,
    cacheWriteTokens: cacheWrite,
    reasoningTokens: 0,
    requests: 1,
    totalTokens: tokens.input + output + cacheRead + cacheWrite,
    costUsd,
    matchType: 'exact',
    pricingStatus,
    isReferencePrice: false,
  }
}

test('legend hover and focus show a compact stats bubble and highlight matching bar segments', () => {
  const sources = [
    makeSource('pa', 'vendor/model-a', 1_010, 2),
    makeSource('pb', 'vendor/model-b', 100, 3),
    makeSource('pc', 'vendor/model-c', 80, 0.5),
    makeSource('pd', 'vendor/model-d', 60, 0.4),
    makeSource('pe', 'vendor/model-e', 30, 0.2),
    makeSource('pf', 'vendor/model-f', 10, 0.1),
  ]
  const breakdown = [
    breakdownRow('pa', 'vendor/model-a', { input: 100, output: 10, cacheRead: 900 }, 2),
    breakdownRow('pb', 'vendor/model-b', { input: 100 }, 3),
    breakdownRow('pc', 'vendor/model-c', { input: 80 }, 0.5),
    breakdownRow('pd', 'vendor/model-d', { input: 60 }, 0.4),
    breakdownRow('pe', 'vendor/model-e', { input: 10, cacheRead: 10, cacheWrite: 10 }, 0.2),
    breakdownRow('pf', 'vendor/model-f', { input: 10 }, 0.1),
  ]
  const point = makeSourcePoint(0, sources)
  const { render, hooks, UsageBarChart, props } = setup([point], { breakdown })

  const triggers = (tree: unknown): JsxElement[] =>
    byClass(tree, 'dsh-ai-usage-chartLegendTrigger')
  const bubbles = (tree: unknown): JsxElement[] =>
    byClass(tree, 'dsh-ai-usage-chartLegendBubble')
  const segmentClasses = (tree: unknown): string[] =>
    byClass(tree, 'dsh-ai-usage-barSegment').map(segment => String(segment.props.className))
  const highlightedCount = (tree: unknown): number =>
    segmentClasses(tree).filter(className => className.includes('dsh-ai-usage-barSegmentHighlight')).length
  const dimmedCount = (tree: unknown): number =>
    segmentClasses(tree).filter(className => className.includes('dsh-ai-usage-barSegmentDim')).length

  let tree = render()
  assert.equal(triggers(tree).length, 5)
  assert.equal(bubbles(tree).length, 5)
  assert.equal(bubbles(tree)[0]!.props.role, 'tooltip')
  assert.equal(collectText(bubbles(tree)[0]!), '1,010 tok · $2.00 · 90.0%')

  // The rightmost legend item (typically Other) right-aligns its bubble so it
  // expands leftward and never clips past the card's right edge.
  const hintWrappers = byClass(tree, 'dsh-ai-usage-chartLegendHint')
  assert.equal(hintWrappers.length, 5)
  assert.deepEqual(
    hintWrappers.map(hint => String(hint.props.className).includes('dsh-ai-usage-chartLegendHintEnd')),
    [false, false, false, false, true],
  )
  // Legend bubbles wrap at metric separators when they run out of width, while
  // each metric segment stays unbroken.
  assert.match(CHART_CSS, /\.dsh-ai-usage-chartLegendHint > \.dsh-ai-usage-hintBubble\s*\{[^}]*max-width:\s*min\(/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-chartLegendHint > \.dsh-ai-usage-hintBubble\s*\{[^}]*line-height:\s*1\.35/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-chartLegendHint > \.dsh-ai-usage-hintBubble\s*\{[^}]*white-space:\s*normal/)
  assert.doesNotMatch(CHART_CSS, /\.dsh-ai-usage-chartLegendHint > \.dsh-ai-usage-hintBubble\s*\{[^}]*white-space:\s*nowrap/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-chartLegendHintEnd > \.dsh-ai-usage-hintBubble\s*\{[^}]*right:\s*0/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-chartLegendHintEnd > \.dsh-ai-usage-hintBubble\s*\{[^}]*left:\s*auto/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-chartLegendHintEnd > \.dsh-ai-usage-hintBubble\s*\{[^}]*transform:\s*none/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-chartLegendBubblePrimary\s*\{[^}]*white-space:\s*nowrap/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-chartLegendBubbleSecondary\s*\{[^}]*white-space:\s*nowrap/)
  assert.equal(highlightedCount(tree), 0)
  assert.equal(dimmedCount(tree), 0)

  // Pointer hover on the first legend item: its bubble shows stats, and only
  // bar segments belonging to that legend key stay highlighted.
  triggers(tree)[0]!.props.onPointerEnter()
  tree = render()
  assert.equal(collectText(bubbles(tree)[0]!), '1,010 tok · $2.00 · 90.0%')
  const primarySegments = collectText(byClass(bubbles(tree)[0]!, 'dsh-ai-usage-chartLegendBubblePrimary')[0]!)
  assert.equal(primarySegments, '1,010 tok', 'the active metric segment is emphasized')
  assert.equal(highlightedCount(tree), 1)
  assert.equal(dimmedCount(tree), 4)

  // The folded Other entry adds its item count and highlights the other segment.
  triggers(tree)[4]!.props.onPointerEnter()
  tree = render()
  assert.equal(collectText(bubbles(tree)[4]!), '40 tok · $0.30 · 25.0% · 2 items')
  assert.equal(highlightedCount(tree), 1)
  assert.ok(segmentClasses(tree).some(className => (
    className.includes('dsh-ai-usage-sourceOther')
    && className.includes('dsh-ai-usage-barSegmentHighlight')
  )))
  assert.equal(dimmedCount(tree), 4)

  // Focus highlights too; leaving/blurring restores every segment.
  triggers(tree)[4]!.props.onPointerLeave()
  triggers(tree)[1]!.props.onFocus()
  tree = render()
  assert.equal(highlightedCount(tree), 1)
  assert.equal(dimmedCount(tree), 4)
  triggers(tree)[1]!.props.onBlur()
  tree = render()
  assert.equal(highlightedCount(tree), 0)
  assert.equal(dimmedCount(tree), 0)

  triggers(tree)[0]!.props.onPointerEnter()
  tree = render()
  triggers(tree)[0]!.props.onPointerLeave()
  tree = render()
  assert.equal(highlightedCount(tree), 0)
  assert.equal(dimmedCount(tree), 0)

  // Switching to cost re-emphasizes the cost segment but keeps the shared color.
  tree = hooks.render(UsageBarChart, { ...props, metric: 'cost' })
  triggers(tree)[1]!.props.onPointerEnter()
  tree = hooks.render(UsageBarChart, { ...props, metric: 'cost' })
  assert.equal(
    collectText(byClass(bubbles(tree)[1]!, 'dsh-ai-usage-chartLegendBubblePrimary')[0]!),
    '$2.00',
  )
  assert.equal(highlightedCount(tree), 1)
  assert.equal(dimmedCount(tree), 4)
})

test('shortened legend titles and provider subtitles keep the raw model id in title', () => {
  const { render } = setup([
    makeSourcePoint(0, [makeSource('pa', 'vendor/model-a', 10, 1)]),
  ])
  let tree = render()
  const modelLabel = byClass(tree, 'dsh-ai-usage-chartLegendModel')[0]!
  assert.equal(collectText(modelLabel), 'model-a')
  assert.equal(modelLabel.props.title, 'vendor/model-a')

  const provider = setup(
    [makeSourcePoint(0, [makeSource('pa', 'vendor/model-x', 10, 1)])],
    { groupBy: 'provider' },
  )
  tree = provider.render()
  const providerLabel = byClass(tree, 'dsh-ai-usage-chartLegendProvider')[0]!
  assert.equal(collectText(providerLabel), 'model-x')
  assert.equal(providerLabel.props.title, 'vendor/model-x')

  const plain = setup([
    makeSourcePoint(0, [makeSource('pa', 'gpt-4o', 10, 1)]),
  ])
  tree = plain.render()
  assert.equal(byClass(tree, 'dsh-ai-usage-chartLegendModel')[0]!.props.title, undefined)
})

test('hovering or focusing a legend item hides a bar tooltip left active by focus or click', () => {
  const breakdown = [breakdownRow('pa', 'vendor/model-a', { input: 100 }, 1)]
  const point = makeSourcePoint(0, [makeSource('pa', 'vendor/model-a', 100, 1)])
  const { render } = setup([point], { breakdown })
  const barTooltipCount = (tree: unknown): number => byClass(tree, 'dsh-ai-usage-tooltip').length
  const activeBarCount = (tree: unknown): number => byClass(tree, 'dsh-ai-usage-barActive').length
  const legendItems = (tree: unknown): JsxElement[] => byClass(tree, 'dsh-ai-usage-chartLegendItem')

  // Focus the bar, click it, then move the pointer off the chart: focus keeps the tooltip alive.
  let tree = render()
  const slot = () => byClass(tree, 'dsh-ai-usage-barSlot')[0]!
  slotHoverHit(slot()).props.onPointerEnter()
  slot().props.onPointerDown()
  slot().props.onFocus()
  slotHoverHit(slot()).props.onPointerLeave()
  tree = render()
  assert.equal(barTooltipCount(tree), 1)
  assert.equal(activeBarCount(tree), 1)

  // Hovering a legend item clears the stale bar selection and shows the legend bubble.
  byClass(tree, 'dsh-ai-usage-chartLegendTrigger')[0]!.props.onPointerEnter()
  tree = render()
  assert.equal(barTooltipCount(tree), 0, 'the bar tooltip is hidden while the legend is hovered')
  assert.equal(activeBarCount(tree), 0, 'no bar stays highlighted by stale hover/focus state')
  assert.match(
    String(legendItems(tree)[0]!.props.className),
    /dsh-ai-usage-chartLegendItemActive/,
  )
  const bubble = byClass(tree, 'dsh-ai-usage-chartLegendBubble')[0]!
  assert.equal(bubble.props.role, 'tooltip')
  assert.equal(bubble.props.id, byClass(tree, 'dsh-ai-usage-chartLegendTrigger')[0]!.props['aria-describedby'])
  assert.match(collectText(bubble), /\$1\.00/)

  // Leaving the legend keeps the bar tooltip hidden; focusing it clears the bar focus state too.
  byClass(tree, 'dsh-ai-usage-chartLegendTrigger')[0]!.props.onPointerLeave()
  tree = render()
  hoverSlot(byClass(tree, 'dsh-ai-usage-barSlot')[0]!)
  tree = render()
  assert.equal(barTooltipCount(tree), 1)

  byClass(tree, 'dsh-ai-usage-chartLegendTrigger')[0]!.props.onFocus()
  tree = render()
  assert.equal(barTooltipCount(tree), 0)
  assert.equal(activeBarCount(tree), 0)
  assert.ok(byClass(tree, 'dsh-ai-usage-chartLegendBubble')[0])
  byClass(tree, 'dsh-ai-usage-chartLegendTrigger')[0]!.props.onBlur()
  tree = render()
  assert.equal(barTooltipCount(tree), 0)
})

test('double-clicking a day bucket drills into that day and never fires for hourly buckets', () => {
  const series = [makePoint(0, 100, 1), makePoint(1, 200, 2)]
  const calls: number[] = []
  const onDayDoubleClick = (bucketStartMs: number): void => { calls.push(bucketStartMs) }

  const day = setup(series, { granularity: 'day', onDayDoubleClick })
  let tree = day.render()
  let slots = byClass(tree, 'dsh-ai-usage-barSlot')
  assert.equal(typeof slots[0]!.props.onDoubleClick, 'function')
  assert.deepEqual(slots[0]!.props.style, { cursor: 'pointer' })
  slots[1]!.props.onDoubleClick()
  assert.deepEqual(calls, [series[1]!.bucketMs])

  const hour = setup(series, { granularity: 'hour', onDayDoubleClick })
  tree = hour.render()
  slots = byClass(tree, 'dsh-ai-usage-barSlot')
  assert.equal(slots[0]!.props.onDoubleClick, undefined)
  assert.equal(slots[0]!.props.style, undefined)

  const noCallback = setup(series, { granularity: 'day' })
  tree = noCallback.render()
  slots = byClass(tree, 'dsh-ai-usage-barSlot')
  assert.equal(slots[0]!.props.onDoubleClick, undefined)
  assert.equal(slots[0]!.props.style, undefined)
  assert.deepEqual(calls, [series[1]!.bucketMs])
})

function pointerDownEvent(clientX: number) {
  return {
    button: 0,
    clientX,
    currentTarget: {
      ownerSVGElement: {
        getBoundingClientRect: () => ({ left: 0, width: 720 }),
      },
    },
    preventDefault() {},
  }
}

function pointerEvent(clientX: number) {
  return { clientX, preventDefault() {} }
}

test('double-clicking without a brush exits any temp range before falling back to day drill-down', () => {
  const series = [makePoint(0, 100, 1), makePoint(1, 200, 2)]
  const backs: string[] = []
  const drills: number[] = []
  const zooms: unknown[] = []

  const hour = setup(series, {
    granularity: 'hour',
    onDrilldownBack: () => { backs.push('back') },
  })
  let tree = hour.render()
  let slots = byClass(tree, 'dsh-ai-usage-barSlot')
  assert.equal(typeof slots[0]!.props.onDoubleClick, 'function')
  slots[0]!.props.onDoubleClick()
  assert.deepEqual([...backs], ['back'])

  // Without a drill-down handler (the normal 24h view) the plot ignores double-clicks.
  const plain = setup(series, { granularity: 'hour' })
  tree = plain.render()
  slots = byClass(tree, 'dsh-ai-usage-barSlot')
  assert.equal(slots[0]!.props.onDoubleClick, undefined)

  // In a temporary daily range (onDrilldownBack set), double-clicking with no
  // selection exits back instead of drilling into that single day.
  const tempDay = setup(series, {
    granularity: 'day',
    onDayDoubleClick: (bucketStartMs: number) => { drills.push(bucketStartMs) },
    onDrilldownBack: () => { backs.push('day-back') },
  })
  tree = tempDay.render()
  slots = byClass(tree, 'dsh-ai-usage-barSlot')
  assert.equal(typeof slots[1]!.props.onDoubleClick, 'function')
  assert.equal(slots[1]!.props.style, undefined)
  slots[1]!.props.onDoubleClick()
  assert.deepEqual([...drills], [])
  assert.deepEqual([...backs], ['back', 'day-back'])

  // In a normal daily view (no onDrilldownBack), double-clicking still drills into that day.
  const day = setup(series, {
    granularity: 'day',
    onDayDoubleClick: (bucketStartMs: number) => { drills.push(bucketStartMs) },
  })
  tree = day.render()
  slots = byClass(tree, 'dsh-ai-usage-barSlot')
  assert.equal(typeof slots[1]!.props.onDoubleClick, 'function')
  assert.deepEqual(slots[1]!.props.style, { cursor: 'pointer' })
  slots[1]!.props.onDoubleClick()
  assert.deepEqual([...drills], [series[1]!.bucketMs])
  assert.deepEqual([...backs], ['back', 'day-back'])

  // Inside a temporary daily range, an active selection still zooms on double-click first.
  const locked = {
    startIndex: 0,
    endIndex: 0,
    startMs: series[0]!.bucketMs,
    endMs: series[0]!.bucketMs + 86_400_000 - 1,
  }
  const tempDayBrushed = setup(series, {
    granularity: 'day',
    brushSelection: locked,
    onDayDoubleClick: (bucketStartMs: number) => { drills.push(bucketStartMs) },
    onDrilldownBack: () => { backs.push('should-not-fire') },
    onBrushDoubleClick: (selection: unknown) => { zooms.push(selection) },
  })
  tree = tempDayBrushed.render()
  const brushedSlots = byClass(tree, 'dsh-ai-usage-barSlot')
  assert.equal(typeof brushedSlots[0]!.props.onDoubleClick, 'function')
  brushedSlots[0]!.props.onDoubleClick()
  assert.deepEqual([...zooms], [locked])
  assert.deepEqual([...backs], ['back', 'day-back'])
  assert.deepEqual([...drills], [series[1]!.bucketMs])

  hour.hooks.dispose()
  plain.hooks.dispose()
  tempDay.hooks.dispose()
  day.hooks.dispose()
  tempDayBrushed.hooks.dispose()
})

test('hover hit double-clicks drill temp-day bars into 24h, back out hourly temp plots, and keep brush zoom priority', () => {
  const series = [makePoint(0, 100, 1), makePoint(1, 200, 2)]
  const tempDayDrills: number[] = []
  const tempDayBacks: string[] = []
  const tempDay = setup(series, {
    granularity: 'day',
    onDayDoubleClick: (bucketStartMs: number) => { tempDayDrills.push(bucketStartMs) },
    onDrilldownBack: () => { tempDayBacks.push('back') },
  })
  let tree = tempDay.render()
  const tempSlots = byClass(tree, 'dsh-ai-usage-barSlot')
  let stopped = 0
  slotHoverHit(tempSlots[1]!).props.onDoubleClick({ stopPropagation: () => { stopped += 1 } })
  assert.equal(stopped, 1, 'the bar hit stops the slot back-handler from also firing')
  assert.deepEqual(tempDayDrills, [series[1]!.bucketMs])
  assert.deepEqual(tempDayBacks, [])

  // Blank slot space in the same temp day view still restores the pre-drill view.
  tempSlots[1]!.props.onDoubleClick()
  assert.deepEqual(tempDayBacks, ['back'])
  assert.deepEqual(tempDayDrills, [series[1]!.bucketMs])

  // Hourly temp range: both the bar hit and blank slot space back out.
  const hourBacks: string[] = []
  const tempHour = setup(series, {
    granularity: 'hour',
    onDayDoubleClick: () => { assert.fail('hourly temp range must not drill into a day') },
    onDrilldownBack: () => { hourBacks.push('back') },
  })
  tree = tempHour.render()
  const hourSlots = byClass(tree, 'dsh-ai-usage-barSlot')
  let hourStopped = 0
  slotHoverHit(hourSlots[0]!).props.onDoubleClick({ stopPropagation: () => { hourStopped += 1 } })
  assert.equal(hourStopped, 1)
  hourSlots[0]!.props.onDoubleClick()
  assert.deepEqual(hourBacks, ['back', 'back'])

  // Normal day view: the bar hit drills into that day too.
  const normalDrills: number[] = []
  const normalDay = setup(series, {
    granularity: 'day',
    onDayDoubleClick: (bucketStartMs: number) => { normalDrills.push(bucketStartMs) },
  })
  tree = normalDay.render()
  let normalStopped = 0
  slotHoverHit(byClass(tree, 'dsh-ai-usage-barSlot')[0]!).props.onDoubleClick({
    stopPropagation: () => { normalStopped += 1 },
  })
  assert.equal(normalStopped, 1)
  assert.deepEqual(normalDrills, [series[0]!.bucketMs])

  // Active brush: a bar hit inside the selection zooms the brush, while a hit
  // outside the selection neither drills nor exits.
  const locked = {
    startIndex: 0,
    endIndex: 0,
    startMs: series[0]!.bucketMs,
    endMs: series[0]!.bucketMs + 3_600_000 - 1,
  }
  const zooms: unknown[] = []
  const tempDayBrushed = setup(series, {
    granularity: 'day',
    brushSelection: locked,
    onBrushDoubleClick: (selection: unknown) => { zooms.push(selection) },
    onDayDoubleClick: () => { assert.fail('the active brush wins over day drill-down') },
    onDrilldownBack: () => { assert.fail('the active brush wins over the back handler') },
  })
  tree = tempDayBrushed.render()
  const brushedSlots = byClass(tree, 'dsh-ai-usage-barSlot')
  let brushStopped = 0
  slotHoverHit(brushedSlots[0]!).props.onDoubleClick({ stopPropagation: () => { brushStopped += 1 } })
  assert.equal(brushStopped, 1)
  assert.deepEqual(zooms, [locked], 'a bar hit inside the active selection zooms the brush')
  slotHoverHit(brushedSlots[1]!).props.onDoubleClick({ stopPropagation: () => { brushStopped += 1 } })
  assert.equal(brushStopped, 2)
  assert.deepEqual(zooms, [locked])

  tempDay.hooks.dispose()
  tempHour.hooks.dispose()
  normalDay.hooks.dispose()
  tempDayBrushed.hooks.dispose()
})

test('with a locked brush, clicks inside keep it, clicks outside clear it, and double-clicking inside zooms', () => {
  const browser = installFakeBrowser()
  try {
    const series = [makePoint(0, 100, 1), makePoint(1, 200, 2), makePoint(2, 300, 3)]
    const backs: string[] = []
    const changes: unknown[] = []
    const zooms: unknown[] = []
    const locked = {
      startIndex: 0,
      endIndex: 1,
      startMs: series[0]!.bucketMs,
      endMs: series[1]!.bucketMs + 3_600_000 - 1,
    }
    const overrides = {
      granularity: 'hour',
      onDrilldownBack: () => { backs.push('back') },
      brushSelection: locked,
      onBrushChange: (selection: unknown) => { changes.push(selection) },
      onBrushDoubleClick: (selection: unknown) => { zooms.push(selection) },
    }
    const { render, hooks, UsageBarChart, props } = setup(series, overrides)
    let tree = render()
    const slotWidth = 640 / 3
    const insideX = 64 + 0.5 * slotWidth
    const outsideX = 64 + 2.5 * slotWidth

    // The first click of a double-click inside the selection keeps the brush.
    byClass(tree, 'dsh-ai-usage-barSlot')[0]!.props.onPointerDown(pointerDownEvent(insideX))
    browser.dispatch('pointerup', pointerEvent(insideX))
    assert.deepEqual(changes, [])

    // Double-clicking inside the locked selection requests a brush zoom.
    byClass(tree, 'dsh-ai-usage-barSlot')[0]!.props.onDoubleClick()
    assert.deepEqual(zooms, [locked])
    assert.deepEqual(backs, [])

    // A click outside the selection clears it immediately.
    byClass(tree, 'dsh-ai-usage-barSlot')[2]!.props.onPointerDown(pointerDownEvent(outsideX))
    browser.dispatch('pointerup', pointerEvent(outsideX))
    assert.deepEqual(changes, [null])
    tree = hooks.render(UsageBarChart, { ...props, ...overrides, brushSelection: null })
    assert.equal(byClass(tree, 'dsh-ai-usage-barSlot')[0]!.props.onDoubleClick !== undefined, true)

    // The trailing dblclick belongs to that clearing gesture and must not exit
    // the drill-down.
    slotHoverHit(byClass(tree, 'dsh-ai-usage-barSlot')[2]!).props.onDoubleClick({
      stopPropagation() {},
    })
    assert.deepEqual(backs, [], 'one double-click clears at most the brush, never two layers')

    // A separate double-click now exits the drill-down.
    tree = hooks.render(UsageBarChart, { ...props, ...overrides, brushSelection: null })
    byClass(tree, 'dsh-ai-usage-barSlot')[2]!.props.onDoubleClick()
    assert.deepEqual(backs, ['back'])

    // An active brush without a zoom handler blocks the drill-down back too.
    const active = setup(series, {
      ...overrides,
      onBrushDoubleClick: undefined,
      onBrushChange: undefined,
    })
    tree = active.render()
    byClass(tree, 'dsh-ai-usage-barSlot')[0]!.props.onDoubleClick()
    assert.deepEqual(backs, ['back'])
    hooks.dispose()
    active.hooks.dispose()
  } finally {
    browser.restore()
  }
})

test('cross-day hourly X-axis ticks stack date over time while single-line ticks stay unchanged', () => {
  const hourMs = 3_600_000
  const base = new Date(2026, 11, 17, 20, 0, 0, 0).getTime()
  const crossDaySeries = Array.from({ length: 30 }, (_, index) => ({
    ...makePoint(index, 100 + index, 1),
    bucketMs: base + index * hourMs,
  }))
  const cross = setup(crossDaySeries, { granularity: 'hour' })
  const crossTree = cross.render()
  const crossSvg = findAllElements(crossTree, element => element.type === 'svg')[0]!
  assert.equal(crossSvg.props.height, 272)
  assert.equal(crossSvg.props.viewBox, '0 0 720 272')
  const crossTicks = byClass(crossTree, 'dsh-ai-usage-axisText')
    .filter(node => node.props.textAnchor !== 'end' || findAllElements(node, child => child.type === 'tspan').length > 0)
  const firstTickSpans = findAllElements(crossTicks[0]!, child => child.type === 'tspan')
  assert.equal(firstTickSpans.length, 2, 'cross-day hourly tick uses two tspans')
  assert.equal(collectText(firstTickSpans[0]!), '12-17')
  assert.equal(collectText(firstTickSpans[1]!), '20:00')
  assert.equal(firstTickSpans[0]!.props.x, crossTicks[0]!.props.x)
  assert.equal(firstTickSpans[1]!.props.x, crossTicks[0]!.props.x)
  assert.equal(Number(crossTicks[0]!.props.y) + Number(firstTickSpans[1]!.props.dy), 259)
  assert.ok(259 + 8 <= Number(crossSvg.props.height), 'bottom margin prevents clipping')
  cross.hooks.dispose()

  // Same-day hourly (<= 24h span) stays single-line with the original 260px height.
  const sameDaySeries = Array.from({ length: 6 }, (_, index) => ({
    ...makePoint(index, 100, 1),
    bucketMs: new Date(2026, 11, 17, 8 + index, 0, 0, 0).getTime(),
  }))
  const same = setup(sameDaySeries, { granularity: 'hour' })
  const sameTree = same.render()
  const sameSvg = findAllElements(sameTree, element => element.type === 'svg')[0]!
  assert.equal(sameSvg.props.height, 260)
  assert.equal(findAllElements(sameTree, child => child.type === 'tspan').length, 0)
  assert.ok(byClass(sameTree, 'dsh-ai-usage-axisText').some(node => collectText(node) === '08:00'))
  same.hooks.dispose()

  // Daily granularity also stays single-line with the original 260px height.
  const daySeries = [17, 18, 19, 20].map((day, index) => ({
    ...makePoint(index, 100, 1),
    bucketMs: new Date(2026, 11, day, 0, 0, 0, 0).getTime(),
  }))
  const daily = setup(daySeries, { granularity: 'day' })
  const dailyTree = daily.render()
  const dailySvg = findAllElements(dailyTree, element => element.type === 'svg')[0]!
  assert.equal(dailySvg.props.height, 260)
  assert.equal(findAllElements(dailyTree, child => child.type === 'tspan').length, 0)
  assert.ok(byClass(dailyTree, 'dsh-ai-usage-axisText').some(node => collectText(node) === '12-17'))
  daily.hooks.dispose()
})

test('hover tooltip waits TOOLTIP_HOVER_DELAY_MS (350ms), resets when switching bars, and cancels on leave/press/legend/unmount', () => {
  const timers = installFakeTimers()
  try {
    const series = [
      makeSourcePoint(0, [makeSource('pa', 'vendor/model-a', 111, 1)]),
      makeSourcePoint(1, [makeSource('pa', 'vendor/model-a', 222, 2)]),
    ]
    const breakdown = [breakdownRow('pa', 'vendor/model-a', { input: 111 }, 1)]
    const { render, hooks, TOOLTIP_HOVER_DELAY_MS } = setup(series, { breakdown })
    assert.equal(TOOLTIP_HOVER_DELAY_MS, 350)

    let tree = render()
    // Entering bar 0 does not show the tooltip before 350ms.
    hoverHitAt(tree, 0).props.onPointerEnter()
    tree = render()
    assert.equal(byClass(tree, 'dsh-ai-usage-tooltip').length, 0)
    timers.tick(TOOLTIP_HOVER_DELAY_MS - 1)
    tree = render()
    assert.equal(byClass(tree, 'dsh-ai-usage-tooltip').length, 0)

    // Pointer jitter within the same bar does not reset the pending delay.
    hoverHitAt(tree, 0).props.onPointerMove()
    timers.tick(1)
    tree = render()
    assert.equal(byClass(tree, 'dsh-ai-usage-tooltip').length, 1)
    assert.match(collectText(byClass(tree, 'dsh-ai-usage-tooltip')[0]!), /111/)

    // Moving to bar 1 hides bar 0 immediately and restarts a fresh 350ms delay.
    hoverHitAt(tree, 1).props.onPointerEnter()
    tree = render()
    assert.equal(byClass(tree, 'dsh-ai-usage-tooltip').length, 0)
    timers.tick(TOOLTIP_HOVER_DELAY_MS - 1)
    tree = render()
    assert.equal(byClass(tree, 'dsh-ai-usage-tooltip').length, 0)
    timers.tick(1)
    tree = render()
    assert.equal(byClass(tree, 'dsh-ai-usage-tooltip').length, 1)
    assert.match(collectText(byClass(tree, 'dsh-ai-usage-tooltip')[0]!), /222/)

    // Leaving before the timer expires cancels it completely.
    hoverHitAt(tree, 0).props.onPointerEnter()
    timers.tick(100)
    hoverHitAt(tree, 0).props.onPointerLeave()
    assert.equal(timers.pendingCount(), 0)
    timers.tick(TOOLTIP_HOVER_DELAY_MS)
    tree = render()
    assert.equal(byClass(tree, 'dsh-ai-usage-tooltip').length, 0)

    // Leaving the plot SVG, pressing left mouse, or hovering a legend cancels pending hover.
    hoverHitAt(tree, 0).props.onPointerEnter()
    findAllElements(tree, element => element.type === 'svg')[0]!.props.onPointerLeave()
    assert.equal(timers.pendingCount(), 0)

    hoverHitAt(tree, 0).props.onPointerEnter()
    byClass(tree, 'dsh-ai-usage-barSlot')[0]!.props.onPointerDown({ button: 0 })
    assert.equal(timers.pendingCount(), 0)

    hoverHitAt(tree, 0).props.onPointerEnter()
    byClass(tree, 'dsh-ai-usage-chartLegendTrigger')[0]!.props.onPointerEnter()
    assert.equal(timers.pendingCount(), 0)
    byClass(tree, 'dsh-ai-usage-chartLegendTrigger')[0]!.props.onPointerLeave()

    // Keyboard focus still opens the tooltip immediately and cancels any pending hover.
    hoverHitAt(tree, 0).props.onPointerEnter()
    byClass(tree, 'dsh-ai-usage-barSlot')[1]!.props.onFocus()
    assert.equal(timers.pendingCount(), 0)
    tree = render()
    assert.equal(byClass(tree, 'dsh-ai-usage-tooltip').length, 1)
    assert.match(collectText(byClass(tree, 'dsh-ai-usage-tooltip')[0]!), /222/)

    // Unmounting clears any pending timer.
    hoverHitAt(tree, 0).props.onPointerEnter()
    assert.equal(timers.pendingCount(), 1)
    hooks.dispose()
    assert.equal(timers.pendingCount(), 0)
  } finally {
    timers.restore()
  }
})
