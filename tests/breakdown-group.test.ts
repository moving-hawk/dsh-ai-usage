import test from 'node:test'
import assert from 'node:assert/strict'
import type { UsageBreakdownRow } from '../src/shared/types.ts'
import {
  buildBreakdownRows,
  cacheHitRateOf,
  filterBreakdownRows,
  formatCacheHitRate,
} from '../src/client/breakdown-group.ts'

function row(overrides: Partial<UsageBreakdownRow>): UsageBreakdownRow {
  return {
    provider: 'openai',
    model: 'gpt-4o',
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 0,
    totalTokens: 0,
    costUsd: 0,
    matchType: 'exact',
    pricingStatus: 'matched',
    isReferencePrice: false,
    ...overrides,
  }
}

test('cache rate uses input + cache read + cache write as denominator and dashes non-positive totals', () => {
  assert.equal(cacheHitRateOf({ inputTokens: 100, cacheReadTokens: 200, cacheWriteTokens: 0 }), 2 / 3)
  assert.equal(
    formatCacheHitRate({ inputTokens: 100, cacheReadTokens: 200, cacheWriteTokens: 0 }),
    '66.7%',
  )
  assert.equal(
    formatCacheHitRate({ inputTokens: 100, cacheReadTokens: 100, cacheWriteTokens: 200 }),
    '25.0%',
    'cache-write tokens count toward the prompt denominator',
  )
  assert.equal(
    formatCacheHitRate({ inputTokens: 100, cacheReadTokens: 0, cacheWriteTokens: 0 }),
    '0.0%',
  )
  assert.equal(
    formatCacheHitRate({ inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }),
    '—',
  )
  assert.equal(
    formatCacheHitRate({ inputTokens: -1, cacheReadTokens: 0, cacheWriteTokens: 0 }),
    '—',
  )
  assert.equal(cacheHitRateOf({ inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }), null)
})

test('details grouping hides only the empty unknown placeholder and preserves leaf rows', () => {
  const placeholder = row({
    provider: 'unknown',
    model: 'unknown',
    pricingStatus: 'unmatched',
  })
  const realUnknown = row({
    provider: 'unknown',
    model: 'unknown',
    totalTokens: 120,
    requests: 1,
    pricingStatus: 'unmatched',
  })
  const priced = row({
    provider: 'openai',
    model: 'gpt-4o',
    costUsd: 5,
    totalTokens: 500,
    costParts: { input: 1, output: 2, cacheRead: 1.5, cacheWrite: 0.5 },
  })
  const result = buildBreakdownRows([placeholder, realUnknown, priced], 'none')
  assert.deepEqual(result.map(entry => `${entry.provider}/${entry.model}`), [
    'openai/gpt-4o',
    'unknown/unknown',
  ])
  assert.deepEqual(result[0]!.members, [priced])
  assert.deepEqual(result[0]!.providers, ['openai'])
  assert.deepEqual(result[0]!.models, ['gpt-4o'])
  assert.equal(result[0]!.costKnown, true)
  assert.deepEqual(result[0]!.costParts, { input: 1, output: 2, cacheRead: 1.5, cacheWrite: 0.5 })
  assert.equal(result[1]!.costKnown, false)
  assert.equal(result[1]!.pricingCounts.unmatched, 1)
})

test('model grouping sums tokens, requests, cost parts, and known cost, then recomputes the cache rate', () => {
  const rows = [
    row({
      provider: 'openai',
      model: 'gpt-4o',
      requests: 2,
      inputTokens: 100,
      outputTokens: 100,
      cacheReadTokens: 200,
      cacheWriteTokens: 50,
      reasoningTokens: 10,
      totalTokens: 450,
      costUsd: 5,
      costParts: { input: 1, output: 2, cacheRead: 1.5, cacheWrite: 0.5 },
      pricingStatus: 'matched',
    }),
    row({
      provider: 'anthropic',
      model: 'gpt-4o',
      requests: 3,
      inputTokens: 50,
      outputTokens: 50,
      cacheReadTokens: 150,
      cacheWriteTokens: 0,
      reasoningTokens: 5,
      totalTokens: 250,
      costUsd: 4,
      costParts: { input: 0.5, output: 1.5, cacheRead: 2, cacheWrite: 0 },
      pricingStatus: 'reference',
      isReferencePrice: true,
    }),
    row({
      provider: 'openai',
      model: 'claude-3',
      requests: 1,
      inputTokens: 10,
      totalTokens: 10,
      costUsd: 2,
      pricingStatus: 'unmatched',
    }),
    row({
      provider: 'anthropic',
      model: 'claude-3',
      requests: 1,
      inputTokens: 20,
      totalTokens: 20,
      costUsd: 3,
      pricingStatus: 'no-price',
    }),
  ]
  const result = buildBreakdownRows(rows, 'model')
  assert.deepEqual(result.map(entry => entry.model), ['gpt-4o', 'claude-3'])
  const gpt = result[0]!
  assert.equal(gpt.requests, 5)
  assert.equal(gpt.inputTokens, 150)
  assert.equal(gpt.outputTokens, 150)
  assert.equal(gpt.cacheReadTokens, 350)
  assert.equal(gpt.cacheWriteTokens, 50)
  assert.equal(gpt.reasoningTokens, 15)
  assert.equal(gpt.totalTokens, 700)
  assert.equal(gpt.costUsd, 9)
  assert.deepEqual(gpt.costParts, { input: 1.5, output: 3.5, cacheRead: 3.5, cacheWrite: 0.5 })
  assert.equal(gpt.pricingStatus, 'reference')
  assert.equal(gpt.isReferencePrice, true)
  assert.equal(gpt.costKnown, true)
  assert.deepEqual(gpt.providers, ['anthropic', 'openai'])
  assert.deepEqual(gpt.models, ['gpt-4o'])
  assert.deepEqual(gpt.pricingCounts, {
    matched: 1,
    reference: 1,
    free: 0,
    'no-price': 0,
    unmatched: 0,
  })
  assert.equal(gpt.unitPricing, undefined)
  assert.equal(formatCacheHitRate(gpt), '63.6%', 'cache rate is recomputed from merged tokens')

  const claude = result[1]!
  assert.equal(claude.costKnown, false, 'a group whose members are all unknown has no known cost')
  assert.equal(claude.costUsd, 0, 'unknown member costs are not added even if the Host row carried one')
  assert.equal(claude.costParts, undefined)
  assert.equal(claude.pricingStatus, 'unmatched', 'unmatched outranks no-price as the weakest status')
  assert.equal(formatCacheHitRate(claude), '0.0%')
})

test('provider grouping merges by provider, keeps known costs for mixed groups, and lists models', () => {
  const unitPricing = { input: 2, output: 8, cacheRead: 0.2 }
  const rows = [
    row({
      provider: 'openai',
      model: 'gpt-4o',
      requests: 2,
      inputTokens: 100,
      cacheReadTokens: 200,
      totalTokens: 300,
      costUsd: 5,
      costParts: { input: 1, output: 2, cacheRead: 2, cacheWrite: 0 },
      pricingStatus: 'matched',
      unitPricing,
    }),
    row({
      provider: 'openai',
      model: 'gpt-4o-mini',
      requests: 1,
      inputTokens: 50,
      cacheReadTokens: 50,
      totalTokens: 100,
      costUsd: 1,
      pricingStatus: 'unmatched',
    }),
    row({
      provider: 'anthropic',
      model: 'gpt-4o',
      requests: 3,
      inputTokens: 50,
      cacheReadTokens: 250,
      totalTokens: 300,
      costUsd: 4,
      costParts: { input: 0.5, output: 1.5, cacheRead: 2, cacheWrite: 0 },
      pricingStatus: 'reference',
    }),
  ]
  const result = buildBreakdownRows(rows, 'provider')
  assert.deepEqual(result.map(entry => entry.provider), ['openai', 'anthropic'])
  const openai = result[0]!
  assert.equal(openai.model, '')
  assert.equal(openai.requests, 3)
  assert.equal(openai.inputTokens, 150)
  assert.equal(openai.cacheReadTokens, 250)
  assert.equal(openai.totalTokens, 400)
  assert.equal(openai.costKnown, true, 'one known member makes the group cost partially known')
  assert.equal(openai.costUsd, 5, 'the unknown member is excluded from the known cost sum')
  assert.deepEqual(openai.costParts, { input: 1, output: 2, cacheRead: 2, cacheWrite: 0 })
  assert.equal(openai.pricingStatus, 'unmatched', 'any unknown member turns the status dot red')
  assert.deepEqual(openai.models, ['gpt-4o', 'gpt-4o-mini'])
  assert.deepEqual(openai.providers, ['openai'])
  assert.equal(formatCacheHitRate(openai), '62.5%')

  const anthropic = result[1]!
  assert.equal(anthropic.provider, 'anthropic')
  assert.equal(anthropic.costUsd, 4)
  assert.equal(anthropic.pricingStatus, 'reference')
  assert.equal(anthropic.costKnown, true)
  assert.deepEqual(anthropic.models, ['gpt-4o'])
  assert.deepEqual(anthropic.costParts, { input: 0.5, output: 1.5, cacheRead: 2, cacheWrite: 0 })
})

test('status priority uses the weakest member: unknown > reference > matched/free', () => {
  const freeAndMatched = buildBreakdownRows([
    row({ model: 'free-matched', costUsd: 1, pricingStatus: 'matched' }),
    row({ model: 'free-matched', costUsd: 0, pricingStatus: 'free' }),
  ], 'model')
  assert.equal(freeAndMatched[0]!.pricingStatus, 'matched')
  assert.equal(freeAndMatched[0]!.costKnown, true)
  assert.equal(freeAndMatched[0]!.costUsd, 1)

  const allFree = buildBreakdownRows([
    row({ provider: 'a', model: 'free-only', pricingStatus: 'free' }),
    row({ provider: 'b', model: 'free-only', pricingStatus: 'free' }),
  ], 'model')
  assert.equal(allFree[0]!.pricingStatus, 'free')
  assert.equal(allFree[0]!.costKnown, true)
  assert.equal(allFree[0]!.costUsd, 0)

  const knownAndNoPrice = buildBreakdownRows([
    row({ model: 'mixed', pricingStatus: 'matched', costUsd: 2 }),
    row({ provider: 'other', model: 'mixed', pricingStatus: 'no-price', costUsd: 9 }),
  ], 'model')
  assert.equal(knownAndNoPrice[0]!.pricingStatus, 'no-price')
  assert.equal(knownAndNoPrice[0]!.costUsd, 2)
})

test('search matches every model and provider inside a grouped row', () => {
  const rows = [
    row({ provider: 'openai', model: 'gpt-4o', costUsd: 5 }),
    row({ provider: 'openai', model: 'gpt-4o-mini', costUsd: 1 }),
    row({ provider: 'anthropic', model: 'claude-3', costUsd: 4 }),
  ]
  const byProvider = buildBreakdownRows(rows, 'provider')
  assert.deepEqual(filterBreakdownRows(byProvider, '').map(entry => entry.provider), ['openai', 'anthropic'])
  assert.deepEqual(
    filterBreakdownRows(byProvider, '  GPT-4O-MINI  ').map(entry => entry.provider),
    ['openai'],
    'a model search finds the provider group that contains it',
  )
  assert.deepEqual(
    filterBreakdownRows(byProvider, 'ANTHROPIC').map(entry => entry.provider),
    ['anthropic'],
  )
  assert.deepEqual(filterBreakdownRows(byProvider, 'missing'), [])
  assert.deepEqual(
    filterBreakdownRows(buildBreakdownRows(rows, 'model'), 'openai').map(entry => entry.model),
    ['gpt-4o', 'gpt-4o-mini'],
    'a provider search finds every model group that contains it',
  )
})

test('placeholder-only input renders no grouped rows', () => {
  const placeholder = row({
    provider: 'unknown',
    model: 'unknown',
    pricingStatus: 'unmatched',
  })
  assert.deepEqual(buildBreakdownRows([placeholder], 'none'), [])
  assert.deepEqual(buildBreakdownRows([placeholder], 'model'), [])
  assert.deepEqual(buildBreakdownRows([placeholder], 'provider'), [])
  assert.deepEqual(buildBreakdownRows([], 'provider'), [])
})
