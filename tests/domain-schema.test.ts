import test from 'node:test'
import assert from 'node:assert/strict'
import { aiUsageDomain, type PendingLedgerBatch } from '../src/host/domain.ts'
import type { HourBucket } from '../src/shared/types.ts'

const BUCKET: HourBucket = {
  hourEpochMs: Date.UTC(2025, 0, 1, 10),
  provider: 'openai',
  model: 'gpt-4o',
  inputTokens: 1,
  outputTokens: 2,
  cacheReadTokens: 3,
  cacheWriteTokens: 4,
  reasoningTokens: 5,
  requests: 6,
  updatedAt: 7,
}

test('hour bucket schema accepts worked buckets and legacy buckets without workdir', () => {
  const schema = aiUsageDomain.tables.buckets.valueSchema
  const worked = { ...BUCKET, workdir: '/home/user/repo' }

  const parsedWorked = schema.safeParse(worked)
  assert.equal(parsedWorked.success, true)
  assert.equal(parsedWorked.success && parsedWorked.data.workdir, '/home/user/repo')

  const parsedLegacy = schema.safeParse(BUCKET)
  assert.equal(parsedLegacy.success, true)
  assert.equal(parsedLegacy.success && parsedLegacy.data.workdir, undefined)

  // Strictness and type validation still reject malformed rows.
  assert.equal(schema.safeParse({ ...BUCKET, workdir: 42 }).success, false)
  assert.equal(schema.safeParse({ ...BUCKET, unexpected: true }).success, false)
})

test('pending batch global schema validates buckets with and without workdir', () => {
  const schema = aiUsageDomain.global.schema
  const batch: PendingLedgerBatch = {
    buckets: [
      { ...BUCKET, workdir: '/home/user/repo' },
      BUCKET,
    ],
    cursors: [],
  }

  const parsed = schema.safeParse({ fetchedAt: 0, models: [], pendingBatch: batch })
  assert.equal(parsed.success, true)
  assert.equal(parsed.success && parsed.data.pendingBatch?.buckets[0]?.workdir, '/home/user/repo')
  assert.equal(parsed.success && parsed.data.pendingBatch?.buckets[1]?.workdir, undefined)

  const invalid = schema.safeParse({
    fetchedAt: 0,
    models: [],
    pendingBatch: { ...batch, buckets: [{ ...BUCKET, workdir: 42 }] },
  })
  assert.equal(invalid.success, false)
})
