import test from 'node:test'
import assert from 'node:assert/strict'
import {
  customRangeProblem,
  defaultGranularity,
  initialRangeDates,
  normalizeDateInputForGranularity,
  parseFlexibleDateInput,
  parseFlexibleDateTimeInput,
  parseFlexibleHourInput,
  parseLocalDate,
  resolveQueryRange,
} from '../src/client/range.ts'

function localMs(year: number, month: number, day: number, hour = 0, minute = 0): number {
  return new Date(year, month - 1, day, hour, minute).getTime()
}

test('default granularity follows the quick range', () => {
  assert.equal(defaultGranularity('24h'), 'hour')
  assert.equal(defaultGranularity('7d'), 'day')
  assert.equal(defaultGranularity('30d'), 'day')
  assert.equal(defaultGranularity('all'), 'day')
  assert.equal(defaultGranularity('custom'), 'day')
})

test('parseLocalDate validates dates and day boundaries', () => {
  const start = parseLocalDate('2025-02-03', false)
  assert.equal(start, localMs(2025, 2, 3, 0, 0))
  assert.equal(parseLocalDate('2025-02-03', true), new Date(2025, 1, 3, 23, 59, 59, 999).getTime())
  assert.equal(parseLocalDate('2025-02-31', false), undefined)
  assert.equal(parseLocalDate('not-a-date', false), undefined)
})

test('24h starts at the UTC hour boundary minus exactly 23 hours', () => {
  const now = localMs(2025, 1, 15, 12, 30)
  const range = resolveQueryRange({ range: '24h', startDate: '', endDate: '' }, now)
  assert.equal(range.ok, true)
  if (!range.ok) return
  const hourMs = 3_600_000
  assert.equal(range.startMs, Math.floor(now / hourMs) * hourMs - 23 * hourMs)
  assert.equal(range.endMs, now)
})

test('7d and 30d ranges start at local midnight and include today', () => {
  const now = localMs(2025, 1, 15, 12, 30)
  const week = resolveQueryRange({ range: '7d', startDate: '', endDate: '' }, now)
  const month = resolveQueryRange({ range: '30d', startDate: '', endDate: '' }, now)
  assert.ok(week.ok && month.ok)
  if (!week.ok || !month.ok) return
  assert.equal(week.startMs, localMs(2025, 1, 9))
  assert.equal(month.startMs, localMs(2024, 12, 17))
})

test('custom range covers inclusive local days when valid', () => {
  const range = resolveQueryRange({ range: 'custom', startDate: '2025-01-02', endDate: '2025-01-04' }, 0)
  assert.ok(range.ok)
  if (!range.ok) return
  assert.equal(range.startMs, localMs(2025, 1, 2))
  assert.equal(range.endMs, new Date(2025, 0, 4, 23, 59, 59, 999).getTime())
})

test('custom range rejects missing, malformed, and inverted dates instead of falling back', () => {
  const missingStart = resolveQueryRange({ range: 'custom', startDate: '', endDate: '2025-01-04' }, 0)
  assert.deepEqual(missingStart, { ok: false, problem: 'missing' })
  const missingEnd = resolveQueryRange({ range: 'custom', startDate: '2025-01-02', endDate: '' }, 0)
  assert.deepEqual(missingEnd, { ok: false, problem: 'missing' })
  const inverted = resolveQueryRange({ range: 'custom', startDate: '2025-01-04', endDate: '2025-01-02' }, 0)
  assert.deepEqual(inverted, { ok: false, problem: 'order' })
  const malformed = resolveQueryRange({ range: 'custom', startDate: '2025-02-31', endDate: '2025-03-02' }, 0)
  assert.deepEqual(malformed, { ok: false, problem: 'invalid' })

  assert.equal(customRangeProblem({ range: '24h', startDate: '', endDate: '' }), null)
  assert.equal(customRangeProblem({ range: 'custom', startDate: '', endDate: '' }), 'missing')
  assert.equal(customRangeProblem({ range: 'custom', startDate: '2025-01-04', endDate: '2025-01-02' }), 'order')
})

test('initial range dates span seven inclusive local days', () => {
  const dates = initialRangeDates(new Date(2025, 0, 15, 12, 0))
  assert.deepEqual(dates, { startDate: '2025-01-09', endDate: '2025-01-15' })
})

test('all history has no client-side bounds; the Host resolves it from the ledger', () => {
  assert.equal(customRangeProblem({ range: 'all', startDate: '', endDate: '' }), null)
  const resolved = resolveQueryRange({ range: 'all', startDate: '', endDate: '' }, 12345)
  assert.deepEqual(resolved, { ok: true, startMs: 0, endMs: 12345 })
})

test('parseFlexibleDateInput accepts separators, compact digits, and month-day shorthands', () => {
  assert.equal(parseFlexibleDateInput('2026-12-17', 2025), '2026-12-17')
  assert.equal(parseFlexibleDateInput('2026/12/17', 2025), '2026-12-17')
  assert.equal(parseFlexibleDateInput('2026.12.17', 2025), '2026-12-17')
  assert.equal(parseFlexibleDateInput('2026-4-5', 2025), '2026-04-05')
  assert.equal(parseFlexibleDateInput('  20261217  ', 2025), '2026-12-17')
  assert.equal(parseFlexibleDateInput('12-17', 2026), '2026-12-17')
  assert.equal(parseFlexibleDateInput('1-5', 2026), '2026-01-05')
  assert.equal(parseFlexibleDateInput('12/17', 2026), '2026-12-17')
  assert.equal(parseFlexibleDateInput('12.17', 2026), '2026-12-17')
})

test('parseFlexibleDateInput clamps overflow days to the month end and respects leap years', () => {
  assert.equal(parseFlexibleDateInput('2026-04-31', 2026), '2026-04-30')
  assert.equal(parseFlexibleDateInput('04-31', 2026), '2026-04-30')
  assert.equal(parseFlexibleDateInput('2026-02-29', 2026), '2026-02-28')
  assert.equal(parseFlexibleDateInput('2026-02-31', 2026), '2026-02-28')
  assert.equal(parseFlexibleDateInput('02-29', 2026), '2026-02-28')
  assert.equal(parseFlexibleDateInput('02-31', 2026), '2026-02-28')
  assert.equal(parseFlexibleDateInput('2024-02-30', 2026), '2024-02-29')
  assert.equal(parseFlexibleDateInput('02-30', 2024), '2024-02-29')
  assert.equal(parseFlexibleDateInput('20260231', 2026), '2026-02-28')
})

test('parseFlexibleDateInput rejects out-of-range years, invalid months, zero days, and junk', () => {
  for (const raw of [
    '',
    '   ',
    'abc',
    '13-01',
    '00-10',
    '2026-13-01',
    '2026-00-10',
    '2026-02-00',
    '1969-12-31',
    '20260015',
    '2026-01/02',
    '2026-01-02-03',
  ]) {
    assert.equal(parseFlexibleDateInput(raw, 2026), null, `${JSON.stringify(raw)} is rejected`)
  }
  assert.equal(parseFlexibleDateInput('12-17', 1969), null)
})

test('parseFlexibleHourInput normalizes 0..23, clamps >23 to 23, and rejects non-digits', () => {
  assert.equal(parseFlexibleHourInput('0'), '00')
  assert.equal(parseFlexibleHourInput('8'), '08')
  assert.equal(parseFlexibleHourInput('23'), '23')
  assert.equal(parseFlexibleHourInput('25'), '23')
  assert.equal(parseFlexibleHourInput('99'), '23')
  assert.equal(parseFlexibleHourInput(''), null)
  assert.equal(parseFlexibleHourInput('ab'), null)
  assert.equal(parseFlexibleHourInput('-1'), null)
})

test('parseFlexibleDateTimeInput parses hourly formats, clamps month-end and hour, and fills defaults', () => {
  assert.equal(parseFlexibleDateTimeInput('2026-12-17 8', 2026, 0), '2026-12-17 08:00')
  assert.equal(parseFlexibleDateTimeInput('2026-12-17 08:30', 2026, 0), '2026-12-17 08:00')
  assert.equal(parseFlexibleDateTimeInput('12-17 08:00', 2026, 0), '2026-12-17 08:00')
  assert.equal(parseFlexibleDateTimeInput('12-17 8', 2026, 0), '2026-12-17 08:00')
  assert.equal(parseFlexibleDateTimeInput('20261217 9', 2026, 0), '2026-12-17 09:00')
  assert.equal(parseFlexibleDateTimeInput('2026-04-31 25', 2026, 0), '2026-04-30 23:00')
  assert.equal(parseFlexibleDateTimeInput('04-31 08', 2026, 0), '2026-04-30 08:00')
  assert.equal(parseFlexibleDateTimeInput('2026-12-17', 2026, 0), '2026-12-17 00:00')
  assert.equal(parseFlexibleDateTimeInput('2026-12-17', 2026, 23), '2026-12-17 23:00')

  for (const raw of ['', 'abc', '13-01 08', '2026-12-17 08:99', '2026-12-17 ab', '2026-12-17 08 00']) {
    assert.equal(parseFlexibleDateTimeInput(raw, 2026, 0), null, `${JSON.stringify(raw)} is rejected`)
  }
})

test('parseLocalDate and custom range support inclusive hourly boundaries and order checks', () => {
  assert.equal(
    parseLocalDate('2026-12-17 08:00', false),
    new Date(2026, 11, 17, 8, 0, 0, 0).getTime(),
  )
  assert.equal(
    parseLocalDate('2026-12-17 23:00', true),
    new Date(2026, 11, 17, 23, 59, 59, 999).getTime(),
  )
  assert.equal(parseLocalDate('2026-12-17 24:00', false), undefined)
  assert.equal(parseLocalDate('2026-02-31 08:00', false), undefined)

  const singleHour = resolveQueryRange({
    range: 'custom',
    startDate: '2026-12-17 10:00',
    endDate: '2026-12-17 10:00',
  }, 0)
  assert.deepEqual(singleHour, {
    ok: true,
    startMs: new Date(2026, 11, 17, 10, 0, 0, 0).getTime(),
    endMs: new Date(2026, 11, 17, 10, 59, 59, 999).getTime(),
  })
  assert.equal(customRangeProblem({
    range: 'custom',
    startDate: '2026-12-17 11:00',
    endDate: '2026-12-17 10:00',
  }), 'order')
})

test('normalizeDateInputForGranularity converts cleanly between day and hour formats', () => {
  assert.equal(normalizeDateInputForGranularity('2026-12-17', 'hour', 0), '2026-12-17 00:00')
  assert.equal(normalizeDateInputForGranularity('2026-12-17', 'hour', 23), '2026-12-17 23:00')
  assert.equal(normalizeDateInputForGranularity('2026-12-17 08:00', 'hour', 0), '2026-12-17 08:00')
  assert.equal(normalizeDateInputForGranularity('2026-12-17 08:00', 'day', 0), '2026-12-17')
  assert.equal(normalizeDateInputForGranularity('', 'hour', 0), '')
})
