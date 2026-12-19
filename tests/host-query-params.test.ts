import test from 'node:test'
import assert from 'node:assert/strict'
import { parseUsageQueryParams } from '../src/host/index.ts'

test('legacy usage.query payloads parse unchanged', () => {
  assert.deepEqual(
    parseUsageQueryParams({
      startMs: 1,
      endMs: 2,
      granularity: 'hour',
      tzOffsetMinutes: 480,
      provider: 'openai',
      model: 'gpt-4o',
    }),
    {
      startMs: 1,
      endMs: 2,
      granularity: 'hour',
      tzOffsetMinutes: 480,
      provider: 'openai',
      model: 'gpt-4o',
    },
  )
  assert.deepEqual(
    parseUsageQueryParams({
      startMs: 1,
      endMs: 2,
      granularity: 'day',
      tzOffsetMinutes: 0,
      provider: '',
      model: '',
    }),
    {
      startMs: 1,
      endMs: 2,
      granularity: 'day',
      tzOffsetMinutes: 0,
    },
  )
})

test('range all allows omitted bounds and granularity', () => {
  assert.deepEqual(
    parseUsageQueryParams({ range: 'all', tzOffsetMinutes: 480 }),
    { range: 'all', tzOffsetMinutes: 480 },
  )
  assert.deepEqual(
    parseUsageQueryParams({
      range: 'all',
      tzOffsetMinutes: 0,
      provider: 'openai',
      model: 'gpt-4o',
    }),
    { range: 'all', tzOffsetMinutes: 0, provider: 'openai', model: 'gpt-4o' },
  )
})

test('range all preserves explicit granularity and validates optional field types', () => {
  assert.deepEqual(
    parseUsageQueryParams({
      range: 'all',
      startMs: 10,
      endMs: 20,
      granularity: 'hour',
      tzOffsetMinutes: 0,
    }),
    {
      range: 'all',
      startMs: 10,
      endMs: 20,
      granularity: 'hour',
      tzOffsetMinutes: 0,
    },
  )
  assert.throws(
    () => parseUsageQueryParams({ range: 'all', startMs: '10', tzOffsetMinutes: 0 }),
    /startMs must be a finite number/u,
  )
  assert.throws(
    () => parseUsageQueryParams({ range: 'all', endMs: Number.NaN, tzOffsetMinutes: 0 }),
    /endMs must be a finite number/u,
  )
  assert.throws(
    () => parseUsageQueryParams({ range: 'all', granularity: 'week', tzOffsetMinutes: 0 }),
    /granularity must be 'hour' or 'day'/u,
  )
})

test('non-all ranges keep strict validation', () => {
  assert.throws(() => parseUsageQueryParams({ range: '24h', tzOffsetMinutes: 0 }), /startMs/u)
  assert.throws(
    () => parseUsageQueryParams({ range: '7d', startMs: 0, tzOffsetMinutes: 0 }),
    /endMs/u,
  )
  assert.throws(
    () => parseUsageQueryParams({ startMs: 0, endMs: 1, tzOffsetMinutes: 0 }),
    /granularity/u,
  )
  assert.throws(
    () => parseUsageQueryParams({ range: '1y', tzOffsetMinutes: 0 }),
    /range must be/u,
  )
  assert.throws(
    () => parseUsageQueryParams({ range: 'all', tzOffsetMinutes: Number.POSITIVE_INFINITY }),
    /tzOffsetMinutes/u,
  )
  assert.throws(
    () => parseUsageQueryParams({ range: 'all', tzOffsetMinutes: 0, provider: 1 }),
    /provider/u,
  )
  assert.throws(
    () => parseUsageQueryParams({ range: 'all', tzOffsetMinutes: 0, model: 1 }),
    /model/u,
  )
  assert.throws(() => parseUsageQueryParams(null), /object payload/u)
})
