import test from 'node:test'
import assert from 'node:assert/strict'
import { cacheSplit } from '../src/client/summary-detail.ts'

test('cacheSplit reports cache hits and misses (input + cacheWrite) without a third total', () => {
  assert.deepEqual(
    cacheSplit({ inputTokens: 1000, cacheReadTokens: 2000, cacheWriteTokens: 250 }),
    { hit: 2000, miss: 1250 },
  )
  assert.equal('total' in cacheSplit({ inputTokens: 1, cacheReadTokens: 2, cacheWriteTokens: 3 }), false)
  assert.deepEqual(
    cacheSplit({ inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }),
    { hit: 0, miss: 0 },
  )
})
