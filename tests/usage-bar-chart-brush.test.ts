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
const HOUR_MS = 3_600_000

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

function makePoint(index: number, totalTokens = 100, costUsd = 1) {
  return {
    bucketMs: 1_700_000_000_000 + index * HOUR_MS,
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

function makeSource(provider: string, model: string, totalTokens: number, costUsd: number) {
  return {
    provider,
    model,
    inputTokens: totalTokens,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 1,
    totalTokens,
    costUsd,
    pricingStatus: 'matched',
  }
}

function makeSourcePoint(index: number, sources: Array<ReturnType<typeof makeSource>>) {
  const totalTokens = sources.reduce((sum, source) => sum + source.totalTokens, 0)
  const costUsd = sources.reduce((sum, source) => sum + source.costUsd, 0)
  return { ...makePoint(index, totalTokens, costUsd), sources }
}

function makeBreakdownRow(
  provider: string,
  model: string,
  tokens: { input?: number; cacheRead?: number; cacheWrite?: number },
  costUsd: number,
) {
  const inputTokens = tokens.input ?? 0
  const cacheReadTokens = tokens.cacheRead ?? 0
  const cacheWriteTokens = tokens.cacheWrite ?? 0
  return {
    provider,
    model,
    inputTokens,
    outputTokens: 0,
    cacheReadTokens,
    cacheWriteTokens,
    reasoningTokens: 0,
    requests: 1,
    totalTokens: inputTokens + cacheReadTokens + cacheWriteTokens,
    costUsd,
    matchType: 'exact',
    pricingStatus: 'matched',
    isReferencePrice: false,
  }
}

function byClass(node: unknown, className: string): JsxElement[] {
  return findAllElements(node, (element) => {
    const value = element.props.className
    return typeof value === 'string' && value.split(/\s+/).includes(className)
  })
}

function hasClass(element: JsxElement, className: string): boolean {
  const value = element.props.className
  return typeof value === 'string' && value.split(/\s+/).includes(className)
}

function slotHoverHit(slot: JsxElement): JsxElement {
  const hit = findAllElements(slot.props.children, (element) => {
    const value = element.props.className
    return typeof value === 'string' && value.split(/\s+/).includes('dsh-ai-usage-barHoverHit')
  })[0]
  assert.ok(hit, 'the slot renders a hover hit rect')
  return hit
}

function setup(series: unknown[], overrides: Record<string, unknown> = {}) {
  const hooks = createHooks()
  const load = createLoader(hooks.react, createJsxRuntime())
  const { UsageBarChart } = load(path.join(projectRoot, 'src/client/components/UsageBarChart.tsx')).exports as {
    UsageBarChart: (props: unknown) => unknown
  }
  const props: Record<string, unknown> = {
    series,
    granularity: 'hour',
    metric: 'tokens',
    costCoverage: 'full',
    t,
    ...overrides,
  }
  return {
    hooks,
    props,
    render: () => hooks.render(UsageBarChart, props),
    rerender: (next: Record<string, unknown>) => hooks.render(UsageBarChart, { ...props, ...next }),
  }
}

function pointerDownEvent(clientX: number, overrides: Record<string, unknown> = {}) {
  return {
    button: 0,
    clientX,
    currentTarget: {
      ownerSVGElement: {
        getBoundingClientRect: () => ({ left: 0, width: 720 }),
      },
    },
    preventDefault() {},
    ...overrides,
  }
}

function pointerEvent(clientX: number) {
  return { clientX, preventDefault() {} }
}

test('dragging past the threshold previews the brush, hides the tooltip, and commits on release', () => {
  const browser = installFakeBrowser()
  const timers = installFakeTimers()
  try {
    const series = Array.from({ length: 8 }, (_, index) => makePoint(index))
    const changes: unknown[] = []
    const { render, hooks } = setup(series, {
      onBrushChange: (selection: unknown) => { changes.push(selection) },
    })
    let tree = render()
    const slotWidth = 640 / 8
    const centerOf = (index: number): number => 64 + (index + 0.5) * slotWidth
    const startX = centerOf(1)

    // Hover a bar past the delay: its tooltip is visible before the drag starts.
    slotHoverHit(byClass(tree, 'dsh-ai-usage-barSlot')[1]!).props.onPointerEnter()
    timers.tick(350)
    tree = render()
    assert.equal(byClass(tree, 'dsh-ai-usage-tooltip').length, 1)

    byClass(tree, 'dsh-ai-usage-barSlot')[1]!.props.onPointerDown(pointerDownEvent(startX))
    assert.equal(browser.windowListeners.bubble.get('pointermove')?.size, 1)
    assert.equal(browser.windowListeners.bubble.get('pointerup')?.size, 1)
    assert.equal(browser.windowListeners.bubble.get('pointercancel')?.size, 1)

    // Pressing left mouse cancels the tooltip immediately while movement within
    // the 6px threshold shows no brush yet.
    browser.dispatch('pointermove', pointerEvent(startX + 6))
    tree = render()
    assert.equal(byClass(tree, 'dsh-ai-usage-brushLine').length, 0)
    assert.equal(byClass(tree, 'dsh-ai-usage-brushOverlay').length, 0)
    assert.equal(byClass(tree, 'dsh-ai-usage-tooltip').length, 0)

    // Moving onto bucket 2 enters brush mode: preview lines/overlay appear, the
    // tooltip is hidden, and every bar outside the preview range is dimmed.
    browser.dispatch('pointermove', pointerEvent(centerOf(2)))
    tree = render()
    const lines = byClass(tree, 'dsh-ai-usage-brushLine')
    assert.equal(lines.length, 2)
    assert.equal(Number(lines[0]!.props.x1), 64 + 1 * slotWidth)
    assert.equal(Number(lines[1]!.props.x1), 64 + 3 * slotWidth)
    const overlay = byClass(tree, 'dsh-ai-usage-brushOverlay')[0]!
    assert.equal(Number(overlay.props.x), 64 + 1 * slotWidth)
    assert.equal(Number(overlay.props.width), 2 * slotWidth)
    assert.equal(Number(overlay.props.y), 16)
    assert.equal(Number(overlay.props.height), 216)
    assert.equal(byClass(tree, 'dsh-ai-usage-tooltip').length, 0)
    const bars = byClass(tree, 'dsh-ai-usage-bar')
    assert.equal(bars.length, 8)
    assert.deepEqual(
      bars.map(bar => hasClass(bar, 'dsh-ai-usage-barSlotDimmed')),
      [true, false, false, true, true, true, true, true],
    )

    browser.dispatch('pointerup', pointerEvent(centerOf(2)))
    tree = render()
    assert.equal(changes.length, 1)
    assert.deepEqual(changes[0], {
      startIndex: 1,
      endIndex: 2,
      startMs: series[1]!.bucketMs,
      endMs: series[2]!.bucketMs + HOUR_MS - 1,
    })
    assert.equal(browser.windowListeners.bubble.get('pointermove')?.size ?? 0, 0,
      'drag listeners are removed after release')
    assert.equal(byClass(tree, 'dsh-ai-usage-brushLine').length, 0,
      'the preview clears once the parent owns the selection')
    assert.equal(byClass(tree, 'dsh-ai-usage-barSlotDimmed').length, 0)
    hooks.dispose()
  } finally {
    timers.restore()
    browser.restore()
  }
})

test('releasing below the drag threshold neither commits a brush nor breaks day double-click drilldown', () => {
  const browser = installFakeBrowser()
  try {
    const series = [makePoint(0), makePoint(1), makePoint(2)]
    const changes: unknown[] = []
    const drills: number[] = []
    const { render, hooks } = setup(series, {
      granularity: 'day',
      onDayDoubleClick: (bucketStartMs: number) => { drills.push(bucketStartMs) },
      onBrushChange: (selection: unknown) => { changes.push(selection) },
    })
    const tree = render()
    const slotWidth = 640 / 3
    const startX = 64 + 0.5 * slotWidth

    byClass(tree, 'dsh-ai-usage-barSlot')[0]!.props.onPointerDown(pointerDownEvent(startX))
    browser.dispatch('pointermove', pointerEvent(startX + 4))
    browser.dispatch('pointerup', pointerEvent(startX + 4))
    assert.deepEqual(changes, [])
    const afterRelease = render()
    assert.equal(byClass(afterRelease, 'dsh-ai-usage-brushLine').length, 0)

    const doubleClick = byClass(afterRelease, 'dsh-ai-usage-barSlot')[0]!.props.onDoubleClick
    assert.equal(typeof doubleClick, 'function')
    doubleClick()
    assert.deepEqual(drills, [series[0]!.bucketMs])
    hooks.dispose()
  } finally {
    browser.restore()
  }
})

test('brush drags clamp to the first/last bucket and daily selections end at local midnight', () => {
  const browser = installFakeBrowser()
  try {
    const series = [0, 1, 2, 3, 4].map(index => ({
      ...makePoint(index),
      bucketMs: new Date(2025, 0, 15 + index, 0, 0, 0, 0).getTime(),
    }))
    const changes: Array<Record<string, number>> = []
    const { render, hooks } = setup(series, {
      granularity: 'day',
      onDayDoubleClick: () => {},
      onBrushChange: (selection: Record<string, number> | null) => {
        if (selection !== null) changes.push(selection)
      },
    })
    let tree = render()
    const slotWidth = 640 / 5
    const centerOf = (index: number): number => 64 + (index + 0.5) * slotWidth

    // Drag far past the right edge: clamp the end bucket to the last day.
    byClass(tree, 'dsh-ai-usage-barSlot')[2]!.props.onPointerDown(pointerDownEvent(centerOf(2)))
    browser.dispatch('pointermove', pointerEvent(5000))
    browser.dispatch('pointerup', pointerEvent(5000))
    assert.deepEqual(changes.at(-1), {
      startIndex: 2,
      endIndex: 4,
      startMs: series[2]!.bucketMs,
      endMs: new Date(2025, 0, 19, 23, 59, 59, 999).getTime(),
    })

    // Drag far past the left edge: clamp the end bucket to the first day.
    tree = render()
    byClass(tree, 'dsh-ai-usage-barSlot')[3]!.props.onPointerDown(pointerDownEvent(centerOf(3)))
    browser.dispatch('pointermove', pointerEvent(-500))
    browser.dispatch('pointerup', pointerEvent(-500))
    assert.deepEqual(changes.at(-1), {
      startIndex: 0,
      endIndex: 3,
      startMs: series[0]!.bucketMs,
      endMs: new Date(2025, 0, 18, 23, 59, 59, 999).getTime(),
    })

    // Day double-click drilldown remains wired after a drag.
    tree = render()
    assert.equal(typeof byClass(tree, 'dsh-ai-usage-barSlot')[0]!.props.onDoubleClick, 'function')
    hooks.dispose()
  } finally {
    browser.restore()
  }
})

test('clicking outside clears a locked brush, clicking inside keeps it, dragging replaces it, and pointercancel discards the preview', () => {
  const browser = installFakeBrowser()
  try {
    const series = Array.from({ length: 6 }, (_, index) => makePoint(index))
    const changes: Array<unknown> = []
    const locked = {
      startIndex: 2,
      endIndex: 3,
      startMs: series[2]!.bucketMs,
      endMs: series[3]!.bucketMs + HOUR_MS - 1,
    }
    const { render, hooks } = setup(series, {
      brushSelection: locked,
      onBrushChange: (selection: unknown) => { changes.push(selection) },
    })
    let tree = render()
    const slotWidth = 640 / 6
    const centerOf = (index: number): number => 64 + (index + 0.5) * slotWidth

    // A simple click inside the locked selection keeps it (reserved for a
    // double-click zoom).
    byClass(tree, 'dsh-ai-usage-barSlot')[2]!.props.onPointerDown(pointerDownEvent(centerOf(2)))
    browser.dispatch('pointerup', pointerEvent(centerOf(2)))
    assert.deepEqual(changes, [])
    tree = render()
    assert.equal(byClass(tree, 'dsh-ai-usage-brushLine').length, 2)

    // A simple click outside the locked selection clears it.
    byClass(tree, 'dsh-ai-usage-barSlot')[0]!.props.onPointerDown(pointerDownEvent(centerOf(0)))
    browser.dispatch('pointerup', pointerEvent(centerOf(0)))
    assert.deepEqual(changes, [null])

    // A new horizontal drag overrides the selection.
    tree = render()
    byClass(tree, 'dsh-ai-usage-barSlot')[0]!.props.onPointerDown(pointerDownEvent(centerOf(0)))
    browser.dispatch('pointermove', pointerEvent(centerOf(4)))
    browser.dispatch('pointerup', pointerEvent(centerOf(4)))
    assert.deepEqual(changes.at(-1), {
      startIndex: 0,
      endIndex: 4,
      startMs: series[0]!.bucketMs,
      endMs: series[4]!.bucketMs + HOUR_MS - 1,
    })

    // Cancelling a drag discards it without committing or clearing.
    const beforeCancel = changes.length
    tree = render()
    byClass(tree, 'dsh-ai-usage-barSlot')[1]!.props.onPointerDown(pointerDownEvent(centerOf(1)))
    browser.dispatch('pointermove', pointerEvent(centerOf(3)))
    browser.dispatch('pointercancel', pointerEvent(centerOf(3)))
    tree = render()
    assert.equal(changes.length, beforeCancel)
    assert.equal(browser.windowListeners.bubble.get('pointermove')?.size ?? 0, 0)
    assert.equal(byClass(tree, 'dsh-ai-usage-brushLine').length, 2,
      'the controlled selection stays rendered after a cancelled drag')

    // Non-left buttons do not start a brush drag.
    tree = render()
    byClass(tree, 'dsh-ai-usage-barSlot')[0]!.props.onPointerDown(
      pointerDownEvent(centerOf(0), { button: 2 }),
    )
    assert.equal(browser.windowListeners.bubble.get('pointermove')?.size ?? 0, 0)
    hooks.dispose()
  } finally {
    browser.restore()
  }
})

test('double-clicking inside a locked selection requests a zoom without clearing or drilling', () => {
  const browser = installFakeBrowser()
  try {
    const series = Array.from({ length: 6 }, (_, index) => makePoint(index))
    const changes: Array<unknown> = []
    const zooms: Array<unknown> = []
    const drills: number[] = []
    const locked = {
      startIndex: 2,
      endIndex: 3,
      startMs: series[2]!.bucketMs,
      endMs: series[3]!.bucketMs + HOUR_MS - 1,
    }
    const setupHour = setup(series, {
      brushSelection: locked,
      onBrushChange: (selection: unknown) => { changes.push(selection) },
      onBrushDoubleClick: (selection: unknown) => { zooms.push(selection) },
      onDrilldownBack: () => {},
    })
    let tree = setupHour.render()
    const slotWidth = 640 / 6
    const centerOf = (index: number): number => 64 + (index + 0.5) * slotWidth

    // Clicking inside the selection once never clears it.
    byClass(tree, 'dsh-ai-usage-barSlot')[2]!.props.onPointerDown(pointerDownEvent(centerOf(2)))
    browser.dispatch('pointerup', pointerEvent(centerOf(2)))
    assert.deepEqual([...changes], [])

    // Double-clicking inside the locked selection zooms to it.
    tree = setupHour.render()
    assert.equal(typeof byClass(tree, 'dsh-ai-usage-barSlot')[2]!.props.onDoubleClick, 'function')
    byClass(tree, 'dsh-ai-usage-barSlot')[2]!.props.onDoubleClick()
    assert.deepEqual([...zooms], [locked])
    assert.deepEqual([...changes], [])
    setupHour.hooks.dispose()

    // Clicking outside clears; the trailing dblclick is suppressed.
    const outside = setup(series, {
      brushSelection: locked,
      onBrushChange: (selection: unknown) => { changes.push(selection) },
      onBrushDoubleClick: (selection: unknown) => { zooms.push(selection) },
      onDayDoubleClick: (bucketStartMs: number) => { drills.push(bucketStartMs) },
      granularity: 'day',
    })
    tree = outside.render()
    const daySlots = byClass(tree, 'dsh-ai-usage-barSlot')
    daySlots[0]!.props.onPointerDown(pointerDownEvent(centerOf(0)))
    browser.dispatch('pointerup', pointerEvent(centerOf(0)))
    assert.deepEqual([...changes], [null])
    tree = outside.rerender({ brushSelection: null })
    byClass(tree, 'dsh-ai-usage-barSlot')[0]!.props.onDoubleClick()
    assert.deepEqual([...drills], [], 'the outside clearing click consumes the trailing double-click')
    outside.hooks.dispose()

    // Without a zoom handler, double-clicking an active selection does nothing.
    const noZoom = setup(series, {
      brushSelection: locked,
      onBrushChange: () => {},
      onDayDoubleClick: (bucketStartMs: number) => { drills.push(bucketStartMs) },
      granularity: 'day',
    })
    tree = noZoom.render()
    byClass(tree, 'dsh-ai-usage-barSlot')[2]!.props.onDoubleClick()
    assert.deepEqual([...drills], [])
    assert.deepEqual([...zooms], [locked])
    noZoom.hooks.dispose()
  } finally {
    browser.restore()
  }
})

test('a controlled brush renders two edge lines, shades the range, and dims only bars outside it', () => {
  const sources = (index: number) => [
    makeSource('pa', 'model-a', 100 + index, 1),
    makeSource('pb', 'model-b', 50, 0.5),
  ]
  const series = Array.from({ length: 5 }, (_, index) => makeSourcePoint(index, sources(index)))
  const locked = {
    startIndex: 1,
    endIndex: 3,
    startMs: series[1]!.bucketMs,
    endMs: series[3]!.bucketMs + HOUR_MS - 1,
  }
  const { render, hooks } = setup(series, { brushSelection: locked })
  let tree = render()
  const slotWidth = 640 / 5

  const lines = byClass(tree, 'dsh-ai-usage-brushLine')
  assert.equal(lines.length, 2)
  assert.deepEqual(lines.map(line => Number(line.props.x1)), [
    64 + 1 * slotWidth,
    64 + 4 * slotWidth,
  ])
  for (const line of lines) {
    assert.equal(line.props.x2, line.props.x1)
    assert.equal(Number(line.props.y1), 16)
    assert.equal(Number(line.props.y2), 232)
  }
  const overlay = byClass(tree, 'dsh-ai-usage-brushOverlay')[0]!
  assert.equal(Number(overlay.props.x), 64 + 1 * slotWidth)
  assert.equal(Number(overlay.props.width), 3 * slotWidth)
  assert.equal(Number(overlay.props.height), 216)

  // One bar per bucket (two segments each); buckets 0 and 4 are outside.
  const segments = byClass(tree, 'dsh-ai-usage-barSegment')
  assert.equal(segments.length, 10)
  const dimmedByBucket = Array.from({ length: 5 }, (_, bucket) => (
    segments.slice(bucket * 2, bucket * 2 + 2).map(segment => hasClass(segment, 'dsh-ai-usage-barSlotDimmed'))
  ))
  assert.deepEqual(dimmedByBucket, [
    [true, true],
    [false, false],
    [false, false],
    [false, false],
    [true, true],
  ])

  // Legend hover highlight coexists: matching segments inside the range keep
  // normal brightness, while matching segments outside stay dimmed.
  byClass(tree, 'dsh-ai-usage-chartLegendTrigger')[0]!.props.onPointerEnter()
  tree = render()
  const hovered = byClass(tree, 'dsh-ai-usage-barSegment')
  const highlighted = hovered.filter(segment => hasClass(segment, 'dsh-ai-usage-barSegmentHighlight'))
  const legendDimmed = hovered.filter(segment => hasClass(segment, 'dsh-ai-usage-barSegmentDim'))
  assert.ok(highlighted.length > 0)
  assert.ok(legendDimmed.length > 0)
  const highlightedBucket = (segment: JsxElement): number => (
    Math.round((Number(segment.props.x) - (64 + (slotWidth - 36) / 2)) / slotWidth)
  )
  for (const segment of highlighted) {
    const bucket = highlightedBucket(segment)
    const inside = bucket >= 1 && bucket <= 3
    assert.equal(
      hasClass(segment, 'dsh-ai-usage-barSlotDimmed'),
      !inside,
      `highlighted bucket ${bucket} keeps the brush dimming rule`,
    )
  }
  // Outside the brush no segment gains a legend hover class: all outside
  // segments keep only the uniform slot dimming. Inside, matching segments
  // highlight and the rest dim.
  for (const bucket of [0, 4]) {
    const outside = hovered.slice(bucket * 2, bucket * 2 + 2)
    for (const segment of outside) {
      assert.equal(hasClass(segment, 'dsh-ai-usage-barSegmentHighlight'), false,
        `outside bucket ${bucket} is never highlighted by legend hover`)
      assert.equal(hasClass(segment, 'dsh-ai-usage-barSegmentDim'), false,
        `outside bucket ${bucket} never gets an extra legend hover dim class`)
      assert.equal(hasClass(segment, 'dsh-ai-usage-barSlotDimmed'), true,
        `outside bucket ${bucket} keeps its uniform brush dimming`)
    }
  }
  for (const bucket of [1, 2, 3]) {
    const inside = hovered.slice(bucket * 2, bucket * 2 + 2)
    assert.equal(
      inside.filter(segment => hasClass(segment, 'dsh-ai-usage-barSegmentHighlight')).length,
      1,
      `inside bucket ${bucket} highlights the hovered source`,
    )
    assert.equal(
      inside.filter(segment => hasClass(segment, 'dsh-ai-usage-barSegmentDim')).length,
      1,
      `inside bucket ${bucket} dims the other source`,
    )
    for (const segment of inside) {
      assert.equal(hasClass(segment, 'dsh-ai-usage-barSlotDimmed'), false)
    }
  }
  assert.equal(byClass(tree, 'dsh-ai-usage-tooltip').length, 0)

  assert.match(CHART_CSS, /\.dsh-ai-usage-brushOverlay\s*\{[^}]*fill:\s*var\(--dsw-[^)]+\)/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-brushOverlay\s*\{[^}]*pointer-events:\s*none/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-brushLine\s*\{[^}]*stroke:\s*var\(--dsw-[^)]+\)/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-brushLine\s*\{[^}]*stroke-width:/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-brushLine\s*\{[^}]*pointer-events:\s*none/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-bar\.dsh-ai-usage-barSlotDimmed\s*\{[^}]*opacity:\s*0\.3/)
  hooks.dispose()
})

test('brush preview and selection render no floating capsule inside the chart', () => {
  const browser = installFakeBrowser()
  try {
    const series = Array.from({ length: 4 }, (_, index) => makePoint(index))
    const { render, hooks } = setup(series, { onBrushChange: () => {} })
    let tree = render()
    const slotWidth = 640 / 4
    const startX = 64 + 0.5 * slotWidth
    byClass(tree, 'dsh-ai-usage-barSlot')[0]!.props.onPointerDown(pointerDownEvent(startX))
    browser.dispatch('pointermove', pointerEvent(64 + 2.5 * slotWidth))
    tree = render()
    assert.ok(byClass(tree, 'dsh-ai-usage-brushLine').length === 2)
    assert.equal(findAllElements(tree, element => element.type === 'button').length, 0,
      'the chart panel has no buttons now that the metric toggle lives in FilterBar')
    assert.doesNotMatch(collectText(tree), /brus/i)
    hooks.dispose()
  } finally {
    browser.restore()
  }
})

function pressHandle(handle: JsxElement, clientX: number): number {
  let stopped = 0
  handle.props.onPointerDown(pointerDownEvent(clientX, {
    stopPropagation: () => { stopped += 1 },
  }))
  return stopped
}

test('brush boundary labels stack cross-day dates/times and fall back to interval lengths when narrow', () => {
  const browser = installFakeBrowser()
  try {
    const hours = [8, 9, 10, 11].map((hour, index) => ({
      ...makePoint(index),
      bucketMs: new Date(2025, 0, 15, hour, 0, 0, 0).getTime(),
    }))
    const locked = {
      startIndex: 1,
      endIndex: 3,
      startMs: hours[1]!.bucketMs,
      endMs: hours[3]!.bucketMs + HOUR_MS - 1,
    }
    const setupLocked = setup(hours, { granularity: 'hour', brushSelection: locked })
    let tree = setupLocked.render()
    let labels = byClass(tree, 'dsh-ai-usage-brushLabel')
    assert.equal(labels.length, 2)
    assert.deepEqual(labels.map(label => collectText(label)), ['09:00', '11:00'])
    assert.ok(hasClass(labels[0]!, 'dsh-ai-usage-brushLabelStart'))
    assert.ok(hasClass(labels[1]!, 'dsh-ai-usage-brushLabelEnd'))
    const container = byClass(tree, 'dsh-ai-usage-brushLabels')[0]!
    assert.equal(container.props.style.width, `${3 * (640 / 4)}px`)
    assert.equal(container.props.style.height, '216px')
    setupLocked.hooks.dispose()

    // A single-bucket selection renders exactly one centered interval length.
    const single = {
      startIndex: 2,
      endIndex: 2,
      startMs: hours[2]!.bucketMs,
      endMs: hours[2]!.bucketMs + HOUR_MS - 1,
    }
    const setupSingle = setup(hours, { granularity: 'hour', brushSelection: single })
    tree = setupSingle.render()
    labels = byClass(tree, 'dsh-ai-usage-brushLabel')
    assert.equal(labels.length, 1)
    assert.equal(collectText(labels[0]!), '1h')
    assert.ok(hasClass(labels[0]!, 'dsh-ai-usage-brushLabelSingle'))
    setupSingle.hooks.dispose()

    // Daily buckets use MM-DD for both edges.
    const days = [15, 16, 17].map((day, index) => ({
      ...makePoint(index),
      bucketMs: new Date(2025, 0, day, 0, 0, 0, 0).getTime(),
    }))
    const dayLocked = {
      startIndex: 0,
      endIndex: 2,
      startMs: days[0]!.bucketMs,
      endMs: new Date(2025, 0, 17, 23, 59, 59, 999).getTime(),
    }
    const setupDays = setup(days, { granularity: 'day', brushSelection: dayLocked })
    tree = setupDays.render()
    labels = byClass(tree, 'dsh-ai-usage-brushLabel')
    assert.deepEqual(labels.map(label => collectText(label)), ['01-15', '01-17'])
    setupDays.hooks.dispose()

    // A single daily bucket falls back to its one-day interval length.
    const daySingle = {
      startIndex: 1,
      endIndex: 1,
      startMs: days[1]!.bucketMs,
      endMs: new Date(2025, 0, 16, 23, 59, 59, 999).getTime(),
    }
    const setupDaySingle = setup(days, { granularity: 'day', brushSelection: daySingle })
    tree = setupDaySingle.render()
    labels = byClass(tree, 'dsh-ai-usage-brushLabel')
    assert.equal(labels.length, 1)
    assert.equal(collectText(labels[0]!), '1d')
    assert.ok(hasClass(labels[0]!, 'dsh-ai-usage-brushLabelSingle'))
    setupDaySingle.hooks.dispose()

    // Hourly selections spanning local days split date (above the top line)
    // and time (inside the selection top) on both sides.
    const crossing = [23, 24, 25].map((hour, index) => ({
      ...makePoint(index),
      bucketMs: new Date(2025, 0, 15, hour, 0, 0, 0).getTime(),
    }))
    const crossLocked = {
      startIndex: 0,
      endIndex: 1,
      startMs: crossing[0]!.bucketMs,
      endMs: crossing[1]!.bucketMs + HOUR_MS - 1,
    }
    const setupCross = setup(crossing, { granularity: 'hour', brushSelection: crossLocked })
    tree = setupCross.render()
    labels = byClass(tree, 'dsh-ai-usage-brushLabel')
    assert.deepEqual(labels.map(label => collectText(label)), ['01-15', '23:00', '01-16', '00:00'])
    assert.ok(hasClass(labels[0]!, 'dsh-ai-usage-brushLabelStart'))
    assert.ok(hasClass(labels[1]!, 'dsh-ai-usage-brushLabelInside'))
    assert.ok(hasClass(labels[1]!, 'dsh-ai-usage-brushLabelStart'))
    assert.ok(hasClass(labels[2]!, 'dsh-ai-usage-brushLabelEnd'))
    assert.ok(hasClass(labels[3]!, 'dsh-ai-usage-brushLabelInside'))
    assert.ok(hasClass(labels[3]!, 'dsh-ai-usage-brushLabelEnd'))
    setupCross.hooks.dispose()

    // A selection too narrow for both edge labels falls back to its interval length.
    const narrowSeries = Array.from({ length: 100 }, (_, index) => ({
      ...makePoint(index),
      bucketMs: new Date(2025, 0, 15, index, 0, 0, 0).getTime(),
    }))
    const narrowLocked = {
      startIndex: 10,
      endIndex: 11,
      startMs: narrowSeries[10]!.bucketMs,
      endMs: narrowSeries[11]!.bucketMs + HOUR_MS - 1,
    }
    const setupNarrow = setup(narrowSeries, { granularity: 'hour', brushSelection: narrowLocked })
    tree = setupNarrow.render()
    labels = byClass(tree, 'dsh-ai-usage-brushLabel')
    assert.equal(labels.length, 1)
    assert.equal(collectText(labels[0]!), '2h')
    assert.ok(hasClass(labels[0]!, 'dsh-ai-usage-brushLabelSingle'))
    setupNarrow.hooks.dispose()

    const narrowDays = Array.from({ length: 100 }, (_, index) => ({
      ...makePoint(index),
      bucketMs: new Date(2025, 0, 1 + index, 0, 0, 0, 0).getTime(),
    }))
    const narrowDayLocked = {
      startIndex: 10,
      endIndex: 12,
      startMs: narrowDays[10]!.bucketMs,
      endMs: new Date(2025, 0, 1 + 12, 23, 59, 59, 999).getTime(),
    }
    const setupNarrowDays = setup(narrowDays, { granularity: 'day', brushSelection: narrowDayLocked })
    tree = setupNarrowDays.render()
    labels = byClass(tree, 'dsh-ai-usage-brushLabel')
    assert.equal(labels.length, 1)
    assert.equal(collectText(labels[0]!), '3d')
    assert.ok(hasClass(labels[0]!, 'dsh-ai-usage-brushLabelSingle'))
    setupNarrowDays.hooks.dispose()

    // Dragging a new selection previews labels as well.
    const setupPreview = setup(hours, { granularity: 'hour', onBrushChange: () => {} })
    tree = setupPreview.render()
    const slotWidth = 640 / 4
    byClass(tree, 'dsh-ai-usage-barSlot')[0]!.props.onPointerDown(
      pointerDownEvent(64 + 0.5 * slotWidth),
    )
    browser.dispatch('pointermove', pointerEvent(64 + 2.5 * slotWidth))
    tree = setupPreview.render()
    labels = byClass(tree, 'dsh-ai-usage-brushLabel')
    assert.deepEqual(labels.map(label => collectText(label)), ['08:00', '10:00'])
    setupPreview.hooks.dispose()

    assert.match(CHART_CSS, /\.dsh-ai-usage-brushLabel\s*\{[^}]*font-size:\s*10px/)
    assert.match(CHART_CSS, /\.dsh-ai-usage-brushLabel\s*\{[^}]*line-height:\s*1\.2/)
    assert.match(CHART_CSS, /\.dsh-ai-usage-brushLabel\s*\{[^}]*font-variant-numeric:\s*tabular-nums/)
    assert.match(CHART_CSS, /\.dsh-ai-usage-brushLabel\s*\{[^}]*bottom:\s*calc\(100% \+ 2px\)/)
    assert.match(CHART_CSS, /\.dsh-ai-usage-brushLabel\s*\{[^}]*pointer-events:\s*none/)
    assert.match(CHART_CSS, /\.dsh-ai-usage-brushLabel\s*\{[^}]*user-select:\s*none/)
    assert.match(CHART_CSS, /\.dsh-ai-usage-brushLabelInside\s*\{[^}]*top:\s*2px/)
    assert.match(CHART_CSS, /\.dsh-ai-usage-brushLabelInside\s*\{[^}]*bottom:\s*auto/)
    assert.match(CHART_CSS, /\.dsh-ai-usage-brushLabelStart\s*\{[^}]*left:\s*2px/)
    assert.match(CHART_CSS, /\.dsh-ai-usage-brushLabelEnd\s*\{[^}]*right:\s*2px/)
    assert.match(CHART_CSS, /\.dsh-ai-usage-brushLabels\s*\{[^}]*overflow:\s*visible/)
    assert.match(CHART_CSS, /\.dsh-ai-usage-brushHandle\s*\{[^}]*cursor:\s*ew-resize/)
    assert.match(CHART_CSS, /\.dsh-ai-usage-brushLineActive[^{]*\{[^}]*stroke-width:\s*2\.5/)
  } finally {
    browser.restore()
  }
})

test('dragging the left brush handle adjusts only the left boundary and flips past the right edge', () => {
  const browser = installFakeBrowser()
  try {
    const series = Array.from({ length: 8 }, (_, index) => makePoint(index))
    const changes: Array<Record<string, number>> = []
    let locked: Record<string, number> = {
      startIndex: 2,
      endIndex: 4,
      startMs: series[2]!.bucketMs,
      endMs: series[4]!.bucketMs + HOUR_MS - 1,
    }
    const { render, rerender, hooks } = setup(series, {
      brushSelection: locked,
      onBrushChange: (selection: Record<string, number> | null) => {
        if (selection !== null) changes.push(selection)
      },
    })
    let tree = render()
    const slotWidth = 640 / 8
    const centerOf = (index: number): number => 64 + (index + 0.5) * slotWidth

    // Drag the left edge left: the right edge stays on bucket 4.
    let handles = byClass(tree, 'dsh-ai-usage-brushHandle')
    assert.equal(handles.length, 2)
    assert.equal(pressHandle(handles[0]!, 64 + 2 * slotWidth), 1,
      'handle press stops propagation before the slot handler')
    browser.dispatch('pointermove', pointerEvent(centerOf(1)))
    tree = render()
    let lines = byClass(tree, 'dsh-ai-usage-brushLine')
    assert.equal(Number(lines[0]!.props.x1), 64 + 1 * slotWidth)
    assert.equal(Number(lines[1]!.props.x1), 64 + 5 * slotWidth)
    browser.dispatch('pointerup', pointerEvent(centerOf(1)))
    tree = render()
    assert.deepEqual(changes.at(-1), {
      startIndex: 1,
      endIndex: 4,
      startMs: series[1]!.bucketMs,
      endMs: series[4]!.bucketMs + HOUR_MS - 1,
    })

    // Drag the left edge right (still inside the range): only the left edge moves.
    locked = changes.at(-1)!
    tree = rerender({ brushSelection: locked })
    handles = byClass(tree, 'dsh-ai-usage-brushHandle')
    pressHandle(handles[0]!, 64 + 1 * slotWidth)
    browser.dispatch('pointermove', pointerEvent(centerOf(3)))
    tree = render()
    lines = byClass(tree, 'dsh-ai-usage-brushLine')
    assert.equal(Number(lines[0]!.props.x1), 64 + 3 * slotWidth)
    assert.equal(Number(lines[1]!.props.x1), 64 + 5 * slotWidth)
    browser.dispatch('pointerup', pointerEvent(centerOf(3)))
    tree = render()
    assert.deepEqual(changes.at(-1), {
      startIndex: 3,
      endIndex: 4,
      startMs: series[3]!.bucketMs,
      endMs: series[4]!.bucketMs + HOUR_MS - 1,
    })

    // Drag the left edge past the right edge: the selection flips naturally.
    locked = changes.at(-1)!
    tree = rerender({ brushSelection: locked })
    handles = byClass(tree, 'dsh-ai-usage-brushHandle')
    pressHandle(handles[0]!, 64 + 3 * slotWidth)
    browser.dispatch('pointermove', pointerEvent(centerOf(6)))
    tree = render()
    lines = byClass(tree, 'dsh-ai-usage-brushLine')
    assert.equal(Number(lines[0]!.props.x1), 64 + 4 * slotWidth)
    assert.equal(Number(lines[1]!.props.x1), 64 + 7 * slotWidth)
    browser.dispatch('pointerup', pointerEvent(centerOf(6)))
    tree = render()
    assert.deepEqual(changes.at(-1), {
      startIndex: 4,
      endIndex: 6,
      startMs: series[4]!.bucketMs,
      endMs: series[6]!.bucketMs + HOUR_MS - 1,
    })
    hooks.dispose()
  } finally {
    browser.restore()
  }
})

test('dragging the right brush handle adjusts only the right boundary and flips past the left edge', () => {
  const browser = installFakeBrowser()
  try {
    const series = Array.from({ length: 8 }, (_, index) => makePoint(index))
    const changes: Array<Record<string, number>> = []
    let locked: Record<string, number> = {
      startIndex: 1,
      endIndex: 4,
      startMs: series[1]!.bucketMs,
      endMs: series[4]!.bucketMs + HOUR_MS - 1,
    }
    const { render, rerender, hooks } = setup(series, {
      brushSelection: locked,
      onBrushChange: (selection: Record<string, number> | null) => {
        if (selection !== null) changes.push(selection)
      },
    })
    let tree = render()
    const slotWidth = 640 / 8
    const centerOf = (index: number): number => 64 + (index + 0.5) * slotWidth

    // Drag the right edge left: the left edge stays on bucket 1.
    let handles = byClass(tree, 'dsh-ai-usage-brushHandle')
    assert.equal(pressHandle(handles[1]!, 64 + 5 * slotWidth), 1)
    browser.dispatch('pointermove', pointerEvent(centerOf(2)))
    tree = render()
    let lines = byClass(tree, 'dsh-ai-usage-brushLine')
    assert.equal(Number(lines[0]!.props.x1), 64 + 1 * slotWidth)
    assert.equal(Number(lines[1]!.props.x1), 64 + 3 * slotWidth)
    browser.dispatch('pointerup', pointerEvent(centerOf(2)))
    tree = render()
    assert.deepEqual(changes.at(-1), {
      startIndex: 1,
      endIndex: 2,
      startMs: series[1]!.bucketMs,
      endMs: series[2]!.bucketMs + HOUR_MS - 1,
    })

    // Drag the right edge right: only the right edge grows.
    locked = changes.at(-1)!
    tree = rerender({ brushSelection: locked })
    handles = byClass(tree, 'dsh-ai-usage-brushHandle')
    pressHandle(handles[1]!, 64 + 3 * slotWidth)
    browser.dispatch('pointermove', pointerEvent(centerOf(5)))
    tree = render()
    lines = byClass(tree, 'dsh-ai-usage-brushLine')
    assert.equal(Number(lines[0]!.props.x1), 64 + 1 * slotWidth)
    assert.equal(Number(lines[1]!.props.x1), 64 + 6 * slotWidth)
    browser.dispatch('pointerup', pointerEvent(centerOf(5)))
    tree = render()
    assert.deepEqual(changes.at(-1), {
      startIndex: 1,
      endIndex: 5,
      startMs: series[1]!.bucketMs,
      endMs: series[5]!.bucketMs + HOUR_MS - 1,
    })

    // Drag the right edge past the left edge: the selection flips naturally.
    locked = changes.at(-1)!
    tree = rerender({ brushSelection: locked })
    handles = byClass(tree, 'dsh-ai-usage-brushHandle')
    pressHandle(handles[1]!, 64 + 6 * slotWidth)
    browser.dispatch('pointermove', pointerEvent(centerOf(0)))
    tree = render()
    lines = byClass(tree, 'dsh-ai-usage-brushLine')
    assert.equal(Number(lines[0]!.props.x1), 64)
    assert.equal(Number(lines[1]!.props.x1), 64 + 2 * slotWidth)
    browser.dispatch('pointerup', pointerEvent(centerOf(0)))
    tree = render()
    assert.deepEqual(changes.at(-1), {
      startIndex: 0,
      endIndex: 1,
      startMs: series[0]!.bucketMs,
      endMs: series[1]!.bucketMs + HOUR_MS - 1,
    })
    hooks.dispose()
  } finally {
    browser.restore()
  }
})

test('handle presses refine without the 6px threshold while clicks and cancels keep the selection', () => {
  const browser = installFakeBrowser()
  try {
    const series = Array.from({ length: 8 }, (_, index) => makePoint(index))
    const changes: Array<unknown> = []
    const locked = {
      startIndex: 2,
      endIndex: 4,
      startMs: series[2]!.bucketMs,
      endMs: series[4]!.bucketMs + HOUR_MS - 1,
    }
    const { render, hooks } = setup(series, {
      brushSelection: locked,
      onBrushChange: (selection: unknown) => { changes.push(selection) },
    })
    let tree = render()
    const slotWidth = 640 / 8
    let handles = byClass(tree, 'dsh-ai-usage-brushHandle')

    // Hovering a handle highlights only its edge line.
    handles[0]!.props.onPointerEnter()
    tree = render()
    assert.ok(hasClass(byClass(tree, 'dsh-ai-usage-brushLine')[0]!, 'dsh-ai-usage-brushLineActive'))
    handles = byClass(tree, 'dsh-ai-usage-brushHandle')
    handles[0]!.props.onPointerLeave()
    tree = render()
    assert.equal(byClass(tree, 'dsh-ai-usage-brushLineActive').length, 0)

    // Pressing and releasing a handle without moving keeps the selection intact.
    handles = byClass(tree, 'dsh-ai-usage-brushHandle')
    pressHandle(handles[0]!, 64 + 2 * slotWidth)
    browser.dispatch('pointerup', pointerEvent(64 + 2 * slotWidth))
    tree = render()
    assert.deepEqual(changes, [])
    assert.equal(byClass(tree, 'dsh-ai-usage-brushLine').length, 2)
    assert.equal(Number(byClass(tree, 'dsh-ai-usage-brushLine')[0]!.props.x1), 64 + 2 * slotWidth)

    handles = byClass(tree, 'dsh-ai-usage-brushHandle')
    pressHandle(handles[1]!, 64 + 5 * slotWidth)
    browser.dispatch('pointerup', pointerEvent(64 + 5 * slotWidth))
    tree = render()
    assert.deepEqual(changes, [])
    assert.equal(byClass(tree, 'dsh-ai-usage-brushLine').length, 2)

    // Cancelling a handle drag discards the preview without committing or clearing.
    handles = byClass(tree, 'dsh-ai-usage-brushHandle')
    pressHandle(handles[0]!, 64 + 2 * slotWidth)
    browser.dispatch('pointermove', pointerEvent(64 + 0.5 * slotWidth))
    tree = render()
    assert.equal(Number(byClass(tree, 'dsh-ai-usage-brushLine')[0]!.props.x1), 64)
    browser.dispatch('pointercancel', pointerEvent(64 + 0.5 * slotWidth))
    tree = render()
    assert.deepEqual(changes, [])
    assert.equal(Number(byClass(tree, 'dsh-ai-usage-brushLine')[0]!.props.x1), 64 + 2 * slotWidth)
    hooks.dispose()

    // Narrow slots: a 4px pointer move (< 6px threshold) already refines.
    const denseSeries = Array.from({ length: 200 }, (_, index) => makePoint(index))
    const denseChanges: Array<Record<string, number>> = []
    const denseSetup = setup(denseSeries, {
      brushSelection: {
        startIndex: 100,
        endIndex: 150,
        startMs: denseSeries[100]!.bucketMs,
        endMs: denseSeries[150]!.bucketMs + HOUR_MS - 1,
      },
      onBrushChange: (selection: Record<string, number> | null) => {
        if (selection !== null) denseChanges.push(selection)
      },
    })
    tree = denseSetup.render()
    const denseSlotWidth = 640 / 200
    const denseLeftLineX = 64 + 100 * denseSlotWidth
    handles = byClass(tree, 'dsh-ai-usage-brushHandle')
    pressHandle(handles[0]!, denseLeftLineX)
    browser.dispatch('pointermove', pointerEvent(denseLeftLineX + 4))
    tree = denseSetup.render()
    assert.equal(Number(byClass(tree, 'dsh-ai-usage-brushLine')[0]!.props.x1), 64 + 101 * denseSlotWidth,
      'a move below the 6px threshold immediately previews the refined edge')
    browser.dispatch('pointerup', pointerEvent(denseLeftLineX + 4))
    tree = denseSetup.render()
    assert.deepEqual(denseChanges.at(-1), {
      startIndex: 101,
      endIndex: 150,
      startMs: denseSeries[101]!.bucketMs,
      endMs: denseSeries[150]!.bucketMs + HOUR_MS - 1,
    })
    denseSetup.hooks.dispose()
  } finally {
    browser.restore()
  }
})

test('dense 168h single-bucket brush handles forward double-click zoom without firing after a drag', () => {
  const browser = installFakeBrowser()
  try {
    const series = Array.from({ length: 168 }, (_, index) => makePoint(index))
    const zooms: unknown[] = []
    const locked = {
      startIndex: 42,
      endIndex: 42,
      startMs: series[42]!.bucketMs,
      endMs: series[42]!.bucketMs + HOUR_MS - 1,
    }
    const { render, hooks } = setup(series, {
      brushSelection: locked,
      onBrushChange: () => {},
      onBrushDoubleClick: (selection: unknown) => { zooms.push(selection) },
    })
    let tree = render()
    const handles = byClass(tree, 'dsh-ai-usage-brushHandle')
    assert.equal(handles.length, 2)

    let stopped = 0
    handles[0]!.props.onDoubleClick({ stopPropagation: () => { stopped += 1 } })
    assert.equal(stopped, 1)
    assert.deepEqual([...zooms], [locked])

    // Right handle also forwards double-click zoom.
    handles[1]!.props.onDoubleClick({ stopPropagation: () => { stopped += 1 } })
    assert.equal(stopped, 2)
    assert.deepEqual([...zooms], [locked, locked])

    // After dragging a handle, a trailing double-click is suppressed.
    const slotWidth = 640 / 168
    const handleX = 64 + 42 * slotWidth
    handles[0]!.props.onPointerDown({
      ...pointerDownEvent(handleX),
      pointerId: 1,
      stopPropagation: () => {},
    })
    browser.dispatch('pointermove', { ...pointerEvent(handleX + 10), pointerId: 1 })
    browser.dispatch('pointerup', { ...pointerEvent(handleX + 10), pointerId: 1 })
    tree = render()
    byClass(tree, 'dsh-ai-usage-brushHandle')[0]!.props.onDoubleClick({ stopPropagation: () => {} })
    assert.equal(zooms.length, 2, 'dragging a handle suppresses the trailing double-click')
    hooks.dispose()
  } finally {
    browser.restore()
  }
})

test('brush drags ignore foreign pointerIds and clean up when series or granularity changes', () => {
  const browser = installFakeBrowser()
  try {
    const series = Array.from({ length: 8 }, (_, index) => makePoint(index))
    const changes: unknown[] = []
    const { render, rerender, hooks } = setup(series, {
      onBrushChange: (selection: unknown) => { changes.push(selection) },
    })
    let tree = render()
    const slotWidth = 640 / 8
    const centerOf = (index: number): number => 64 + (index + 0.5) * slotWidth

    // Start dragging with pointerId 1; events from pointerId 2 are ignored.
    byClass(tree, 'dsh-ai-usage-barSlot')[1]!.props.onPointerDown({
      ...pointerDownEvent(centerOf(1)),
      pointerId: 1,
    })
    browser.dispatch('pointermove', { ...pointerEvent(centerOf(5)), pointerId: 2 })
    browser.dispatch('pointerup', { ...pointerEvent(centerOf(5)), pointerId: 2 })
    assert.deepEqual([...changes], [])
    assert.equal(browser.windowListeners.bubble.get('pointermove')?.size, 1, 'drag stays active for pointerId 1')

    // Foreign cancel does not abort pointerId 1 either.
    browser.dispatch('pointercancel', { ...pointerEvent(centerOf(5)), pointerId: 2 })
    assert.equal(browser.windowListeners.bubble.get('pointermove')?.size, 1)

    // Dragging with matching pointerId previews normally.
    browser.dispatch('pointermove', { ...pointerEvent(centerOf(3)), pointerId: 1 })
    tree = render()
    assert.equal(byClass(tree, 'dsh-ai-usage-brushLine').length, 2)

    // Changing granularity cancels the active drag and removes global listeners.
    rerender({ granularity: 'day' })
    tree = render()
    assert.equal(browser.windowListeners.bubble.get('pointermove')?.size, 0)
    assert.equal(browser.windowListeners.bubble.get('pointerup')?.size, 0)
    assert.equal(browser.windowListeners.bubble.get('pointercancel')?.size, 0)
    assert.equal(byClass(tree, 'dsh-ai-usage-brushLine').length, 0)

    // A late release from pointerId 1 cannot commit a stale selection.
    browser.dispatch('pointerup', { ...pointerEvent(centerOf(3)), pointerId: 1 })
    assert.deepEqual([...changes], [])

    // Changing series also cleans up an in-flight drag.
    byClass(tree, 'dsh-ai-usage-barSlot')[1]!.props.onPointerDown({
      ...pointerDownEvent(centerOf(1)),
      pointerId: 7,
    })
    assert.equal(browser.windowListeners.bubble.get('pointermove')?.size, 1)
    const nextSeries = Array.from({ length: 6 }, (_, index) => makePoint(index + 10))
    rerender({ series: nextSeries })
    render()
    assert.equal(browser.windowListeners.bubble.get('pointermove')?.size, 0)

    // A second finger pressing down never preempts or detaches the first drag.
    const multiChanges: Array<Record<string, number>> = []
    const multi = setup(series, {
      brushSelection: {
        startIndex: 1,
        endIndex: 2,
        startMs: series[1]!.bucketMs,
        endMs: series[2]!.bucketMs + HOUR_MS - 1,
      },
      onBrushChange: (selection: Record<string, number> | null) => {
        if (selection !== null) multiChanges.push(selection)
      },
    })
    tree = multi.render()
    const slot1 = byClass(tree, 'dsh-ai-usage-barSlot')[1]!
    const slot5 = byClass(tree, 'dsh-ai-usage-barSlot')[5]!
    const handle0 = byClass(tree, 'dsh-ai-usage-brushHandle')[0]!
    slot1.props.onPointerDown({ ...pointerDownEvent(centerOf(1)), pointerId: 1 })
    const originalMoveListener = [...(browser.windowListeners.bubble.get('pointermove') ?? [])][0]
    // Second finger presses another slot AND a brush handle.
    slot5.props.onPointerDown({ ...pointerDownEvent(centerOf(5)), pointerId: 2 })
    handle0.props.onPointerDown({
      ...pointerDownEvent(64 + 1 * slotWidth),
      pointerId: 2,
      stopPropagation: () => {},
    })
    assert.equal(browser.windowListeners.bubble.get('pointermove')?.size, 1)
    assert.equal([...(browser.windowListeners.bubble.get('pointermove') ?? [])][0], originalMoveListener,
      'the first pointer listener stays attached and unpreempted')
    browser.dispatch('pointermove', { ...pointerEvent(centerOf(4)), pointerId: 1 })
    browser.dispatch('pointerup', { ...pointerEvent(centerOf(4)), pointerId: 1 })
    assert.deepEqual(multiChanges.at(-1), {
      startIndex: 1,
      endIndex: 4,
      startMs: series[1]!.bucketMs,
      endMs: series[4]!.bucketMs + HOUR_MS - 1,
    })
    multi.hooks.dispose()
    hooks.dispose()
  } finally {
    browser.restore()
  }
})

test('a locked brush makes legend hover bubbles report local breakdown totals without moving colors', () => {
  const sources = [
    makeSource('pa', 'vendor/model-a', 1_010, 2),
    makeSource('pb', 'vendor/model-b', 100, 3),
    makeSource('pc', 'vendor/model-c', 80, 0.5),
    makeSource('pd', 'vendor/model-d', 60, 0.4),
    makeSource('pe', 'vendor/model-e', 30, 0.2),
    makeSource('pf', 'vendor/model-f', 10, 0.1),
  ]
  const point = makeSourcePoint(0, sources)
  const series = Array.from({ length: 4 }, (_, index) => (
    index === 0 ? point : makeSourcePoint(index, sources.map(source => ({
      ...source,
      totalTokens: source.totalTokens / 2,
      inputTokens: source.inputTokens / 2,
      costUsd: source.costUsd / 2,
    })))
  ))
  const outerBreakdown = [
    makeBreakdownRow('pa', 'vendor/model-a', { input: 100, cacheRead: 900 }, 2),
    makeBreakdownRow('pb', 'vendor/model-b', { input: 100 }, 3),
    makeBreakdownRow('pc', 'vendor/model-c', { input: 80 }, 0.5),
    makeBreakdownRow('pd', 'vendor/model-d', { input: 60 }, 0.4),
    makeBreakdownRow('pe', 'vendor/model-e', { input: 10, cacheRead: 10, cacheWrite: 10 }, 0.2),
    makeBreakdownRow('pf', 'vendor/model-f', { input: 10 }, 0.1),
  ]
  const localBreakdown = [
    makeBreakdownRow('pa', 'vendor/model-a', { input: 50, cacheRead: 50 }, 3),
    makeBreakdownRow('pe', 'vendor/model-e', { input: 5 }, 0.5),
    makeBreakdownRow('pf', 'vendor/model-f', { input: 5 }, 0.5),
  ]
  const locked = {
    startIndex: 1,
    endIndex: 2,
    startMs: series[1]!.bucketMs,
    endMs: series[2]!.bucketMs + HOUR_MS - 1,
  }
  const { render, rerender, hooks } = setup(series, {
    breakdown: outerBreakdown,
    legendBreakdown: localBreakdown,
    brushSelection: locked,
  })
  const triggers = (tree: unknown): JsxElement[] =>
    byClass(tree, 'dsh-ai-usage-chartLegendTrigger')
  const bubbles = (tree: unknown): JsxElement[] =>
    byClass(tree, 'dsh-ai-usage-chartLegendBubble')
  const legendTitles = (tree: unknown): Array<unknown> =>
    byClass(tree, 'dsh-ai-usage-chartLegendModel').map(label => label.props.title)

  // The legend list, order, and color slots stay anchored to the outer range.
  let tree = render()
  assert.equal(triggers(tree).length, 5)
  assert.deepEqual(legendTitles(tree), [
    'vendor/model-a',
    'vendor/model-b',
    'vendor/model-c',
    'vendor/model-d',
    undefined,
  ])

  // A single model reports the brushed interval's tokens, cost, and cache rate.
  triggers(tree)[0]!.props.onPointerEnter()
  tree = render()
  assert.equal(collectText(bubbles(tree)[0]!), '100 tok · $3.00 · 50.0%')
  assert.equal(
    collectText(byClass(bubbles(tree)[0]!, 'dsh-ai-usage-chartLegendBubblePrimary')[0]!),
    '100 tok',
  )

  // A legend item with no usage inside the brush shows safe zeroes, not outer data.
  triggers(tree)[1]!.props.onPointerEnter()
  tree = render()
  assert.equal(collectText(bubbles(tree)[1]!), '0 tok · — · —')

  // The folded Other bucket sums only the local rows of its folded members.
  triggers(tree)[4]!.props.onPointerEnter()
  tree = render()
  assert.equal(collectText(bubbles(tree)[4]!), '10 tok · $1.00 · 0.0% · 2 items')
  assert.equal(
    collectText(byClass(bubbles(tree)[4]!, 'dsh-ai-usage-chartLegendBubblePrimary')[0]!),
    '10 tok',
  )

  // Clearing the brush restores outer-range totals and keeps the same legend order.
  const cleared = { brushSelection: null, legendBreakdown: undefined }
  tree = rerender(cleared)
  assert.deepEqual(legendTitles(tree), [
    'vendor/model-a',
    'vendor/model-b',
    'vendor/model-c',
    'vendor/model-d',
    undefined,
  ])
  triggers(tree)[0]!.props.onPointerEnter()
  tree = rerender(cleared)
  assert.equal(collectText(bubbles(tree)[0]!), '1,000 tok · $2.00 · 90.0%')
  triggers(tree)[4]!.props.onPointerEnter()
  tree = rerender(cleared)
  assert.equal(collectText(bubbles(tree)[4]!), '40 tok · $0.30 · 25.0% · 2 items')
  hooks.dispose()
})

test('a locked brush aggregates merged provider groups from local breakdown rows', () => {
  const sources = [
    makeSource('pa', 'vendor/model-a', 100, 2),
    makeSource('pa', 'vendor/model-b', 50, 1),
    makeSource('pb', 'vendor/model-c', 80, 0.8),
  ]
  const series = [makeSourcePoint(0, sources), makeSourcePoint(1, sources)]
  const outerBreakdown = [
    makeBreakdownRow('pa', 'vendor/model-a', { input: 100, cacheRead: 100 }, 2),
    makeBreakdownRow('pa', 'vendor/model-b', { input: 50 }, 1),
    makeBreakdownRow('pb', 'vendor/model-c', { input: 80 }, 0.8),
  ]
  const localBreakdown = [
    makeBreakdownRow('pa', 'vendor/model-a', { input: 20, cacheRead: 30 }, 1),
    makeBreakdownRow('pa', 'vendor/model-b', { input: 20 }, 1),
  ]
  const locked = {
    startIndex: 0,
    endIndex: 0,
    startMs: series[0]!.bucketMs,
    endMs: series[0]!.bucketMs + HOUR_MS - 1,
  }
  const { render, hooks } = setup(series, {
    groupBy: 'provider',
    breakdown: outerBreakdown,
    legendBreakdown: localBreakdown,
    brushSelection: locked,
  })
  const tree = render()
  const triggers = byClass(tree, 'dsh-ai-usage-chartLegendTrigger')
  assert.equal(triggers.length, 2)
  triggers[0]!.props.onPointerEnter()
  const hovered = render()
  const bubbles = byClass(hovered, 'dsh-ai-usage-chartLegendBubble')
  assert.equal(collectText(bubbles[0]!), '70 tok · $2.00 · 42.9%')
  assert.equal(collectText(bubbles[1]!), '0 tok · — · —')
  hooks.dispose()
})
