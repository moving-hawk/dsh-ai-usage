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
    onMetricChange: () => {},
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

    // Hover a bar first: its tooltip is visible before the drag starts.
    byClass(tree, 'dsh-ai-usage-barSlot')[1]!.props.onPointerEnter()
    tree = render()
    assert.equal(byClass(tree, 'dsh-ai-usage-tooltip').length, 1)

    byClass(tree, 'dsh-ai-usage-barSlot')[1]!.props.onPointerDown(pointerDownEvent(startX))
    assert.equal(browser.windowListeners.bubble.get('pointermove')?.size, 1)
    assert.equal(browser.windowListeners.bubble.get('pointerup')?.size, 1)
    assert.equal(browser.windowListeners.bubble.get('pointercancel')?.size, 1)

    // Movement within the 6px threshold keeps the hover tooltip and shows no brush.
    browser.dispatch('pointermove', pointerEvent(startX + 6))
    tree = render()
    assert.equal(byClass(tree, 'dsh-ai-usage-brushLine').length, 0)
    assert.equal(byClass(tree, 'dsh-ai-usage-brushOverlay').length, 0)
    assert.equal(byClass(tree, 'dsh-ai-usage-tooltip').length, 1)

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

test('clicking the plot clears a locked brush, dragging replaces it, and pointercancel discards the preview', () => {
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

    // A simple click (no movement) clears the active selection.
    byClass(tree, 'dsh-ai-usage-barSlot')[2]!.props.onPointerDown(pointerDownEvent(centerOf(2)))
    browser.dispatch('pointerup', pointerEvent(centerOf(2)))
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
  assert.ok(highlighted.length > 0)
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
    assert.equal(findAllElements(tree, element => element.type === 'button').length, 2,
      'only the metric tabs are buttons inside the chart panel')
    assert.doesNotMatch(collectText(tree), /brus/i)
    hooks.dispose()
  } finally {
    browser.restore()
  }
})
