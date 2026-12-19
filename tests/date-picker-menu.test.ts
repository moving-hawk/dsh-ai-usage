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

const EN_MESSAGES: Record<string, string> = {
  'datePicker.monthLabel': '{month} {year}',
  'datePicker.monthNames': 'Jan,Feb,Mar,Apr,May,Jun,Jul,Aug,Sep,Oct,Nov,Dec',
  'datePicker.weekdays': 'Su,Mo,Tu,We,Th,Fr,Sa',
  'datePicker.placeholder': 'YYYY-MM-DD',
  'datePicker.previousMonth': 'Previous month',
  'datePicker.nextMonth': 'Next month',
  'datePicker.selectDate': 'Select {date}',
}

const ZH_MESSAGES: Record<string, string> = {
  'datePicker.monthLabel': '{year} 年 {month} 月',
  'datePicker.monthNames': '1,2,3,4,5,6,7,8,9,10,11,12',
  'datePicker.weekdays': '日,一,二,三,四,五,六',
  'datePicker.placeholder': 'YYYY-MM-DD',
  'datePicker.previousMonth': '上个月',
  'datePicker.nextMonth': '下个月',
  'datePicker.selectDate': '选择 {date}',
}

function translator(messages: Record<string, string>) {
  return (key: string, params: Record<string, unknown> = {}): string => {
    const template = messages[key] ?? key
    return template.replace(/\{(\w+)\}/g, (match, name: string) => (
      name in params ? String(params[name]) : match
    ))
  }
}

function localIso(year: number, month: number, day: number): string {
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${String(year).padStart(4, '0')}-${pad(month)}-${pad(day)}`
}

function todayIso(): string {
  const now = new Date()
  return localIso(now.getFullYear(), now.getMonth() + 1, now.getDate())
}

function keyEvent(key: string) {
  return {
    key,
    defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true },
  }
}

function byClass(node: unknown, className: string): JsxElement[] {
  return findAllElements(node, (element) => {
    const value = element.props.className
    return typeof value === 'string' && value.split(/\s+/).includes(className)
  })
}

function setupPicker(overrides: Record<string, unknown> = {}) {
  const hooks = createHooks()
  const load = createLoader(hooks.react, createJsxRuntime())
  const { DatePickerMenu } = load(path.join(projectRoot, 'src/client/components/DatePickerMenu.tsx')).exports as {
    DatePickerMenu: (props: unknown) => unknown
  }
  const changes: string[] = []
  const openCalls: boolean[] = []
  const props: Record<string, any> = {
    id: 'dsh-ai-usage-filter-start-date',
    ariaLabel: 'Start date',
    value: '2026-12-19',
    onChange: (next: string) => {
      changes.push(next)
      props.value = next
    },
    open: false,
    onOpenChange: (next: boolean) => {
      openCalls.push(next)
      props.open = next
    },
    t: translator(EN_MESSAGES),
    ...overrides,
  }
  return {
    hooks,
    props,
    changes,
    openCalls,
    render: () => hooks.render(DatePickerMenu, props),
  }
}

function triggerOf(tree: unknown): JsxElement {
  return byClass(tree, 'dsh-ai-usage-dateTrigger')[0]!
}

function panelOf(tree: unknown): JsxElement {
  return byClass(tree, 'dsh-ai-usage-datePanel')[0]!
}

function dayButtons(tree: unknown): JsxElement[] {
  return byClass(tree, 'dsh-ai-usage-dateDay')
}

function dayOf(tree: unknown, iso: string): JsxElement | undefined {
  return dayButtons(tree).find(button => button.props['aria-label'] === `Select ${iso}`
    || button.props['aria-label'] === `选择 ${iso}`)
}

function navButton(tree: unknown, label: string): JsxElement {
  const button = byClass(tree, 'dsh-ai-usage-dateNav')
    .find(node => node.props['aria-label'] === label)
  assert.ok(button, `${label} button exists`)
  return button!
}

test('trigger shows the ISO date with a line calendar icon and dialog aria wiring', () => {
  const { render } = setupPicker()
  const tree = render()
  const trigger = triggerOf(tree)
  assert.equal(trigger.type, 'button')
  assert.equal(trigger.props.id, 'dsh-ai-usage-filter-start-date-trigger')
  assert.equal(trigger.props['aria-label'], 'Start date')
  assert.equal(trigger.props['aria-haspopup'], 'dialog')
  assert.equal(trigger.props['aria-expanded'], false)
  assert.equal(trigger.props['aria-controls'], 'dsh-ai-usage-filter-start-date-panel')
  assert.equal(trigger.props['aria-invalid'], false)
  assert.equal(collectText(byClass(trigger, 'dsh-ai-usage-dateValue')[0]!), '2026-12-19')

  const icon = byClass(trigger, 'dsh-ai-usage-dateIcon')[0]!
  assert.equal(icon.type, 'svg')
  assert.equal(icon.props['aria-hidden'], 'true')
  assert.equal(icon.props.fill, 'none')
  assert.equal(icon.props.stroke, 'currentColor')
  assert.equal(findAllElements(icon, element => element.type === 'rect').length, 1)
  assert.equal(findAllElements(icon, element => element.type === 'path').length, 1)

  const panel = panelOf(tree)
  assert.equal(panel.props.id, 'dsh-ai-usage-filter-start-date-panel')
  assert.equal(panel.props.role, 'dialog')
  assert.equal(panel.props['aria-label'], 'Start date')
  assert.equal(panel.props.hidden, true)
  assert.equal(dayButtons(tree).length, 0, 'closed picker renders no day grid')
})

test('empty value shows the YYYY-MM-DD placeholder and marks the trigger invalid when asked', () => {
  const { render } = setupPicker({ value: '', invalid: true })
  const tree = render()
  const trigger = triggerOf(tree)
  assert.equal(trigger.props['aria-invalid'], true)
  const value = byClass(trigger, 'dsh-ai-usage-dateValue')[0]!
  assert.equal(collectText(value), 'YYYY-MM-DD')
  assert.ok(byClass(value, 'dsh-ai-usage-dateValuePlaceholder').length === 1
    || String(value.props.className).includes('dsh-ai-usage-dateValuePlaceholder'))
})

test('opening renders month navigation, a seven-column weekday header, and 42 day cells', () => {
  const { render, props, openCalls } = setupPicker()
  let tree = render()
  triggerOf(tree).props.onClick()
  tree = render()
  assert.equal(openCalls.at(-1), true)
  assert.equal(props.open, true)
  assert.equal(triggerOf(tree).props['aria-expanded'], true)
  assert.equal(panelOf(tree).props.hidden, false)

  assert.equal(byClass(tree, 'dsh-ai-usage-dateMonth')[0]!.type, 'span')
  assert.equal(collectText(byClass(tree, 'dsh-ai-usage-dateMonth')[0]!), 'Dec 2026')
  assert.deepEqual(
    byClass(tree, 'dsh-ai-usage-dateNav').map(button => collectText(button)),
    ['‹', '›'],
  )
  assert.deepEqual(
    byClass(tree, 'dsh-ai-usage-dateWeekday').map(node => collectText(node)),
    ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'],
  )

  const days = dayButtons(tree)
  assert.equal(days.length, 42)
  // December 1, 2026 is a Tuesday, so the grid starts on Sunday November 29.
  assert.equal(days[0]!.props['aria-label'], 'Select 2026-11-29')
  assert.equal(collectText(days[0]!), '29')
  assert.match(String(days[0]!.props.className), /dsh-ai-usage-dateDayOutside/)
  const dec1 = dayOf(tree, '2026-12-01')!
  assert.equal(collectText(dec1), '1')
  assert.doesNotMatch(String(dec1.props.className), /dsh-ai-usage-dateDayOutside/)
  // Selected date is highlighted softly and pressed.
  const selected = dayOf(tree, '2026-12-19')!
  assert.match(String(selected.props.className), /dsh-ai-usage-dateDaySelected/)
  assert.equal(selected.props['aria-pressed'], true)
  assert.equal(dayOf(tree, '2026-12-18')!.props['aria-pressed'], false)
})

test('month navigation moves between adjacent months', () => {
  const { render, props } = setupPicker()
  triggerOf(render()).props.onClick()
  let tree = render()
  navButton(tree, 'Next month').props.onClick()
  tree = render()
  assert.equal(collectText(byClass(tree, 'dsh-ai-usage-dateMonth')[0]!), 'Jan 2027')
  assert.equal(dayOf(tree, '2027-01-01') !== undefined, true)
  assert.equal(props.open, true, 'month navigation keeps the panel open')

  navButton(tree, 'Previous month').props.onClick()
  navButton(render(), 'Previous month').props.onClick()
  tree = render()
  assert.equal(collectText(byClass(tree, 'dsh-ai-usage-dateMonth')[0]!), 'Nov 2026')
})

test('clicking a day emits YYYY-MM-DD, closes the panel, and marks today with a thin outline', () => {
  const today = todayIso()
  const { render, props, changes, openCalls } = setupPicker({ value: today })
  triggerOf(render()).props.onClick()
  let tree = render()
  const [year, month, day] = today.split('-').map(Number) as [number, number, number]
  const todayCell = dayOf(tree, today)!
  assert.match(String(todayCell.props.className), /dsh-ai-usage-dateDayToday/)
  assert.match(String(todayCell.props.className), /dsh-ai-usage-dateDaySelected/)
  assert.equal(todayCell.props['aria-current'], 'date')
  assert.deepEqual(
    dayButtons(tree).filter(button => String(button.props.className).includes('dsh-ai-usage-dateDayToday')).length,
    1,
  )

  const target = localIso(year, month, 15)
  const targetCell = dayOf(tree, target)!
  targetCell.props.onClick()
  tree = render()
  assert.deepEqual(changes, [target])
  assert.equal(openCalls.at(-1), false)
  assert.equal(props.open, false)
  assert.equal(panelOf(tree).props.hidden, true)
})

test('clicking an adjacent-month day still emits its full ISO date', () => {
  const { render, changes } = setupPicker()
  triggerOf(render()).props.onClick()
  const tree = render()
  const outside = dayOf(tree, '2026-11-29')!
  outside.props.onClick()
  assert.deepEqual(changes, ['2026-11-29'])
})

test('Escape and ArrowDown work on the trigger', () => {
  const { render, props } = setupPicker()
  let tree = render()
  triggerOf(tree).props.onKeyDown(keyEvent('ArrowDown'))
  tree = render()
  assert.equal(props.open, true)
  triggerOf(tree).props.onKeyDown(keyEvent('Escape'))
  tree = render()
  assert.equal(props.open, false)
})

test('an open picker registers outside-click and Escape listeners and cleans them up', () => {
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
    const picker = setupPicker({ open: true })
    picker.render()
    assert.ok((listeners.get('pointerdown')?.size ?? 0) > 0)
    assert.ok((listeners.get('keydown')?.size ?? 0) > 0)

    for (const listener of listeners.get('pointerdown') ?? []) listener({ target: null })
    assert.equal(picker.props.open, false)
    assert.equal(picker.openCalls.at(-1), false)

    picker.props.open = true
    picker.render()
    for (const listener of listeners.get('keydown') ?? []) listener({ key: 'Escape' })
    assert.equal(picker.props.open, false)
    assert.equal(picker.openCalls.at(-1), false)

    picker.hooks.dispose()
    for (const set of listeners.values()) assert.equal(set.size, 0, 'listeners are removed on unmount')
  } finally {
    if (original === undefined) delete (globalThis as { document?: unknown }).document
    else (globalThis as { document?: unknown }).document = original
  }
})

test('Chinese locale renders Chinese month title and weekday headers', () => {
  const { render } = setupPicker({ t: translator(ZH_MESSAGES), value: '2026-12-19' })
  triggerOf(render()).props.onClick()
  const tree = render()
  assert.equal(collectText(byClass(tree, 'dsh-ai-usage-dateMonth')[0]!), '2026 年 12 月')
  assert.deepEqual(
    byClass(tree, 'dsh-ai-usage-dateWeekday').map(node => collectText(node)),
    ['日', '一', '二', '三', '四', '五', '六'],
  )
  assert.ok(dayOf(tree, '2026-12-19'), 'day aria-label uses the Chinese template')
})

test('datePicker locale keys stay aligned across English and Chinese', () => {
  const loadLocale = (locale: 'en' | 'zh'): Record<string, unknown> =>
    JSON.parse(fs.readFileSync(path.join(projectRoot, 'locale', `${locale}.json`), 'utf8')) as Record<string, unknown>

  const flatten = (value: Record<string, unknown>, prefix = ''): Record<string, string> => {
    const out: Record<string, string> = {}
    for (const [key, child] of Object.entries(value)) {
      const next = prefix === '' ? key : `${prefix}.${key}`
      if (typeof child === 'string') out[next] = child
      else Object.assign(out, flatten(child as Record<string, unknown>, next))
    }
    return out
  }

  const en = flatten(loadLocale('en'))
  const zh = flatten(loadLocale('zh'))
  assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort())
  for (const key of [
    'datePicker.monthLabel',
    'datePicker.monthNames',
    'datePicker.weekdays',
    'datePicker.placeholder',
    'datePicker.previousMonth',
    'datePicker.nextMonth',
    'datePicker.selectDate',
  ]) {
    assert.equal(typeof en[key], 'string', `en defines ${key}`)
    assert.equal(typeof zh[key], 'string', `zh defines ${key}`)
  }
  assert.equal(en['datePicker.monthNames']!.split(',').length, 12)
  assert.equal(zh['datePicker.monthNames']!.split(',').length, 12)
  assert.equal(en['datePicker.weekdays']!.split(',').length, 7)
  assert.equal(zh['datePicker.weekdays']!.split(',').length, 7)
  assert.equal(en['datePicker.monthLabel'], '{month} {year}')
  assert.equal(zh['datePicker.monthLabel'], '{year} 年 {month} 月')
})
