import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { USAGE_PAGE_CSS } from '../src/client/styles.ts'
import { CHART_CSS } from '../src/client/chart-styles.ts'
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
  'summary.tokensTitle': 'Token usage',
  'summary.cost': 'Cost',
  'summary.requests': 'Requests',
  'summary.input': 'Input',
  'summary.output': 'Output',
  'summary.cacheRead': 'Cache read',
  'summary.cacheWrite': 'Cache write',
  'summary.cacheHit': 'Cache hit',
  'summary.uncachedInput': 'Uncached input',
  'summary.pill.tokens': '{tokens} tok · {rate}',
  'summary.pill.cost': '{cost} · {requests} req',
  'summary.pill.tokensAria': 'Tokens {tokens}, cache hit rate {rate}',
  'summary.pill.costAria': 'Cost {cost}, requests {requests}',
}

function t(key: string, params: Record<string, unknown> = {}): string {
  const template = MESSAGES[key] ?? key
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (
    name in params ? String(params[name]) : match
  ))
}

function summaryData(overrides: Record<string, unknown> = {}) {
  return {
    inputTokens: 10_000_000,
    outputTokens: 2_000_000,
    cacheReadTokens: 429_270_000,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 2_935,
    totalTokens: 441_270_000,
    costUsd: 167.8,
    cacheHitRate: 0.972,
    costParts: { input: 10.5, output: 120.3, cacheRead: 37, cacheWrite: 0 },
    ...overrides,
  }
}

function setupSummary(overrides: Record<string, unknown> = {}) {
  const hooks = createHooks()
  const load = createLoader(hooks.react, createJsxRuntime())
  const { SummaryPills } = load(path.join(projectRoot, 'src/client/components/SummaryPills.tsx')).exports as {
    SummaryPills: (props: unknown) => unknown
  }
  const props = {
    summary: summaryData(),
    costCoverage: 'full',
    t,
    ...overrides,
  }
  return {
    hooks,
    props,
    render: () => hooks.render(SummaryPills, props),
  }
}

function byClass(node: unknown, className: string): JsxElement[] {
  return findAllElements(node, (element) => {
    const value = element.props.className
    return typeof value === 'string' && value.split(/\s+/).includes(className)
  })
}

function pillButtons(tree: unknown): JsxElement[] {
  return byClass(tree, 'dsh-ai-usage-pill')
}

test('two compact summary pills show tokens/rate and cost/requests with accessible popover wiring', () => {
  const { render } = setupSummary()
  const tree = render()
  const buttons = pillButtons(tree)
  assert.equal(buttons.length, 2)
  assert.deepEqual(buttons.map(button => collectText(button)), [
    '441.27M tok · 97.2%',
    '$167.80 · 2,935 req',
  ])
  assert.deepEqual(buttons.map(button => button.props['aria-expanded']), [false, false])
  assert.deepEqual(buttons.map(button => button.props['aria-controls']), [
    'dsh-ai-usage-tokens-popover',
    'dsh-ai-usage-cost-popover',
  ])
  assert.deepEqual(buttons.map(button => button.props['aria-haspopup']), ['dialog', 'dialog'])
  assert.deepEqual(buttons.map(button => collectText(button)), [
    '441.27M tok · 97.2%',
    '$167.80 · 2,935 req',
  ])
  assert.match(String(buttons[0]!.props['aria-label']), /441\.27M.*97\.2%/)
  assert.match(String(buttons[1]!.props['aria-label']), /\$167\.80.*2,935/)
  const popovers = byClass(tree, 'dsh-ai-usage-popover')
  assert.equal(popovers.length, 2)
  assert.deepEqual(popovers.map(popover => popover.props.id), [
    'dsh-ai-usage-tokens-popover',
    'dsh-ai-usage-cost-popover',
  ])
  assert.deepEqual(popovers.map(popover => popover.props.hidden), [true, true])
  assert.deepEqual(popovers.map(popover => collectText(popover)), ['', ''])
  assert.equal(popovers[0]!.props.role, 'dialog')
  assert.equal(findAllElements(tree, element => element.props.title !== undefined).length, 0)
  assert.equal(findAllElements(tree, element => element.type === 'details').length, 0)
})

test('token pill popover shows exact total and cache breakdown, omitting cache write until non-zero', () => {
  const { render } = setupSummary()
  let tree = render()
  pillButtons(tree)[0]!.props.onClick()
  tree = render()
  let buttons = pillButtons(tree)
  assert.deepEqual(buttons.map(button => button.props['aria-expanded']), [true, false])
  let popovers = byClass(tree, 'dsh-ai-usage-popover')
  assert.equal(popovers[0]!.props.hidden, false)
  assert.equal(popovers[1]!.props.hidden, true)
  const tokenText = collectText(popovers[0]!)
  assert.match(tokenText, /Token usage/)
  assert.match(tokenText, /441,270,000/)
  assert.match(tokenText, /Cache hit97\.2%/)
  assert.match(tokenText, /Uncached input10,000,000/)
  assert.match(tokenText, /Cache read429,270,000/)
  assert.match(tokenText, /Output2,000,000/)
  assert.doesNotMatch(tokenText, /Cache write/)
  const rows = byClass(popovers[0]!, 'dsh-ai-usage-popoverRow')
  assert.deepEqual(rows.map(row => collectText(row)), [
    'Cache hit97.2%',
    'Uncached input10,000,000',
    'Cache read429,270,000',
    'Output2,000,000',
  ])

  // Non-zero cache write adds the fifth detail row.
  const withWrite = setupSummary({ summary: summaryData({ cacheWriteTokens: 250 }) })
  tree = withWrite.render()
  pillButtons(tree)[0]!.props.onClick()
  tree = withWrite.render()
  popovers = byClass(tree, 'dsh-ai-usage-popover')
  assert.match(collectText(popovers[0]!), /Cache write250/)
  assert.equal(byClass(popovers[0]!, 'dsh-ai-usage-popoverRow').length, 5)
})

test('cost pill popover shows USD parts and requests, hides zero write cost, and keeps old-host total+requests only', () => {
  const { render } = setupSummary()
  let tree = render()
  pillButtons(tree)[1]!.props.onClick()
  tree = render()
  let buttons = pillButtons(tree)
  assert.deepEqual(buttons.map(button => button.props['aria-expanded']), [false, true])
  let popovers = byClass(tree, 'dsh-ai-usage-popover')
  const costText = collectText(popovers[1]!)
  assert.match(costText, /Cost\$167\.80/)
  assert.match(costText, /Input\$10\.50/)
  assert.match(costText, /Output\$120\.30/)
  assert.match(costText, /Cache read\$37\.00/)
  assert.match(costText, /Requests2,935/)
  assert.doesNotMatch(costText, /Cache write/)

  const withWrite = setupSummary({
    summary: summaryData({
      costParts: { input: 10.5, output: 120.3, cacheRead: 37, cacheWrite: 1.25 },
    }),
  })
  tree = withWrite.render()
  pillButtons(tree)[1]!.props.onClick()
  tree = withWrite.render()
  popovers = byClass(tree, 'dsh-ai-usage-popover')
  assert.match(collectText(popovers[1]!), /Cache write\$1\.25/)

  // Legacy Host without costParts only shows the total and request count.
  const legacySummary = summaryData()
  delete (legacySummary as { costParts?: unknown }).costParts
  const legacy = setupSummary({ summary: legacySummary })
  tree = legacy.render()
  pillButtons(tree)[1]!.props.onClick()
  tree = legacy.render()
  popovers = byClass(tree, 'dsh-ai-usage-popover')
  assert.deepEqual(
    byClass(popovers[1]!, 'dsh-ai-usage-popoverRow').map(row => collectText(row)),
    ['Requests2,935'],
  )
  assert.doesNotMatch(collectText(popovers[1]!), /Input|Output|Cache/)

  // Fully unknown coverage prints a dash as the total but keeps request count.
  const none = setupSummary({ costCoverage: 'none' })
  tree = none.render()
  assert.equal(collectText(pillButtons(tree)[1]!), '— · 2,935 req')
  pillButtons(tree)[1]!.props.onClick()
  tree = none.render()
  popovers = byClass(tree, 'dsh-ai-usage-popover')
  assert.match(collectText(popovers[1]!), /Cost—/)
})

test('pills are mutually exclusive, toggle closed on second click, and close on Escape', () => {
  const { render } = setupSummary()
  let tree = render()
  pillButtons(tree)[0]!.props.onClick()
  tree = render()
  assert.deepEqual(pillButtons(tree).map(button => button.props['aria-expanded']), [true, false])

  // Opening the cost pill closes the token pill.
  pillButtons(tree)[1]!.props.onClick()
  tree = render()
  assert.deepEqual(pillButtons(tree).map(button => button.props['aria-expanded']), [false, true])
  assert.deepEqual(byClass(tree, 'dsh-ai-usage-popover').map(node => node.props.hidden), [true, false])

  // Clicking the open pill again closes it.
  pillButtons(tree)[1]!.props.onClick()
  tree = render()
  assert.deepEqual(pillButtons(tree).map(button => button.props['aria-expanded']), [false, false])

  // Escape on the pills container closes whichever popover is open.
  pillButtons(tree)[0]!.props.onClick()
  tree = render()
  assert.equal(pillButtons(tree)[0]!.props['aria-expanded'], true)
  let stopped = 0
  byClass(tree, 'dsh-ai-usage-pills')[0]!.props.onKeyDown({
    key: 'Escape',
    stopPropagation() { stopped += 1 },
  })
  tree = render()
  assert.equal(stopped, 1)
  assert.deepEqual(pillButtons(tree).map(button => button.props['aria-expanded']), [false, false])
  assert.deepEqual(byClass(tree, 'dsh-ai-usage-popover').map(node => node.props.hidden), [true, true])
})

test('styles define the single-row toolbar, two-column container layout, pill/bubble surfaces, and soft palette', () => {
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-toolbar\s*\{[^}]*display:\s*flex/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-toolbar\s*\{[^}]*flex-wrap:\s*wrap/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-pill\s*\{[^}]*border-radius:\s*999px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-popover\s*\{[^}]*position:\s*absolute/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-popover\[hidden\]\s*\{[^}]*display:\s*none/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-hintBubble\s*\{[^}]*border-radius:\s*6px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-hintBubble\s*\{[^}]*background:\s*#1f2937/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-hintBubble\s*\{[^}]*box-shadow:/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-hint:hover\s*>\s*\.dsh-ai-usage-hintBubble/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-hint:has\(>\s*:focus-visible\)\s*>\s*\.dsh-ai-usage-hintBubble/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-statusDot\[data-tone='success'\]/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-statusDot\[data-tone='warn'\]/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-statusDot\[data-tone='error'\]/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-statusDot\s*\{[^}]*border-radius:\s*50%/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-body\s*\{[^}]*container-type:\s*inline-size/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-layout\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/)
  assert.match(
    USAGE_PAGE_CSS,
    /@container \(min-width: 1080px\)\s*\{\s*\.dsh-ai-usage-layout\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*54fr\)\s*minmax\(0,\s*46fr\)/,
  )
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-content\s*\{[^}]*max-width:\s*calc\(1440px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-unitPrice\s*\{[^}]*font-size:\s*10px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-table\s*\{[^}]*min-width:\s*430px/)
  for (const color of ['#60a5fa', '#34d399', '#fbbf24', '#f87171', '#94a3b8']) {
    assert.ok(CHART_CSS.includes(color), `chart palette includes ${color}`)
  }
  assert.match(CHART_CSS, /\.dsh-ai-usage-sourceRow\s*\{[^}]*grid-template-columns:\s*8px minmax\(0,\s*1fr\) auto auto/)
  for (const obsolete of [
    '.dsh-ai-usage-summary {',
    '.dsh-ai-usage-stat {',
    '.dsh-ai-usage-badge {',
    'dsh-ai-usage-buttonPrimary',
    'dsh-ai-usage-sourceMeta',
    'dsh-ai-usage-sourceMetricLabel',
    'dsh-ai-usage-sourceMetricValue',
  ]) {
    assert.equal(USAGE_PAGE_CSS.includes(obsolete), false, obsolete)
  }
  // The tooltip is no longer pinned to the frame top or translated by its center.
  const tooltipStart = USAGE_PAGE_CSS.indexOf('.dsh-ai-usage-tooltip {')
  const tooltipBlock = USAGE_PAGE_CSS.slice(tooltipStart, USAGE_PAGE_CSS.indexOf('}', tooltipStart) + 1)
  assert.doesNotMatch(tooltipBlock, /top:\s*8px/)
  assert.doesNotMatch(tooltipBlock, /transform:\s*translateX/)
})
