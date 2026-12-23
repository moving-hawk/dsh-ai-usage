import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  BRUSH_DRAG_THRESHOLD,
  brushBucketEndMs,
  brushSlotIndexAt,
  buildBrushSelection,
} from '../src/client/chart-brush.ts'
import { buildBrushQueryParams } from '../src/client/usage-state.ts'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))
const HOUR_MS = 3_600_000

test('hourly buckets end one millisecond before the next hour; daily buckets end at local midnight', () => {
  assert.equal(brushBucketEndMs(1_700_000_000_000, 'hour'), 1_700_000_000_000 + HOUR_MS - 1)
  const dayStart = new Date(2025, 0, 15, 0, 0, 0, 0).getTime()
  assert.equal(
    brushBucketEndMs(dayStart, 'day'),
    new Date(2025, 0, 15, 23, 59, 59, 999).getTime(),
  )
})

test('daily bucket end follows the local calendar day across a DST transition', () => {
  const script = `
import { pathToFileURL } from 'node:url'
const root = process.env.PROJECT_ROOT
const { brushBucketEndMs } = await import(pathToFileURL(root + '/src/client/chart-brush.ts').href)
const dayStart = new Date(2025, 2, 9, 0, 0, 0, 0).getTime()
const end = brushBucketEndMs(dayStart, 'day')
const expected = new Date(2025, 2, 9, 23, 59, 59, 999).getTime()
if (end !== expected) throw new Error('mismatch: ' + end + ' vs ' + expected)
if (end - dayStart !== 23 * 3_600_000 - 1) throw new Error('expected a 23-hour local day, got ' + (end - dayStart))
console.log('ok')
`
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: projectRoot,
    env: { ...process.env, TZ: 'America/New_York', PROJECT_ROOT: projectRoot },
    encoding: 'utf8',
  })
  assert.equal(result.status, 0, result.stderr || result.stdout)
  assert.match(result.stdout, /ok/)
})

test('pointer x maps to the containing bucket slot and clamps beyond both plot edges', () => {
  const plotLeft = 64
  const slotWidth = 20
  const count = 5
  assert.equal(brushSlotIndexAt(64, plotLeft, slotWidth, count), 0)
  assert.equal(brushSlotIndexAt(64 + 19.9, plotLeft, slotWidth, count), 0)
  assert.equal(brushSlotIndexAt(64 + 20, plotLeft, slotWidth, count), 1)
  assert.equal(brushSlotIndexAt(64 + 49, plotLeft, slotWidth, count), 2)
  assert.equal(brushSlotIndexAt(-999, plotLeft, slotWidth, count), 0)
  assert.equal(brushSlotIndexAt(9999, plotLeft, slotWidth, count), count - 1)
  assert.equal(brushSlotIndexAt(10, plotLeft, 0, count), 0)
  assert.equal(brushSlotIndexAt(10, plotLeft, slotWidth, 0), 0)
})

test('selection orders anchor and target indexes and derives inclusive ms bounds', () => {
  const series = Array.from({ length: 4 }, (_, index) => ({
    bucketMs: new Date(2025, 0, 15 + index, 0, 0, 0, 0).getTime(),
  }))
  const forward = buildBrushSelection(series, 3, 1, 'day')
  assert.deepEqual(forward, {
    startIndex: 1,
    endIndex: 3,
    startMs: series[1]!.bucketMs,
    endMs: new Date(2025, 0, 18, 23, 59, 59, 999).getTime(),
  })
  const backward = buildBrushSelection(series, 0, 1, 'hour')
  assert.deepEqual(backward, {
    startIndex: 0,
    endIndex: 1,
    startMs: series[0]!.bucketMs,
    endMs: series[1]!.bucketMs + HOUR_MS - 1,
  })
  assert.equal(buildBrushSelection([], 0, 0, 'day'), null)
  assert.equal(BRUSH_DRAG_THRESHOLD, 6)
})

test('brush query params carry inclusive bounds, granularity, timezone, and active filters', () => {
  const selection = { startMs: 100, endMs: 200 }
  assert.deepEqual(
    buildBrushQueryParams(
      { granularity: 'hour', provider: '', model: '', workdir: '' },
      selection,
      480,
    ),
    { startMs: 100, endMs: 200, granularity: 'hour', tzOffsetMinutes: 480 },
  )
  assert.deepEqual(
    buildBrushQueryParams(
      { granularity: 'day', provider: 'openai', model: 'gpt', workdir: '__uncategorized__' },
      selection,
      -300,
    ),
    {
      startMs: 100,
      endMs: 200,
      granularity: 'day',
      tzOffsetMinutes: -300,
      provider: 'openai',
      model: 'gpt',
      workdir: '',
    },
  )
  assert.equal(
    'workdir' in buildBrushQueryParams(
      { granularity: 'day', provider: '', model: '', workdir: '' },
      selection,
      0,
    ),
    false,
  )
})
