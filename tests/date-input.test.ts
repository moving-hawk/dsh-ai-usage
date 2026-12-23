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

function mockInputNode(name: string, events: string[], onBlur?: () => void) {
  return {
    name,
    focus() { events.push(`focus:${name}`) },
    select() { events.push(`select:${name}`) },
    blur() {
      events.push(`blur:${name}`)
      onBlur?.()
    },
  }
}

function segmentInputs(group: JsxElement): JsxElement[] {
  return findAllElements(group, element => element.type === 'input')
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

test('DateInput renders daily YYYY-MM-DD segments without icons, popovers, or :00 suffix', () => {
  const { render, hooks } = setupInput({ invalid: true })
  const group = render()
  assert.equal(group.type, 'span')
  assert.equal(group.props.className, 'dsh-ai-usage-dateInputGroup')
  assert.equal(group.props['data-invalid'], 'true')

  const inputs = segmentInputs(group)
  assert.equal(inputs.length, 3)
  assert.deepEqual(inputs.map(node => node.props.value), ['2026', '12', '19'])
  assert.deepEqual(inputs.map(node => node.props.maxLength), [4, 2, 2])
  assert.deepEqual(inputs.map(node => node.props.placeholder), ['YYYY', 'MM', 'DD'])
  assert.deepEqual(inputs.map(node => node.props.inputMode), ['numeric', 'numeric', 'numeric'])
  assert.equal(inputs[0]!.props.id, 'dsh-ai-usage-filter-start-date')
  assert.equal(inputs[0]!.props['aria-label'], 'Start date')
  assert.equal(inputs[0]!.props['aria-invalid'], true)

  const seps = findAllElements(group, element => element.props.className === 'dsh-ai-usage-dateSep')
  assert.equal(seps.length, 2)
  assert.deepEqual(seps.map(node => node.props['aria-hidden']), ['true', 'true'])
  assert.equal(findAllElements(group, element => element.props.className === 'dsh-ai-usage-dateMinuteSuffix').length, 0)
  assert.equal(findAllElements(group, element => element.type === 'svg').length, 0)
  assert.equal(findAllElements(group, element => element.type === 'button').length, 0)
  assert.equal(findAllElements(group, element => element.props.role === 'dialog').length, 0)
  hooks.dispose()
})

test('focus selects all text, mouseup keeps the selection, non-digits are ignored, and full segments auto-advance', () => {
  const input = setupInput({ value: '2026-12-19', granularity: 'hour', defaultHour: 0 })
  let group = input.render()
  let [year, month, day, hour] = segmentInputs(group)
  const events: string[] = []
  year!.props.ref.current = mockInputNode('year', events)
  month!.props.ref.current = mockInputNode('month', events)
  day!.props.ref.current = mockInputNode('day', events)
  hour!.props.ref.current = mockInputNode('hour', events)

  // Focusing a segment selects its full text; mouseup prevents deselection.
  let selected = 0
  year!.props.onFocus({ currentTarget: { select: () => { selected += 1 } } })
  assert.equal(selected, 1)
  let mouseUpPrevented = false
  year!.props.onMouseUp({ preventDefault: () => { mouseUpPrevented = true } })
  assert.equal(mouseUpPrevented, true)

  // Pure non-digits leave the segment unchanged and never advance.
  year!.props.onChange({ target: { value: 'abcd' } })
  group = input.render()
  assert.equal(segmentInputs(group)[0]!.props.value, '2026')
  assert.deepEqual([...events], [])

  // Typing 4 digits in year auto-focuses and selects month.
  segmentInputs(group)[0]!.props.onChange({ target: { value: '2024' } })
  assert.deepEqual([...events], ['focus:month', 'select:month'])

  // Typing 2 digits in month auto-advances to day, then 2 digits in day to hour.
  group = input.render()
  segmentInputs(group)[1]!.props.onChange({ target: { value: '02' } })
  assert.deepEqual(events.slice(-2), ['focus:day', 'select:day'])

  group = input.render()
  segmentInputs(group)[2]!.props.onChange({ target: { value: '30' } })
  assert.deepEqual(events.slice(-2), ['focus:hour', 'select:hour'])

  // Non-digit trailing char that strips back to the same 2 digits does not advance.
  const countBeforeNoop = events.length
  group = input.render()
  segmentInputs(group)[1]!.props.onChange({ target: { value: '02x' } })
  assert.equal(events.length, countBeforeNoop)

  // Leaving the capsule commits and clamps 2024-02-30 -> 2024-02-29.
  group.props.onBlur({ relatedTarget: null })
  group = input.render()
  assert.deepEqual(segmentInputs(group).map(node => node.props.value), ['2024', '02', '29', '00'])
  assert.deepEqual([...input.changes], ['2024-02-29 00:00'])
  input.hooks.dispose()
})

test('group blur ignores focus moves inside the capsule and commits when focus leaves', () => {
  const input = setupInput({ value: '2026-12-19' })
  let group = input.render()
  const [year, month] = segmentInputs(group)
  const insideNode = {}
  group.props.ref.current = {
    contains: (node: unknown) => node === insideNode,
  }

  year!.props.onChange({ target: { value: '2025' } })
  group = input.render()
  group.props.onBlur({ relatedTarget: insideNode })
  assert.deepEqual([...input.changes], [], 'moving between segments does not commit prematurely')

  month!.props.onChange({ target: { value: '04' } })
  group = input.render()
  group.props.onBlur({ relatedTarget: null })
  group = input.render()
  assert.deepEqual([...input.changes], ['2025-04-19'])
  input.hooks.dispose()
})

test('Enter commits, clamps month-end and hour overflow, and reverts invalid segments', () => {
  const input = setupInput({ value: '2026-12-19' })
  let group = input.render()

  // Month-end clamping: 2026-04-31 -> 2026-04-30.
  segmentInputs(group)[1]!.props.onChange({ target: { value: '4' } })
  group = input.render()
  segmentInputs(group)[2]!.props.onChange({ target: { value: '31' } })
  group = input.render()
  const enter = keyEvent('Enter')
  segmentInputs(group)[2]!.props.onKeyDown(enter)
  assert.equal(enter.defaultPrevented, true)
  group = input.render()
  assert.deepEqual(segmentInputs(group).map(node => node.props.value), ['2026', '04', '30'])
  assert.deepEqual([...input.changes], ['2026-04-30'])

  // Non-leap February clamps to Feb 28; invalid year/month/day revert.
  segmentInputs(group)[1]!.props.onChange({ target: { value: '02' } })
  group = input.render()
  segmentInputs(group)[2]!.props.onChange({ target: { value: '29' } })
  group = input.render()
  segmentInputs(group)[2]!.props.onKeyDown(keyEvent('Enter'))
  group = input.render()
  assert.equal(input.changes.at(-1), '2026-02-28')

  const beforeInvalid = input.changes.length
  segmentInputs(group)[0]!.props.onChange({ target: { value: '1969' } })
  segmentInputs(group)[1]!.props.onChange({ target: { value: '13' } })
  segmentInputs(group)[2]!.props.onChange({ target: { value: '0' } })
  group = input.render()
  segmentInputs(group)[0]!.props.onKeyDown(keyEvent('Enter'))
  group = input.render()
  assert.deepEqual(segmentInputs(group).map(node => node.props.value), ['2026', '02', '28'])
  assert.equal(input.changes.length, beforeInvalid)

  // Blurring after Enter does not emit a duplicate onChange.
  const countBeforeBlur = input.changes.length
  group.props.onBlur({ relatedTarget: null })
  assert.equal(input.changes.length, countBeforeBlur)
  input.hooks.dispose()
})

test('ArrowUp and ArrowDown nudge segments with wrap-around and month-end clamping', () => {
  const input = setupInput({
    value: '2026-01-31 23:00',
    granularity: 'hour',
    defaultHour: 23,
  })
  let group = input.render()

  // ArrowUp on month wraps Jan 31 -> Feb 28 (re-clamped).
  segmentInputs(group)[1]!.props.onKeyDown(keyEvent('ArrowUp'))
  group = input.render()
  assert.deepEqual(segmentInputs(group).map(node => node.props.value), ['2026', '02', '28', '23'])

  // ArrowUp on hour wraps 23 -> 00; ArrowDown wraps 00 -> 23.
  segmentInputs(group)[3]!.props.onKeyDown(keyEvent('ArrowUp'))
  group = input.render()
  assert.equal(segmentInputs(group)[3]!.props.value, '00')
  segmentInputs(group)[3]!.props.onKeyDown(keyEvent('ArrowDown'))
  group = input.render()
  assert.equal(segmentInputs(group)[3]!.props.value, '23')

  // ArrowUp on day wraps Feb 28 -> Feb 01.
  segmentInputs(group)[2]!.props.onKeyDown(keyEvent('ArrowUp'))
  group = input.render()
  assert.equal(segmentInputs(group)[2]!.props.value, '01')

  // Commit via Enter emits the normalized nudged value.
  segmentInputs(group)[2]!.props.onKeyDown(keyEvent('Enter'))
  assert.equal(input.changes.at(-1), '2026-02-01 23:00')
  input.hooks.dispose()
})

test('Escape discards edits, reverts all segments, and skips the synchronous blur commit', () => {
  const input = setupInput({ value: '2026-12-19' })
  let group = input.render()
  const [year, , day] = segmentInputs(group)
  year!.props.onChange({ target: { value: '2025' } })
  day!.props.onChange({ target: { value: '25' } })
  group = input.render()

  let blurred = 0
  const dayNode = segmentInputs(group)[2]!
  const esc = keyEvent('Escape', () => {
    blurred += 1
    group.props.onBlur({ relatedTarget: null })
  })
  dayNode.props.onKeyDown(esc)
  assert.equal(esc.defaultPrevented, true)
  assert.equal(blurred, 1)
  group = input.render()
  assert.deepEqual(segmentInputs(group).map(node => node.props.value), ['2026', '12', '19'])
  assert.deepEqual([...input.changes], [], 'Escape never commits even when blur fires synchronously')

  // A subsequent edit and blur commits cleanly.
  segmentInputs(group)[2]!.props.onFocus({ currentTarget: { select: () => {} } })
  segmentInputs(group)[2]!.props.onChange({ target: { value: '20' } })
  group = input.render()
  group.props.onBlur({ relatedTarget: null })
  group = input.render()
  assert.deepEqual(segmentInputs(group).map(node => node.props.value), ['2026', '12', '20'])
  assert.deepEqual([...input.changes], ['2026-12-20'])
  input.hooks.dispose()
})

test('external value updates sync the displayed draft', () => {
  const input = setupInput({ value: '2026-12-19' })
  let group = input.render()
  assert.deepEqual(segmentInputs(group).map(node => node.props.value), ['2026', '12', '19'])
  segmentInputs(group)[2]!.props.onChange({ target: { value: '9' } })
  group = input.render()
  assert.deepEqual(segmentInputs(group).map(node => node.props.value), ['2026', '12', '9'])

  input.props.value = '2026-01-05'
  input.render()
  group = input.render()
  assert.deepEqual(segmentInputs(group).map(node => node.props.value), ['2026', '01', '05'])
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

test('hourly mode adds the hour segment, muted :00 suffix, and clamps hours >23 to 23', () => {
  const input = setupInput({
    value: '2026-12-17 08:00',
    granularity: 'hour',
    defaultHour: 0,
    hourAriaLabel: 'Start hour',
  })
  let group = input.render()
  const inputs = segmentInputs(group)
  assert.equal(inputs.length, 4)
  assert.deepEqual(inputs.map(node => node.props.value), ['2026', '12', '17', '08'])
  assert.equal(inputs[3]!.props['aria-label'], 'Start hour')

  const events: string[] = []
  inputs[3]!.props.ref.current = mockInputNode('hour', events)
  const suffix = findAllElements(group, element => element.props.className === 'dsh-ai-usage-dateMinuteSuffix')[0]!
  assert.equal(suffix.props['aria-hidden'], 'true')
  let mouseDownPrevented = false
  suffix.props.onMouseDown({ preventDefault: () => { mouseDownPrevented = true } })
  assert.equal(mouseDownPrevented, true)
  assert.deepEqual([...events], ['focus:hour', 'select:hour'])

  segmentInputs(group)[3]!.props.onChange({ target: { value: '25' } })
  group = input.render()
  group.props.onBlur({ relatedTarget: null })
  group = input.render()
  assert.equal(segmentInputs(group)[3]!.props.value, '23')
  assert.equal(input.changes.at(-1), '2026-12-17 23:00')
  input.hooks.dispose()
})

test('hourly mode fills default hours 00 and 23 when the committed value is date-only', () => {
  const start = setupInput({ value: '2026-12-17', granularity: 'hour', defaultHour: 0 })
  const end = setupInput({ value: '2026-12-23', granularity: 'hour', defaultHour: 23 })
  assert.equal(segmentInputs(start.render())[3]!.props.value, '00')
  assert.equal(segmentInputs(end.render())[3]!.props.value, '23')
  start.hooks.dispose()
  end.hooks.dispose()
})
