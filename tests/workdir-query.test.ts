import test from 'node:test'
import assert from 'node:assert/strict'
import { ModelMatcher } from '../src/host/matcher.ts'
import { queryUsage } from '../src/host/query.ts'
import { parseUsageQueryParams } from '../src/host/index.ts'
import { buildUsageQueryParams, usageQueryKey, type UsageFilterInput } from '../src/client/usage-state.ts'
import { WORKDIR_FILTER_UNCATEGORIZED } from '../src/shared/workdir.ts'
import type { HourBucket, UsagePricingMeta } from '../src/shared/types.ts'

const UTC = (year: number, month: number, day: number, hour = 0): number =>
  Date.UTC(year, month - 1, day, hour)

const META: UsagePricingMeta = { fetchedAt: 1, modelCount: 0 }

function bucket(overrides: Partial<HourBucket> & Pick<HourBucket, 'hourEpochMs'>): HourBucket {
  return {
    provider: 'openai',
    model: 'gpt-4o',
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 0,
    updatedAt: 1,
    ...overrides,
  }
}

const HOUR = UTC(2025, 1, 1, 10)

function sampleBuckets(): HourBucket[] {
  return [
    bucket({
      hourEpochMs: HOUR,
      provider: 'openai',
      model: 'gpt-4o',
      workdir: '/a/repo',
      inputTokens: 100,
      requests: 1,
    }),
    bucket({
      hourEpochMs: HOUR,
      provider: 'openai',
      model: 'gpt-4o',
      workdir: '/a/repo/.agents/worktrees/feat',
      inputTokens: 40,
      requests: 1,
    }),
    bucket({
      hourEpochMs: HOUR,
      provider: 'anthropic',
      model: 'claude-sonnet',
      workdir: '/b/repo',
      inputTokens: 20,
      requests: 1,
    }),
    bucket({
      hourEpochMs: HOUR,
      provider: 'openai',
      model: 'gpt-4o',
      inputTokens: 10,
      requests: 1,
    }),
    // Zero-usage placeholder bucket: must not become a workdir filter option.
    bucket({
      hourEpochMs: HOUR,
      provider: 'unknown',
      model: 'unknown',
      workdir: '/empty/repo',
    }),
  ]
}

function query(params: Partial<Parameters<typeof queryUsage>[3]>) {
  return queryUsage(sampleBuckets(), new ModelMatcher([]), META, {
    startMs: HOUR,
    endMs: HOUR + 3_600_000 - 1,
    granularity: 'hour',
    tzOffsetMinutes: 0,
    ...params,
  })
}

test('usage.query without workdir aggregates every directory', () => {
  const result = query({})
  assert.equal(result.summary.inputTokens, 170)
  assert.equal(result.summary.requests, 4)
  assert.deepEqual(result.filters.workdirs, ['/a/repo', '/b/repo', ''])
})

test('usage.query filters by workdir and folds worktree paths into the main repo', () => {
  const result = query({ workdir: '/a/repo' })
  assert.equal(result.summary.inputTokens, 140, 'worktree bucket folds into its main repo')
  assert.equal(result.summary.requests, 2)
  assert.equal(result.breakdown.length, 1)
  assert.equal(result.series[0]!.sources?.length, 1)
  // Filter options stay range-wide, not narrowed by the active workdir.
  assert.deepEqual(result.filters.workdirs, ['/a/repo', '/b/repo', ''])

  const trailing = query({ workdir: '/a/repo/' })
  assert.equal(trailing.summary.inputTokens, 140)

  const worktreeParam = query({ workdir: '/a/repo/.agents/worktrees/feat' })
  assert.equal(worktreeParam.summary.inputTokens, 140)
})

test('usage.query selects uncategorized usage with an empty string or the UI sentinel', () => {
  const empty = query({ workdir: '' })
  assert.equal(empty.summary.inputTokens, 10)
  assert.equal(empty.summary.requests, 1)
  assert.equal(empty.breakdown.length, 1)
  assert.equal(empty.breakdown[0]!.provider, 'openai')

  const sentinel = query({ workdir: WORKDIR_FILTER_UNCATEGORIZED })
  assert.equal(sentinel.summary.inputTokens, 10)
  assert.equal(sentinel.summary.requests, 1)
})

test('usage.query combines workdir with provider and model filters', () => {
  const result = query({ workdir: '/a/repo', provider: 'openai', model: 'gpt-4o' })
  assert.equal(result.summary.inputTokens, 140)
  assert.equal(result.summary.requests, 2)

  const none = query({ workdir: '/b/repo', provider: 'openai' })
  assert.equal(none.summary.inputTokens, 0)
  assert.equal(none.summary.requests, 0)
  // Filter options still enumerate the queried range before narrowing.
  assert.deepEqual(none.filters.providers, ['anthropic', 'openai'])
})

test('usage.query restrict workdirs to the queried range and return uncategorized last', () => {
  const later = UTC(2025, 1, 1, 11)
  const buckets = [
    bucket({ hourEpochMs: HOUR, workdir: '/z', inputTokens: 1, requests: 1 }),
    bucket({ hourEpochMs: HOUR, workdir: '', inputTokens: 1, requests: 1 }),
    bucket({ hourEpochMs: later, workdir: '/outside', inputTokens: 1, requests: 1 }),
  ]
  const result = queryUsage(buckets, new ModelMatcher([]), META, {
    startMs: HOUR,
    endMs: HOUR + 3_600_000 - 1,
    granularity: 'hour',
    tzOffsetMinutes: 0,
  })
  assert.deepEqual(result.filters.workdirs, ['/z', ''])
})

test('parseUsageQueryParams accepts, normalizes, and validates workdir', () => {
  assert.deepEqual(
    parseUsageQueryParams({
      startMs: 1,
      endMs: 2,
      granularity: 'hour',
      tzOffsetMinutes: 0,
      workdir: '/repo/.agents/worktrees/feat/',
    }),
    {
      startMs: 1,
      endMs: 2,
      granularity: 'hour',
      tzOffsetMinutes: 0,
      workdir: '/repo',
    },
  )
  assert.deepEqual(
    parseUsageQueryParams({
      range: 'all',
      tzOffsetMinutes: 0,
      workdir: '',
    }),
    { range: 'all', tzOffsetMinutes: 0, workdir: '' },
  )
  assert.deepEqual(
    parseUsageQueryParams({
      range: 'all',
      tzOffsetMinutes: 0,
      workdir: WORKDIR_FILTER_UNCATEGORIZED,
    }),
    { range: 'all', tzOffsetMinutes: 0, workdir: '' },
  )
  assert.equal('workdir' in parseUsageQueryParams({ range: 'all', tzOffsetMinutes: 0 }), false)
  assert.throws(
    () => parseUsageQueryParams({ range: 'all', tzOffsetMinutes: 0, workdir: 1 }),
    /workdir must be a string/u,
  )
})

function filter(overrides: Partial<UsageFilterInput> = {}): UsageFilterInput {
  return {
    range: '24h',
    granularity: 'hour',
    startDate: '2025-01-01',
    endDate: '2025-01-07',
    provider: '',
    model: '',
    ...overrides,
  }
}

test('client query params omit all-workdirs, send uncategorized as empty, and keep the path', () => {
  const now = Date.UTC(2025, 1, 1, 12)
  assert.equal('workdir' in (buildUsageQueryParams(filter(), now, 0) ?? {}), false)
  assert.equal(buildUsageQueryParams(filter({ workdir: WORKDIR_FILTER_UNCATEGORIZED }), now, 0)?.workdir, '')
  assert.equal(buildUsageQueryParams(filter({ workdir: '/repo' }), now, 0)?.workdir, '/repo')
  assert.equal(
    buildUsageQueryParams(filter({ range: 'all', workdir: WORKDIR_FILTER_UNCATEGORIZED }), now, 0)?.workdir,
    '',
  )
  assert.notEqual(
    usageQueryKey(filter(), 0),
    usageQueryKey(filter({ workdir: WORKDIR_FILTER_UNCATEGORIZED }), 0),
  )
  assert.notEqual(
    usageQueryKey(filter({ workdir: '/a' }), 0),
    usageQueryKey(filter({ workdir: '/b' }), 0),
  )
})
