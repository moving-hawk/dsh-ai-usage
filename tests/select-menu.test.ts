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

const OPTIONS = [
  { value: '24h', label: '24h' },
  { value: '7d', label: '7d' },
  { value: '30d', label: '30d' },
  { value: 'all', label: 'All' },
  { value: 'custom', label: 'Custom' },
]

function byClass(node: unknown, className: string): JsxElement[] {
  return findAllElements(node, (element) => {
    const value = element.props.className
    return typeof value === 'string' && value.split(/\s+/).includes(className)
  })
}

function keyEvent(key: string) {
  return {
    key,
    defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true },
  }
}

function setupMenu(overrides: Record<string, unknown> = {}) {
  const hooks = createHooks()
  const load = createLoader(hooks.react, createJsxRuntime())
  const { SelectMenu } = load(path.join(projectRoot, 'src/client/components/SelectMenu.tsx')).exports as {
    SelectMenu: (props: unknown) => unknown
  }
  const changes: string[] = []
  const openCalls: boolean[] = []
  const props: Record<string, any> = {
    id: 'dsh-ai-usage-filter-range',
    ariaLabel: 'Time range',
    value: '24h',
    options: OPTIONS,
    onChange: (next: string) => {
      changes.push(next)
      props.value = next
    },
    open: false,
    onOpenChange: (next: boolean) => {
      openCalls.push(next)
      props.open = next
    },
    ...overrides,
  }
  return {
    hooks,
    props,
    changes,
    openCalls,
    render: () => hooks.render(SelectMenu, props),
  }
}

function triggerOf(tree: unknown): JsxElement {
  return byClass(tree, 'dsh-ai-usage-selectTrigger')[0]!
}

function menuOf(tree: unknown): JsxElement {
  return byClass(tree, 'dsh-ai-usage-selectMenu')[0]!
}

function listOf(tree: unknown): JsxElement {
  return byClass(tree, 'dsh-ai-usage-selectMenuList')[0]!
}

function optionElements(tree: unknown): JsxElement[] {
  return findAllElements(tree, element => element.props.role === 'option')
}

test('trigger is a compact button with text, caret, and listbox aria wiring', () => {
  const { render } = setupMenu()
  const tree = render()
  const trigger = triggerOf(tree)
  assert.equal(trigger.type, 'button')
  assert.equal(trigger.props['aria-haspopup'], 'listbox')
  assert.equal(trigger.props['aria-expanded'], false)
  assert.equal(trigger.props['aria-controls'], 'dsh-ai-usage-filter-range-listbox')
  assert.equal(trigger.props['aria-label'], 'Time range')
  assert.equal(collectText(trigger), '24h')
  const caret = byClass(trigger, 'dsh-ai-usage-selectCaret')[0]!
  assert.equal(caret.type, 'svg')
  assert.equal(caret.props.width, '12')
  assert.equal(caret.props.height, '12')
  assert.equal(caret.props.viewBox, '1 1 14 14')
  assert.equal(caret.props['aria-hidden'], 'true')
  assert.equal(findAllElements(caret, element => element.type === 'path').length, 1)
  assert.equal(collectText(caret), '', 'the chevron is a thin SVG stroke, not a text glyph')

  const menu = menuOf(tree)
  assert.equal(menu.props.hidden, true)
  const list = listOf(tree)
  assert.equal(list.props.role, 'listbox')
  assert.equal(list.props.id, 'dsh-ai-usage-filter-range-listbox')
  assert.equal(list.props['aria-label'], 'Time range')
  assert.equal(optionElements(tree).length, 0, 'closed menus render no options')
  assert.equal(findAllElements(tree, element => element.type === 'select').length, 0)
})

test('opening shows rounded option buttons, marks the selected option with a check, and selecting closes', () => {
  const { render, props, changes, openCalls } = setupMenu({ value: '7d' })
  let tree = render()
  triggerOf(tree).props.onClick()
  tree = render()
  assert.equal(openCalls.at(-1), true)
  assert.equal(props.open, true)
  assert.equal(triggerOf(tree).props['aria-expanded'], true)
  const menu = menuOf(tree)
  assert.equal(menu.props.hidden, false)
  const options = optionElements(tree)
  assert.equal(options.length, 5)
  assert.deepEqual(options.map(option => option.type), ['button', 'button', 'button', 'button', 'button'])
  assert.deepEqual(options.map(option => option.props['aria-selected']), [false, true, false, false, false])
  assert.deepEqual(options.map(option => collectText(option)), ['24h', '7d✓', '30d', 'All', 'Custom'])
  assert.match(String(options[1]!.props.className), /dsh-ai-usage-selectOptionActive/)
  assert.equal(listOf(tree).props['aria-activedescendant'], 'dsh-ai-usage-filter-range-option-1')

  options[2]!.props.onClick()
  tree = render()
  assert.equal(changes.at(-1), '30d')
  assert.equal(openCalls.at(-1), false)
  assert.equal(triggerOf(tree).props['aria-expanded'], false)
  assert.equal(collectText(triggerOf(tree)), '30d')
  assert.equal(menuOf(tree).props.hidden, true)
})

test('keyboard navigation moves the active option and Enter selects it; Escape closes', () => {
  const { render, props, changes } = setupMenu({ value: '24h' })
  let tree = render()
  triggerOf(tree).props.onKeyDown(keyEvent('ArrowDown'))
  tree = render()
  assert.equal(props.open, true)
  assert.equal(triggerOf(tree).props['aria-expanded'], true)

  triggerOf(tree).props.onKeyDown(keyEvent('ArrowDown'))
  tree = render()
  let options = optionElements(tree)
  assert.match(String(options[1]!.props.className), /dsh-ai-usage-selectOptionActive/)
  assert.equal(listOf(tree).props['aria-activedescendant'], 'dsh-ai-usage-filter-range-option-1')

  triggerOf(tree).props.onKeyDown(keyEvent('ArrowUp'))
  tree = render()
  options = optionElements(tree)
  assert.match(String(options[0]!.props.className), /dsh-ai-usage-selectOptionActive/)

  triggerOf(tree).props.onKeyDown(keyEvent('End'))
  tree = render()
  options = optionElements(tree)
  assert.match(String(options[4]!.props.className), /dsh-ai-usage-selectOptionActive/)

  triggerOf(tree).props.onKeyDown(keyEvent('Enter'))
  tree = render()
  assert.equal(changes.at(-1), 'custom')
  assert.equal(props.open, false)
  assert.equal(triggerOf(tree).props['aria-expanded'], false)

  // Reopen with ArrowUp (highlights the last option) and close with Escape.
  triggerOf(tree).props.onKeyDown(keyEvent('ArrowUp'))
  tree = render()
  assert.equal(props.open, true)
  assert.match(String(optionElements(tree)[4]!.props.className), /dsh-ai-usage-selectOptionActive/)
  triggerOf(tree).props.onKeyDown(keyEvent('Escape'))
  tree = render()
  assert.equal(props.open, false)
  assert.equal(triggerOf(tree).props['aria-expanded'], false)
})

test('Enter or Space opens a closed trigger without changing the value', () => {
  for (const key of ['Enter', ' ']) {
    const menu = setupMenu()
    let tree = menu.render()
    triggerOf(tree).props.onKeyDown(keyEvent(key))
    tree = menu.render()
    assert.equal(menu.props.open, true, `${key} opens the menu`)
    assert.deepEqual(menu.changes, [], `${key} does not select immediately`)
    assert.equal(triggerOf(tree).props['aria-expanded'], true)
  }
})

test('hideCaret keeps the trigger label and menu behavior without rendering the dropdown caret', () => {
  const menu = setupMenu({ hideCaret: true, displayValue: '2026-12-20' })
  let tree = menu.render()
  let trigger = triggerOf(tree)
  assert.equal(collectText(trigger), '2026-12-20')
  assert.equal(byClass(trigger, 'dsh-ai-usage-selectCaret').length, 0)
  assert.equal(findAllElements(tree, element => element.props.className === 'dsh-ai-usage-selectCaret').length, 0,
    'no caret is rendered when hideCaret is true')

  trigger.props.onClick()
  tree = menu.render()
  assert.equal(menu.props.open, true)
  trigger = triggerOf(tree)
  assert.equal(trigger.props['aria-expanded'], true)
  assert.equal(trigger.props['aria-controls'], 'dsh-ai-usage-filter-range-listbox')
  assert.equal(optionElements(tree).length, 5, 'the menu still opens with all options')
})

test('the rounded menu shell wraps a separate scrollable listbox that owns the options', () => {
  const { render } = setupMenu({ open: true, placement: 'up', align: 'right' })
  const tree = render()
  const menu = menuOf(tree)
  assert.equal(menu.props['data-placement'], 'up')
  assert.equal(menu.props['data-align'], 'right')
  assert.equal(menu.props.hidden, false)

  const list = byClass(menu, 'dsh-ai-usage-selectMenuList')
  assert.equal(list.length, 1, 'the menu shell has exactly one scrollable list child')
  assert.equal(list[0]!.props.role, 'listbox')
  assert.equal(list[0]!.props['aria-label'], 'Time range')
  assert.equal(list[0]!.props.id, 'dsh-ai-usage-filter-range-listbox')
  assert.equal(list[0]!.props['aria-activedescendant'], 'dsh-ai-usage-filter-range-option-0')
  const options = optionElements(list[0]!)
  assert.equal(options.length, 5, 'all options render inside the scrollable listbox')
  assert.equal(findAllElements(menu, element => element.props.role === 'option').length, 5)
})

test('an open menu registers outside-click and Escape listeners on the document and cleans them up', () => {
  type Listener = (event: { key?: string; target?: unknown }) => void
  const listeners = new Map<string, Set<Listener>>()
  const fakeDocument = {
    addEventListener(type: string, listener: Listener) {
      const set = listeners.get(type) ?? new Set<Listener>()
      set.add(listener)
      listeners.set(type, set)
    },
    removeEventListener(type: string, listener: Listener) {
      listeners.get(type)?.delete(listener)
    },
  }
  const original = (globalThis as { document?: unknown }).document
  ;(globalThis as { document?: unknown }).document = fakeDocument
  try {
    const menu = setupMenu({ open: true })
    menu.render()
    assert.ok((listeners.get('pointerdown')?.size ?? 0) > 0)
    assert.ok((listeners.get('keydown')?.size ?? 0) > 0)

    for (const listener of listeners.get('pointerdown') ?? []) listener({ target: null })
    assert.equal(menu.props.open, false)
    assert.equal(menu.openCalls.at(-1), false)

    menu.props.open = true
    menu.render()
    for (const listener of listeners.get('keydown') ?? []) listener({ key: 'Escape' })
    assert.equal(menu.props.open, false)
    assert.equal(menu.openCalls.at(-1), false)

    menu.hooks.dispose()
    for (const set of listeners.values()) assert.equal(set.size, 0, 'listeners are removed on unmount')
  } finally {
    if (original === undefined) delete (globalThis as { document?: unknown }).document
    else (globalThis as { document?: unknown }).document = original
  }
})

test('keyboard navigation calls scrollIntoView({ block: "nearest" }) on the active option', () => {
  const manyOptions = Array.from({ length: 30 }, (_, index) => ({
    value: `opt-${index}`,
    label: `Option ${index}`,
  }))
  const menu = setupMenu({
    options: manyOptions,
    value: 'opt-0',
    open: true,
  })
  const scrolled: Array<{ index: number; arg: unknown }> = []
  const attachRefs = (tree: unknown): void => {
    const options = findAllElements(tree, element => element.props.role === 'option')
    options.forEach((option, index) => {
      option.props.ref?.({
        scrollIntoView: (arg: unknown) => { scrolled.push({ index, arg }) },
      })
    })
  }

  let tree = menu.render()
  attachRefs(tree)
  // First effect ran before mock refs attached; move via End to exercise scrollIntoView.
  triggerOf(tree).props.onKeyDown(keyEvent('End'))
  tree = menu.render()
  attachRefs(tree)
  menu.render()
  assert.deepEqual(scrolled.at(-1), { index: 29, arg: { block: 'nearest' } })

  triggerOf(tree).props.onKeyDown(keyEvent('Home'))
  tree = menu.render()
  attachRefs(tree)
  menu.render()
  assert.deepEqual(scrolled.at(-1), { index: 0, arg: { block: 'nearest' } })

  triggerOf(tree).props.onKeyDown(keyEvent('ArrowDown'))
  tree = menu.render()
  attachRefs(tree)
  menu.render()
  assert.deepEqual(scrolled.at(-1), { index: 1, arg: { block: 'nearest' } })
  menu.hooks.dispose()
})
