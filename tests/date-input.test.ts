import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  createHooks,
  createJsxRuntime,
  createLoader,
  findAllElements,
  type JsxElement,
} from './support/tsx-harness.ts'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))

function keyEvent(key: string, onBlur?: () => void) {
  return {
    key,
    defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true },
    currentTarget: { blur: () => { onBlur?.() } },
  }
}

function setupInput(overrides: Record<string, unknown> = {}) {
  const hooks = createHooks()
  const load = createLoader(hooks.react, createJsxRuntime())
  const { DateInput } = load(path.join(projectRoot, 'src/client/components/DateInput.tsx')).exports as {
    DateInput: (props: unknown) => unknown
  }
  const changes: string[] = []
  const props: Record<string, any> = {
    id: 'dsh-ai-usage-filter-start-date',
    ariaLabel: 'Start date',
    value: '2026-12-19',
    onChange: (next: string) => {
      changes.push(next)
      props.value = next
    },
    ...overrides,
  }
  return {
    hooks,
    props,
    changes,
    render: () => hooks.render(DateInput, props) as JsxElement,
  }
}

test('DateInput renders a pure numeric text capsule without icons or calendar popovers', () => {
  const { render, hooks } = setupInput({ invalid: true })
  const input = render()
  assert.equal(input.type, 'input')
  assert.equal(input.props.type, 'text')
  assert.equal(input.props.inputMode, 'numeric')
  assert.equal(input.props.id, 'dsh-ai-usage-filter-start-date')
  assert.equal(input.props.className, 'dsh-ai-usage-dateInput')
  assert.equal(input.props.value, '2026-12-19')
  assert.equal(input.props.placeholder, 'YYYY-MM-DD')
  assert.equal(input.props.autoComplete, 'off')
  assert.equal(input.props.spellCheck, false)
  assert.equal(input.props['aria-label'], 'Start date')
  assert.equal(input.props['aria-invalid'], true)
  assert.equal(findAllElements(input, element => element.type === 'svg').length, 0)
  assert.equal(findAllElements(input, element => element.type === 'button').length, 0)
  assert.equal(findAllElements(input, element => element.props.role === 'dialog').length, 0)
  hooks.dispose()
})

test('Enter commits flexible numeric formats and clamps month-end overflow using the current year', () => {
  const input = setupInput({ value: '2026-12-19' })
  let node = input.render()

  node.props.onChange({ target: { value: '20261217' } })
  node = input.render()
  assert.equal(node.props.value, '20261217', 'draft stays editable until committed')
  assert.deepEqual([...input.changes], [])
  const enter = keyEvent('Enter')
  node.props.onKeyDown(enter)
  assert.equal(enter.defaultPrevented, true)
  node = input.render()
  assert.equal(node.props.value, '2026-12-17')
  assert.deepEqual([...input.changes], ['2026-12-17'])

  // Month-day shorthand reuses the year from the current committed value.
  node.props.onChange({ target: { value: '04-31' } })
  node = input.render()
  node.props.onKeyDown(keyEvent('Enter'))
  node = input.render()
  assert.equal(node.props.value, '2026-04-30')
  assert.equal(input.changes.at(-1), '2026-04-30')

  // Non-leap February clamps to Feb 28; leap year 2024 clamps to Feb 29.
  node.props.onChange({ target: { value: '2026-02-31' } })
  node = input.render()
  node.props.onKeyDown(keyEvent('Enter'))
  node = input.render()
  assert.equal(node.props.value, '2026-02-28')
  assert.equal(input.changes.at(-1), '2026-02-28')

  node.props.onChange({ target: { value: '2024-02-30' } })
  node = input.render()
  node.props.onKeyDown(keyEvent('Enter'))
  node = input.render()
  assert.equal(node.props.value, '2024-02-29')
  assert.equal(input.changes.at(-1), '2024-02-29')

  // Blurring after Enter does not fire a duplicate onChange.
  const countBeforeBlur = input.changes.length
  node.props.onBlur()
  assert.equal(input.changes.length, countBeforeBlur)
  input.hooks.dispose()
})

test('blur commits valid input and reverts invalid input back to the committed value', () => {
  const input = setupInput({ value: '2026-12-19' })
  let node = input.render()

  node.props.onChange({ target: { value: '12-17' } })
  node = input.render()
  node.props.onBlur()
  node = input.render()
  assert.equal(node.props.value, '2026-12-17')
  assert.deepEqual([...input.changes], ['2026-12-17'])

  for (const invalidText of ['13-01', '00-10', 'abc', '']) {
    node.props.onChange({ target: { value: invalidText } })
    node = input.render()
    node.props.onBlur()
    node = input.render()
    assert.equal(node.props.value, '2026-12-17', `${JSON.stringify(invalidText)} reverts on blur`)
  }
  assert.deepEqual([...input.changes], ['2026-12-17'])

  // Enter on invalid input also reverts without emitting onChange.
  node.props.onChange({ target: { value: 'abc' } })
  node = input.render()
  node.props.onKeyDown(keyEvent('Enter'))
  node = input.render()
  assert.equal(node.props.value, '2026-12-17')
  assert.deepEqual([...input.changes], ['2026-12-17'])
  input.hooks.dispose()
})

test('Escape discards edits, reverts to the committed value, and skips the blur commit', () => {
  const input = setupInput({ value: '2026-12-19' })
  let node = input.render()

  node.props.onChange({ target: { value: '2026-12-25' } })
  node = input.render()

  let blurred = 0
  const esc = keyEvent('Escape', () => {
    blurred += 1
    // Simulate synchronous browser blur firing before React flushes setDraft.
    node.props.onBlur()
  })
  node.props.onKeyDown(esc)
  assert.equal(esc.defaultPrevented, true)
  assert.equal(blurred, 1)
  node = input.render()
  assert.equal(node.props.value, '2026-12-19')
  assert.deepEqual([...input.changes], [], 'Escape never commits even when blur fires synchronously')

  // A subsequent normal edit and blur still commits cleanly.
  node.props.onFocus()
  node.props.onChange({ target: { value: '2026-12-20' } })
  node = input.render()
  node.props.onBlur()
  node = input.render()
  assert.equal(node.props.value, '2026-12-20')
  assert.deepEqual([...input.changes], ['2026-12-20'])
  input.hooks.dispose()
})

test('external value updates sync the displayed draft', () => {
  const input = setupInput({ value: '2026-12-19' })
  let node = input.render()
  assert.equal(node.props.value, '2026-12-19')
  node.props.onChange({ target: { value: '2026-12-9' } })
  node = input.render()
  assert.equal(node.props.value, '2026-12-9')

  input.props.value = '2026-01-05'
  input.render()
  node = input.render()
  assert.equal(node.props.value, '2026-01-05')
  input.hooks.dispose()
})

test('locale bundles stay aligned after removing unused datePicker keys', () => {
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
  assert.equal(Object.keys(en).some(key => key.startsWith('datePicker.')), false)
})

test('hourly mode renders a two-segment capsule with editable date, two-digit hour, and muted :00 suffix', () => {
  const input = setupInput({
    value: '2026-12-17 08:00',
    granularity: 'hour',
    defaultHour: 0,
    hourAriaLabel: 'Start hour',
    invalid: true,
  })
  let group = input.render()
  assert.equal(group.type, 'span')
  assert.equal(group.props.className, 'dsh-ai-usage-dateInputGroup')
  assert.equal(group.props['data-invalid'], 'true')

  const inputs = findAllElements(group, element => element.type === 'input')
  assert.equal(inputs.length, 2)
  const [dateInput, hourInput] = inputs
  assert.equal(dateInput!.props.value, '2026-12-17')
  assert.equal(dateInput!.props['aria-label'], 'Start date')
  assert.equal(hourInput!.props.value, '08')
  assert.equal(hourInput!.props.maxLength, 2)
  assert.equal(hourInput!.props['aria-label'], 'Start hour')

  const suffix = findAllElements(group, element => element.props.className === 'dsh-ai-usage-dateMinuteSuffix')[0]!
  assert.equal(suffix.props['aria-hidden'], 'true')
  let mouseDownPrevented = false
  suffix.props.onMouseDown({ preventDefault: () => { mouseDownPrevented = true } })
  assert.equal(mouseDownPrevented, true)

  // Editing hour independently pads single digits and clamps > 23 to 23.
  hourInput!.props.onChange({ target: { value: '6' } })
  group = input.render()
  findAllElements(group, element => element.type === 'input')[1]!.props.onKeyDown(keyEvent('Enter'))
  group = input.render()
  assert.equal(findAllElements(group, element => element.type === 'input')[1]!.props.value, '06')
  assert.equal(input.changes.at(-1), '2026-12-17 06:00')

  findAllElements(group, element => element.type === 'input')[1]!.props.onChange({ target: { value: '25' } })
  group = input.render()
  findAllElements(group, element => element.type === 'input')[1]!.props.onBlur()
  group = input.render()
  assert.equal(findAllElements(group, element => element.type === 'input')[1]!.props.value, '23')
  assert.equal(input.changes.at(-1), '2026-12-17 23:00')

  // Non-numeric hour reverts without emitting onChange; Escape skips sync blur.
  const countBeforeInvalid = input.changes.length
  findAllElements(group, element => element.type === 'input')[1]!.props.onChange({ target: { value: 'ab' } })
  group = input.render()
  findAllElements(group, element => element.type === 'input')[1]!.props.onBlur()
  group = input.render()
  assert.equal(findAllElements(group, element => element.type === 'input')[1]!.props.value, '23')
  assert.equal(input.changes.length, countBeforeInvalid)

  findAllElements(group, element => element.type === 'input')[1]!.props.onChange({ target: { value: '05' } })
  group = input.render()
  const hourNode = findAllElements(group, element => element.type === 'input')[1]!
  hourNode.props.onKeyDown(keyEvent('Escape', () => { hourNode.props.onBlur() }))
  group = input.render()
  assert.equal(findAllElements(group, element => element.type === 'input')[1]!.props.value, '23')
  assert.equal(input.changes.length, countBeforeInvalid)

  // Editing date keeps the committed hour; pasting date+hour updates both with clamping.
  findAllElements(group, element => element.type === 'input')[0]!.props.onChange({ target: { value: '04-31' } })
  group = input.render()
  findAllElements(group, element => element.type === 'input')[0]!.props.onKeyDown(keyEvent('Enter'))
  group = input.render()
  assert.equal(input.changes.at(-1), '2026-04-30 23:00')

  findAllElements(group, element => element.type === 'input')[0]!.props.onChange({ target: { value: '2026-04-31 8' } })
  group = input.render()
  findAllElements(group, element => element.type === 'input')[0]!.props.onBlur()
  group = input.render()
  assert.equal(input.changes.at(-1), '2026-04-30 08:00')
  input.hooks.dispose()
})

test('hourly mode fills default hours 00 and 23 when the committed value is date-only', () => {
  const start = setupInput({ value: '2026-12-17', granularity: 'hour', defaultHour: 0 })
  const end = setupInput({ value: '2026-12-23', granularity: 'hour', defaultHour: 23 })
  assert.equal(findAllElements(start.render(), element => element.type === 'input')[1]!.props.value, '00')
  assert.equal(findAllElements(end.render(), element => element.type === 'input')[1]!.props.value, '23')
  start.hooks.dispose()
  end.hooks.dispose()
})
