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
    requests: 28_884,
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
    '$167.80 · 28.9K req',
  ])
  assert.deepEqual(buttons.map(button => button.props['aria-expanded']), [false, false])
  assert.deepEqual(buttons.map(button => button.props['aria-controls']), [
    'dsh-ai-usage-tokens-popover',
    'dsh-ai-usage-cost-popover',
  ])
  assert.deepEqual(buttons.map(button => button.props['aria-haspopup']), ['dialog', 'dialog'])
  assert.deepEqual(buttons.map(button => collectText(button)), [
    '441.27M tok · 97.2%',
    '$167.80 · 28.9K req',
  ])
  assert.match(String(buttons[0]!.props['aria-label']), /441\.27M.*97\.2%/)
  assert.match(String(buttons[1]!.props['aria-label']), /\$167\.80.*28\.9K/)
  // The cost pill must show a single dollar sign (coin icon, not a `$` glyph).
  const costPillText = collectText(buttons[1]!)
  assert.equal((costPillText.match(/\$/g) ?? []).length, 1)
  assert.doesNotMatch(costPillText, /\$\s*\$/)
  assert.equal(findAllElements(buttons[1]!, element => element.type === 'path').length, 0)
  assert.equal(findAllElements(buttons[1]!, element => element.type === 'circle').length, 2)
  // The token pill uses a compact database/cylinder icon.
  assert.equal(findAllElements(buttons[0]!, element => element.type === 'ellipse').length, 1)
  assert.equal(findAllElements(buttons[0]!, element => element.type === 'path').length, 2)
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
  assert.match(tokenText, /441\.27M/)
  assert.match(tokenText, /Cache hit97\.2%/)
  assert.match(tokenText, /Uncached input10M/)
  assert.match(tokenText, /Cache read429\.27M/)
  assert.match(tokenText, /Output2M/)
  assert.doesNotMatch(tokenText, /Cache write/)
  const rows = byClass(popovers[0]!, 'dsh-ai-usage-popoverRow')
  assert.deepEqual(rows.map(row => collectText(row)), [
    'Cache hit97.2%',
    'Uncached input10M',
    'Cache read429.27M',
    'Output2M',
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
  assert.match(costText, /Requests28\.9K/)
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
    ['Requests28.9K'],
  )
  assert.doesNotMatch(collectText(popovers[1]!), /Input|Output|Cache/)

  // Fully unknown coverage prints a dash as the total but keeps request count.
  const none = setupSummary({ costCoverage: 'none' })
  tree = none.render()
  assert.equal(collectText(pillButtons(tree)[1]!), '— · 28.9K req')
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

test('styles define the title row with right-aligned actions, a full-width wrapping filter row, two-column container layout, pill/bubble surfaces, and soft palette', () => {
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-heading\s*\{[^}]*display:\s*flex/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-heading\s*\{[^}]*flex-direction:\s*column/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-heading\s*\{[^}]*overflow:\s*visible/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-header\s*\{[^}]*display:\s*flex/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-header\s*\{[^}]*flex-wrap:\s*wrap/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-header\s*\{[^}]*align-items:\s*center/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-header\s*\{[^}]*justify-content:\s*space-between/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-headerRight\s*\{[^}]*display:\s*flex/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-headerRight\s*\{[^}]*flex-wrap:\s*wrap/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-headerRight\s*\{[^}]*align-items:\s*center/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-headerRight\s*\{[^}]*gap:\s*8px/)
  assert.equal(USAGE_PAGE_CSS.includes('.dsh-ai-usage-headingRow'), false,
    'the old title/refresh row class is gone')
  assert.equal(USAGE_PAGE_CSS.includes('.dsh-ai-usage-toolbar'), false,
    'filters and summary pills no longer share a toolbar row')
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-filters\s*\{[^}]*display:\s*flex/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-filters\s*\{[^}]*flex-wrap:\s*wrap/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-filters\s*\{[^}]*align-items:\s*center/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-customRangeRow\s*\{[^}]*display:\s*flex/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-customRangeRow\s*\{[^}]*flex-wrap:\s*wrap/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-customRangeRow\s*\{[^}]*flex:\s*0 1 auto/)
  const customRangeRowBlock = USAGE_PAGE_CSS.slice(
    USAGE_PAGE_CSS.indexOf('.dsh-ai-usage-customRangeRow {'),
    USAGE_PAGE_CSS.indexOf('}', USAGE_PAGE_CSS.indexOf('.dsh-ai-usage-customRangeRow {')) + 1,
  )
  assert.doesNotMatch(customRangeRowBlock, /order:\s*10/)
  assert.doesNotMatch(customRangeRowBlock, /flex-basis:\s*100%/)
  assert.doesNotMatch(customRangeRowBlock, /margin-top:\s*-4px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-dateInputGroup\s*\{[^}]*height:\s*34px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-dateInputGroup\s*\{[^}]*border:\s*0\.5px solid var\(--dsw-alias-border-l4\)/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-dateInputGroup\s*\{[^}]*border-radius:\s*var\(--dsw-radius-md\)/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-dateInputGroup\s*\{[^}]*background-color:\s*var\(--dsw-alias-bg-layer-3\)/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-dateInputGroup\s*\{[^}]*font-variant-numeric:\s*tabular-nums/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-dateInputGroup:focus-within\s*\{[^}]*border-color:\s*var\(--dsw-alias-state-business-primary\)/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-dateInputGroup\[data-invalid='true'\]\s*\{[^}]*border-color:\s*var\(--dsw-alias-state-error-primary\)/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-dateSegYear\s*\{[^}]*width:\s*36px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-dateSegShort\s*\{[^}]*width:\s*19px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-dateSeg::selection\s*\{[^}]*background:\s*color-mix\(/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-dateSep\s*\{[^}]*user-select:\s*none/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-dateMinuteSuffix\s*\{[^}]*user-select:\s*none/)
  assert.equal(USAGE_PAGE_CSS.includes('.dsh-ai-usage-dateInput {'), false, 'the old single-field date input style is gone')
  assert.equal(USAGE_PAGE_CSS.includes('.dsh-ai-usage-datePartInput'), false, 'the old combined date part style is gone')
  assert.equal(USAGE_PAGE_CSS.includes('.dsh-ai-usage-dateHourInput'), false, 'the old separate hour style is gone')
  assert.equal(USAGE_PAGE_CSS.includes('.dsh-ai-usage-input {'), false, 'the old native date input style is gone')
  assert.equal(USAGE_PAGE_CSS.includes('.dsh-ai-usage-dateTrigger'), false, 'the old calendar trigger style is gone')
  assert.equal(USAGE_PAGE_CSS.includes('.dsh-ai-usage-datePanel'), false, 'the old calendar panel style is gone')
  assert.equal(USAGE_PAGE_CSS.includes('.dsh-ai-usage-dateIcon'), false, 'the old calendar icon style is gone')
  assert.equal(USAGE_PAGE_CSS.includes('.dsh-ai-usage-dateGrid'), false, 'the old calendar grid style is gone')
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-drilldownClear\s*\{[^}]*flex-shrink:\s*0/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-capsuleClearHint\s*\{[^}]*flex-shrink:\s*0/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-drilldownRange\s+\.dsh-ai-usage-selectWrap\s*\{[^}]*max-width:\s*none/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-pills\s*\{[^}]*min-height:\s*34px/)
  assert.doesNotMatch(USAGE_PAGE_CSS, /\.dsh-ai-usage-pills\s*\{[^}]*margin-left:/,
    'the pills rely on the right action group instead of pushing themselves with auto margins')
  assert.doesNotMatch(USAGE_PAGE_CSS, /\.dsh-ai-usage-pills\s*\{[^}]*order:/,
    'pills keep their DOM order ahead of refresh on narrow screens')
  const mobileStart = USAGE_PAGE_CSS.indexOf('@media (max-width: 767px)')
  assert.ok(mobileStart >= 0, 'narrow-screen media query exists')
  const mobileBlock = USAGE_PAGE_CSS.slice(mobileStart)
  assert.match(mobileBlock, /\.dsh-ai-usage-content\s*\{[^}]*padding-inline:\s*20px/)
  assert.doesNotMatch(mobileBlock, /\.dsh-ai-usage-pills/,
    'narrow screens reorder nothing inside the right action group')
  assert.doesNotMatch(mobileBlock, /\.dsh-ai-usage-toolbar/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-pill\s*\{[^}]*border-radius:\s*999px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-pill\s*\{[^}]*background:\s*color-mix\(/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-popover\s*\{[^}]*position:\s*absolute/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-popover\[hidden\]\s*\{[^}]*display:\s*none/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectTrigger\s*\{[^}]*display:\s*inline-flex/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectTrigger\s*\{[^}]*align-items:\s*center/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectTrigger\s*\{[^}]*gap:\s*8px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectTrigger\s*\{[^}]*height:\s*34px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectTrigger\s*\{[^}]*padding:\s*0 12px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectTrigger\s*\{[^}]*border:\s*0\.5px solid var\(--dsw-alias-border-l4\)/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectTrigger\s*\{[^}]*border-radius:\s*var\(--dsw-radius-md\)/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectTrigger\s*\{[^}]*background-color:\s*var\(--dsw-alias-bg-layer-3\)/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectTrigger\s*\{[^}]*font-size:\s*13px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectTrigger\s*\{[^}]*line-height:\s*1\.5/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectTrigger\s*\{[^}]*color:\s*var\(--dsw-alias-label-primary\)/)
  assert.match(
    USAGE_PAGE_CSS,
    /\.dsh-ai-usage-selectTrigger:hover:not\(:disabled\)\s*\{[^}]*background:\s*var\(--dsw-alias-interactive-bg-hover\)/,
  )
  assert.match(
    USAGE_PAGE_CSS,
    /\.dsh-ai-usage-selectTrigger:focus-visible\s*\{[^}]*outline:\s*none[^}]*border-color:\s*var\(--dsw-alias-state-business-primary\)/,
  )
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectCaret\s*\{[^}]*flex:\s*none/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectMenu\s*\{[^}]*z-index:\s*60/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectMenu\s*\{[^}]*top:\s*calc\(100% \+ 4px\)/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectMenu\s*\{[^}]*border:\s*0/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectMenu\s*\{[^}]*border-radius:\s*var\(--dsw-radius-lg\)/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectMenu\s*\{[^}]*background:\s*var\(--dsw-menu-surface-fill,/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectMenu\s*\{[^}]*box-shadow:\s*var\(--dsw-elevation-prominent/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectMenu\s*\{[^}]*overflow:\s*hidden/)
  assert.equal(/\.dsh-ai-usage-selectMenu\s*\{[^}]*overflow-y:\s*auto/.test(USAGE_PAGE_CSS), false,
    'the rounded shell never scrolls; its inner list owns scrolling')
  assert.equal(/\.dsh-ai-usage-selectMenu\s*\{[^}]*max-height:/.test(USAGE_PAGE_CSS), false,
    'the rounded shell never clips its inner list with a max-height')
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectMenu\[hidden\]\s*\{[^}]*display:\s*none/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectMenuList\s*\{[^}]*max-height:\s*320px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectMenuList\s*\{[^}]*overflow-y:\s*auto/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectMenuList\s*\{[^}]*overscroll-behavior:\s*contain/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectMenuList\s*\{[^}]*scrollbar-width:\s*thin/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectMenuList::-webkit-scrollbar\s*\{[^}]*width:\s*8px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectMenuList::-webkit-scrollbar-track\s*\{[^}]*margin:\s*8px 0/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectMenuList::-webkit-scrollbar-thumb\s*\{[^}]*border-radius:\s*999px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectOption\s*\{[^}]*min-height:\s*34px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectOption\s*\{[^}]*border-radius:\s*var\(--dsw-radius-md\)/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectOptionActive/)
  assert.equal(USAGE_PAGE_CSS.includes('.dsh-ai-usage-select {'), false)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-hintBubble\s*\{[^}]*z-index:\s*60/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-hintBubble\s*\{[^}]*padding:\s*3px 7px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-hintBubble\s*\{[^}]*border:\s*none/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-hintBubble\s*\{[^}]*border-radius:\s*var\(--dsw-radius-sm,\s*8px\)/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-hintBubble\s*\{[^}]*background:\s*var\(--dsw-alias-tooltip-bg,/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-hintBubble\s*\{[^}]*color:\s*var\(--dsw-alias-tooltip-label,/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-hintBubble\s*\{[^}]*font-size:\s*13px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-hintBubble\s*\{[^}]*line-height:\s*20px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-hintBubble\s*\{[^}]*white-space:\s*pre-line/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-hintBubble\s*\{[^}]*box-shadow:\s*none/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-refreshHint\s*>\s*\.dsh-ai-usage-hintBubble\s*\{[^}]*top:\s*calc\(100% \+ 6px\)/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-refreshHint\s*>\s*\.dsh-ai-usage-hintBubble\s*\{[^}]*right:\s*0/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-capsuleClearHint\s*>\s*\.dsh-ai-usage-hintBubble\s*\{[^}]*z-index:\s*70/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-capsuleClearHint\s*>\s*\.dsh-ai-usage-hintBubble\s*\{[^}]*left:\s*0/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-capsuleClearHint\s*>\s*\.dsh-ai-usage-hintBubble\s*\{[^}]*max-width:\s*min\(320px,\s*calc\(100vw - 24px\)\)/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-capsuleClearHint\s*>\s*\.dsh-ai-usage-hintBubble\s*\{[^}]*font-size:\s*11px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-refreshButton\s*\{[^}]*height:\s*32px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-refreshButton\s*\{[^}]*padding:\s*0 12px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-refreshButton\s*\{[^}]*font-size:\s*13px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-refreshButton\s*\{[^}]*border:\s*0\.5px solid transparent/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-refreshButton\s*\{[^}]*box-shadow:\s*inset 0 0 0 var\(--dsh-hairline-width, 0\.5px\) var\(--dsh-button-outline-color, var\(--dsw-alias-border-l3\)\)/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-heading h1\s*\{[^}]*font-size:\s*20px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-heading h1\s*\{[^}]*line-height:\s*28px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-heading h1\s*\{[^}]*font-weight:\s*500/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-heading\s*\{[^}]*padding-top:\s*28px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-panel\s*\{[^}]*border:\s*0\.5px solid var\(--dsw-alias-settings-card-stroke\)/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-panel\s*\{[^}]*border-radius:\s*var\(--dsw-radius-xl,\s*20px\)/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-barChartHead\s*\{[^}]*align-items:\s*center/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-barChartHead\s*\{[^}]*justify-content:\s*space-between/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-barChartHead\s*\{[^}]*flex-wrap:\s*wrap/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-barChartHead\s*\{[^}]*gap:\s*8px 16px/)
  // The metric toggle moved from the chart header into the filter capsule row.
  assert.equal(USAGE_PAGE_CSS.includes('.dsh-ai-usage-filterTabs'), false)
  assert.equal(USAGE_PAGE_CSS.includes('.dsh-ai-usage-chip'), false)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-metricToggle\s*\{[^}]*height:\s*34px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-metricToggle\s*\{[^}]*border:\s*0\.5px solid var\(--dsw-alias-border-l4\)/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-metricToggle\s*\{[^}]*border-radius:\s*var\(--dsw-radius-md\)/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-metricToggle\s*\{[^}]*background-color:\s*var\(--dsw-alias-bg-layer-3\)/)
  assert.match(
    USAGE_PAGE_CSS,
    /\.dsh-ai-usage-metricToggle:hover\s*\{[^}]*background:\s*var\(--dsw-alias-interactive-bg-hover\)/,
  )
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-metricToggle:focus-visible\s*\{[^}]*border-color:\s*var\(--dsw-alias-state-business-primary\)/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-metricToggleIcon\s*\{[^}]*flex:\s*none/)
  // The legend row keeps a safe buffer above the plot's 16px SVG top inset so
  // hanging brush labels never collide with a wrapped legend.
  assert.match(CHART_CSS, /\.dsh-ai-usage-barChartHead\s*\{[^}]*flex:\s*none/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-barChartHead\s*\{[^}]*padding-bottom:\s*14px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-hint:hover\s*>\s*\.dsh-ai-usage-hintBubble/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-hint:has\(>\s*:focus-visible\)\s*>\s*\.dsh-ai-usage-hintBubble/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-statusDot\[data-tone='success'\]/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-statusDot\[data-tone='warn'\]/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-statusDot\[data-tone='error'\]/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-statusDot\s*\{[^}]*border-radius:\s*50%/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-body\s*\{[^}]*container-type:\s*inline-size/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-layout\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-layout\s*\{[^}]*transition:\s*opacity 150ms/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-layout\.dsh-ai-usage-refreshing\s*\{[^}]*opacity:\s*0\.72/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-panel\.dsh-ai-usage-refreshing\s*\{[^}]*opacity:\s*0\.72/)
  assert.match(
    USAGE_PAGE_CSS,
    /@container \(min-width: 1080px\)\s*\{\s*\.dsh-ai-usage-layout\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/,
  )
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-content\s*\{[^}]*max-width:\s*calc\(1440px/)
  assert.equal(USAGE_PAGE_CSS.includes('.dsh-ai-usage-unitPrice'), false)
  assert.equal(USAGE_PAGE_CSS.includes('.dsh-ai-usage-panelTitle'), false)
  assert.equal(USAGE_PAGE_CSS.includes('.dsh-ai-usage-panelMeta'), false)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-cellMain\s*\{[^}]*display:\s*block/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-cellSub\s*\{[^}]*font-size:\s*10px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-tdTotal\s*\{[^}]*text-align:\s*right/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-table\s*\{[^}]*min-width:\s*430px/)
  for (const color of ['#60a5fa', '#34d399', '#fbbf24', '#f87171', '#94a3b8']) {
    assert.ok(CHART_CSS.includes(color), `chart palette includes ${color}`)
  }
  assert.match(CHART_CSS, /\.dsh-ai-usage-sourceRow\s*\{[^}]*grid-template-columns:\s*8px minmax\(0,\s*1fr\) auto/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-chartLegend\s*\{[^}]*display:\s*flex/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-chartLegend\s*\{[^}]*flex-wrap:\s*wrap/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-chartLegend\s*\{[^}]*justify-content:\s*flex-end/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-chartLegend\s*\{[^}]*margin:\s*0/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-chartLegendSwatch\s*\{[^}]*width:\s*7px/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-chartLegendSwatch\s*\{[^}]*height:\s*7px/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-chartLegendSwatch\s*\{[^}]*border-radius:\s*2px/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-chartLegendProvider\s*\{[^}]*font-size:\s*10px/)
  assert.match(CHART_CSS, /\.dsh-ai-usage-chartLegendProvider\s*\{[^}]*color:\s*var\(--dsw-alias-label-tertiary\)/)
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

test('chart and breakdown cards are compact, equal height only in dual columns, and clip rounded content', () => {
  const ruleBlock = (selector: string): string => {
    const start = USAGE_PAGE_CSS.indexOf(`${selector} {`)
    assert.ok(start >= 0, `${selector} rule exists`)
    return USAGE_PAGE_CSS.slice(start, USAGE_PAGE_CSS.indexOf('}', start) + 1)
  }
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-layout\s*\{[^}]*align-items:\s*stretch/)
  const containerStart = USAGE_PAGE_CSS.indexOf('@container (min-width: 1080px)')
  assert.ok(containerStart >= 0, 'dual-column container query exists')
  const containerEnd = USAGE_PAGE_CSS.indexOf('.dsh-ai-usage-loading', containerStart)
  const containerBlock = USAGE_PAGE_CSS.slice(containerStart, containerEnd === -1 ? undefined : containerEnd)
  assert.match(
    containerBlock,
    /\.dsh-ai-usage-layout\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/,
  )
  assert.match(containerBlock, /\.dsh-ai-usage-layout\s*\{[^}]*align-items:\s*stretch/)
  assert.doesNotMatch(containerBlock, /\.dsh-ai-usage-tablePanel/)
  assert.doesNotMatch(containerBlock, /\.dsh-ai-usage-tableWrap/)

  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-panel\s*\{[^}]*overflow:\s*hidden/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-panel\s*\{[^}]*border-radius:\s*var\(--dsw-radius-xl,\s*20px\)/)
  // Single-column breakdown/catalog panels hug their rows up to a 360px scroll cap.
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-tablePanel\s*\{[^}]*display:\s*flex/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-tablePanel\s*\{[^}]*flex-direction:\s*column/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-tablePanel\s*\{[^}]*height:\s*auto/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-tablePanel\s*\{[^}]*max-height:\s*360px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-tablePanel\s*\{[^}]*min-height:\s*0/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-tablePanel\s*\{[^}]*overflow:\s*hidden/)
  assert.doesNotMatch(ruleBlock('.dsh-ai-usage-tablePanel'), /overflow:\s*visible/)
  assert.doesNotMatch(ruleBlock('.dsh-ai-usage-tablePanel'), /height:\s*380px/)
  // The chart card is tightened to fit its actual content instead of leaving a large void.
  assert.match(ruleBlock('.dsh-ai-usage-barChartPanel'), /(?:^|[^-])height:\s*330px/)
  assert.doesNotMatch(ruleBlock('.dsh-ai-usage-barChartPanel'), /min-height:\s*330px/)
  // In dual columns the breakdown card matches the chart height exactly, while the
  // pricing catalog in the second row keeps its auto height/scroll cap.
  assert.match(
    USAGE_PAGE_CSS,
    /@container \(min-width: 1080px\)\s*\{\s*\.dsh-ai-usage-tablePanel:not\(\.dsh-ai-usage-pricingPanel\)\s*\{[^}]*height:\s*330px/,
  )

  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-tableWrap\s*\{[^}]*flex:\s*1;/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-tableWrap\s*\{[^}]*min-height:\s*0;/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-tableWrap\s*\{[^}]*overflow-x:\s*auto;/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-tableWrap\s*\{[^}]*overflow-y:\s*auto;/)
  assert.doesNotMatch(
    USAGE_PAGE_CSS,
    /\.dsh-ai-usage-tableWrap\s*\{[^}]*overscroll-behavior:\s*contain/,
    'table scrolling chains to the page instead of trapping scroll inside the table',
  )
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-selectMenuList\s*\{[^}]*overscroll-behavior:\s*contain/,
    'the dropdown list still contains its own scroll')
  assert.match(
    USAGE_PAGE_CSS,
    /\.dsh-ai-usage-tableWrap\s*\{[^}]*border-top-left-radius:\s*calc\(var\(--dsw-radius-xl,\s*20px\)\s*-\s*1px\)/,
  )
  assert.match(
    USAGE_PAGE_CSS,
    /\.dsh-ai-usage-tableWrap\s*\{[^}]*border-top-right-radius:\s*calc\(var\(--dsw-radius-xl,\s*20px\)\s*-\s*1px\)/,
  )
  assert.doesNotMatch(ruleBlock('.dsh-ai-usage-tableWrap'), /max-height:/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-tableWrap\s*\{[^}]*scrollbar-width:\s*thin;/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-tableWrap::-webkit-scrollbar-track\s*\{[^}]*margin:\s*8px 0/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-tableWrap::-webkit-scrollbar-thumb\s*\{[^}]*border-radius:\s*999px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-tableWrap::-webkit-scrollbar-thumb\s*\{[^}]*background:\s*color-mix\(/)

  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-table thead th\s*\{[^}]*position:\s*sticky;/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-table thead th\s*\{[^}]*top:\s*0;/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-table thead th\s*\{[^}]*z-index:\s*2;/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-table thead th\s*\{[^}]*background:\s*var\(--dsw-alias-bg-layer-2,/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-table thead th\s*\{[^}]*border-bottom:\s*none;/)
  assert.match(
    USAGE_PAGE_CSS,
    /\.dsh-ai-usage-table thead th\s*\{[^}]*box-shadow:\s*inset 0 -1px 0 var\(--dsw-alias-border-l2,\s*var\(--dsw-alias-border-l3\)\);/,
  )
  // Body rows draw only a bottom divider, so the first row never doubles the
  // header's inset bottom line with a top border of its own.
  const tbodyTdBlock = ruleBlock('.dsh-ai-usage-table tbody td')
  assert.match(tbodyTdBlock, /border-top:\s*none;/)
  assert.match(
    tbodyTdBlock,
    /border-bottom:\s*1px solid var\(--dsw-alias-border-l2,\s*var\(--dsw-alias-border-l3\)\);/,
  )
  assert.equal((tbodyTdBlock.match(/border-top:/g) ?? []).length, 1,
    'tbody cells declare only border-top: none')
  assert.doesNotMatch(ruleBlock('.dsh-ai-usage-table td'), /border-(?:top|bottom)/)
  assert.equal(USAGE_PAGE_CSS.includes('.dsh-ai-usage-table tbody tr:last-child td'), false)
  assert.doesNotMatch(USAGE_PAGE_CSS, /\.dsh-ai-usage-table (?:td|tbody td)[^{]*\{[^}]*border-top:\s*0\.5px/)

  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-statusHint > \.dsh-ai-usage-hintBubble\s*\{[^}]*top:\s*50%;/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-statusHint > \.dsh-ai-usage-hintBubble\s*\{[^}]*bottom:\s*auto;/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-statusHint > \.dsh-ai-usage-hintBubble\s*\{[^}]*left:\s*calc\(100% \+ 8px\);/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-statusHint > \.dsh-ai-usage-hintBubble\s*\{[^}]*transform:\s*translateY\(-50%\);/)

  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-tableSearch\s*\{[^}]*display:\s*flex/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-tableSearch\s*\{[^}]*align-items:\s*center/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-tableSearch\s*\{[^}]*justify-content:\s*flex-start/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-tableSearch\s*\{[^}]*gap:\s*8px/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-tableSearch\s*\{[^}]*padding:\s*8px 10px/)
  assert.match(
    USAGE_PAGE_CSS,
    /\.dsh-ai-usage-tableSearch\s*\{[^}]*border-top:\s*1px solid var\(--dsw-alias-border-l2,\s*var\(--dsw-alias-border-l3\)\)/,
  )
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-tableSearch\s*\{[^}]*border-bottom:\s*none/)
  assert.match(
    USAGE_PAGE_CSS,
    /\.dsh-ai-usage-tableSearch\s*\{[^}]*border-bottom-left-radius:\s*calc\(var\(--dsw-radius-xl,\s*20px\)\s*-\s*1px\)/,
  )
  assert.match(
    USAGE_PAGE_CSS,
    /\.dsh-ai-usage-tableSearch\s*\{[^}]*border-bottom-right-radius:\s*calc\(var\(--dsw-radius-xl,\s*20px\)\s*-\s*1px\)/,
  )
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-tableSearchField\s*\{[^}]*border:\s*0\.5px solid var\(--dsw-alias-border-l3\)/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-tableSearchField\s*\{[^}]*border-radius:\s*var\(--dsw-radius-md\)/)
  assert.match(ruleBlock('.dsh-ai-usage-tableSearchField'), /flex:\s*1;/)
  assert.match(ruleBlock('.dsh-ai-usage-tableSearchField'), /min-width:\s*0;/)
  assert.doesNotMatch(ruleBlock('.dsh-ai-usage-tableSearchField'), /width:\s*min\(260px/)
  assert.match(
    USAGE_PAGE_CSS,
    /\.dsh-ai-usage-tableSearchField:focus-within\s*\{[^}]*border-color:\s*var\(--dsw-alias-state-business-primary\)/,
  )
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-tableEmpty\s*\{[^}]*flex:\s*1/)
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-tableEmpty\s*\{[^}]*min-height:\s*0/)
  assert.match(
    USAGE_PAGE_CSS,
    /\.dsh-ai-usage-tableEmpty\s*\{[^}]*border-top-left-radius:\s*calc\(var\(--dsw-radius-xl,\s*20px\)\s*-\s*1px\)/,
  )
  assert.match(
    USAGE_PAGE_CSS,
    /\.dsh-ai-usage-tableEmpty\s*\{[^}]*border-top-right-radius:\s*calc\(var\(--dsw-radius-xl,\s*20px\)\s*-\s*1px\)/,
  )
  assert.match(USAGE_PAGE_CSS, /\.dsh-ai-usage-tableSearchClear\s*\{[^}]*border-radius:\s*50%/)
  assert.match(
    USAGE_PAGE_CSS,
    /\.dsh-ai-usage-selectMenu\[data-placement='up'\]\s*\{[^}]*bottom:\s*calc\(100% \+ 4px\)/,
  )
  assert.match(
    USAGE_PAGE_CSS,
    /\.dsh-ai-usage-selectMenu\[data-align='right'\]\s*\{[^}]*right:\s*0;/,
  )
  const groupTriggerBlock = ruleBlock('.dsh-ai-usage-tableGroupMenu .dsh-ai-usage-selectTrigger')
  assert.match(groupTriggerBlock, /height:\s*28px/)
  assert.match(groupTriggerBlock, /border:\s*0\.5px solid var\(--dsw-alias-border-l3\)/)
  assert.match(groupTriggerBlock, /border-radius:\s*var\(--dsw-radius-md\)/)
  assert.equal(USAGE_PAGE_CSS.includes('.dsh-ai-usage-menuOpen'), false,
    'the table card never toggles overflow while the grouping menu opens')
})
