import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultGranularityFor, resolveUsageRange } from '../src/host/range.ts'
import type { HourBucket, UsageQueryInput } from '../src/shared/types.ts'

const UTC = (year: number, month: number, day: number, hour = 0, minute = 0): number =>
  Date.UTC(year, month - 1, day, hour, minute)

function bucket(hourEpochMs: number): HourBucket {
  return {
    hourEpochMs,
    provider: 'openai',
    model: 'gpt-4o',
    inputTokens: 1,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 1,
    updatedAt: 1,
  }
}

function raw(value: unknown): UsageQueryInput {
  return value as UsageQueryInput
}

test('defaultGranularityFor is hourly for 24h and daily otherwise', () => {
  assert.equal(defaultGranularityFor('24h'), 'hour')
  assert.equal(defaultGranularityFor('7d'), 'day')
  assert.equal(defaultGranularityFor('30d'), 'day')
  assert.equal(defaultGranularityFor('custom'), 'day')
  assert.equal(defaultGranularityFor('all'), 'day')
  assert.equal(defaultGranularityFor(undefined), 'day')
})

test('all resolves from the earliest ledger bucket hour to now and defaults to day', () => {
  const buckets = [
    bucket(UTC(2025, 1, 3, 2)),
    bucket(UTC(2025, 1, 1, 10)),
  ]
  const now = UTC(2025, 1, 5, 7, 20)
  const resolved = resolveUsageRange({ range: 'all', tzOffsetMinutes: 0 }, buckets, now)
  assert.equal(resolved.startMs, UTC(2025, 1, 1, 10))
  assert.equal(resolved.endMs, now)
  assert.equal(resolved.granularity, 'day')
})

test('all respects an explicit granularity and ignores supplied bounds', () => {
  const buckets = [bucket(UTC(2025, 1, 2, 6))]
  const now = UTC(2025, 1, 4, 9)
  const resolved = resolveUsageRange(
    { range: 'all', startMs: 1, endMs: 2, granularity: 'hour', tzOffsetMinutes: 0 },
    buckets,
    now,
  )
  assert.equal(resolved.startMs, UTC(2025, 1, 2, 6))
  assert.equal(resolved.endMs, now)
  assert.equal(resolved.granularity, 'hour')
})

test('all extends the end to the latest bucket when it is newer than now', () => {
  const buckets = [
    bucket(UTC(2025, 1, 1, 10)),
    bucket(UTC(2025, 1, 10, 5)),
  ]
  const now = UTC(2025, 1, 5, 7)
  const resolved = resolveUsageRange({ range: 'all', tzOffsetMinutes: 0 }, buckets, now)
  assert.equal(resolved.startMs, UTC(2025, 1, 1, 10))
  assert.equal(resolved.endMs, UTC(2025, 1, 10, 5))
})

test('all falls back to today (local midnight) for an empty ledger', () => {
  const now = UTC(2025, 1, 5, 7, 20)
  // UTC+8: local Jan 5 15:20, whose day starts at Jan 4 16:00 UTC.
  const shanghai = resolveUsageRange({ range: 'all', tzOffsetMinutes: 480 }, [], now)
  assert.equal(shanghai.startMs, UTC(2025, 1, 4, 16))
  assert.equal(shanghai.endMs, now)
  assert.equal(shanghai.granularity, 'day')

  const utc = resolveUsageRange({ range: 'all', tzOffsetMinutes: 0 }, [], now)
  assert.equal(utc.startMs, UTC(2025, 1, 5))
  assert.equal(utc.endMs, now)

  const hourly = resolveUsageRange(
    { range: 'all', granularity: 'hour', tzOffsetMinutes: 0 },
    [],
    now,
  )
  assert.equal(hourly.granularity, 'hour')
  assert.equal(hourly.startMs, UTC(2025, 1, 5))
})

test('legacy explicit ranges stay untouched', () => {
  const startMs = UTC(2025, 1, 1, 10)
  const endMs = UTC(2025, 1, 1, 12)
  const resolved = resolveUsageRange(
    { startMs, endMs, granularity: 'hour', tzOffsetMinutes: 0 },
    [],
    UTC(2030, 1, 1),
  )
  assert.deepEqual(resolved, { startMs, endMs, granularity: 'hour' })

  // A preset plus explicit bounds still uses the bounds (old 24h/7d/30d/custom calls).
  const presetWithBounds = resolveUsageRange(
    { startMs, endMs, granularity: 'day', range: '24h', tzOffsetMinutes: 0 },
    [],
    UTC(2030, 1, 1),
  )
  assert.deepEqual(presetWithBounds, { startMs, endMs, granularity: 'day' })
})

test('invalid ranges are rejected', () => {
  const now = UTC(2025, 1, 5, 7)
  assert.throws(() => resolveUsageRange(
    { startMs: 10, endMs: 5, granularity: 'hour', tzOffsetMinutes: 0 },
    [],
    now,
  ), RangeError)
  assert.throws(() => resolveUsageRange(
    { startMs: 0, endMs: 10, granularity: 'hour', tzOffsetMinutes: 9999 },
    [],
    now,
  ), RangeError)
  assert.throws(() => resolveUsageRange(
    raw({ granularity: 'hour', tzOffsetMinutes: 0 }),
    [],
    now,
  ), RangeError)
  assert.throws(() => resolveUsageRange(
    raw({ range: 'custom', granularity: 'day', tzOffsetMinutes: 0 }),
    [],
    now,
  ), RangeError)
  assert.throws(() => resolveUsageRange(
    { startMs: 0, endMs: 10, granularity: 'week' as never, tzOffsetMinutes: 0 },
    [],
    now,
  ), RangeError)
})
