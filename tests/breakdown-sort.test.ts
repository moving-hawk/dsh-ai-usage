import test from 'node:test'
import assert from 'node:assert/strict'
import type { UsageBreakdownRow } from '../src/shared/types.ts'
import {
  buildBreakdownRows,
  displayModelName,
  filterBreakdownRows,
  modelMergeKey,
} from '../src/client/breakdown-group.ts'
import {
  nextBreakdownSort,
  sortBreakdownRows,
  type BreakdownSortState,
} from '../src/client/table-order.ts'

function row(overrides: Partial<UsageBreakdownRow> = {}): UsageBreakdownRow {
  return {
    provider: 'openai',
    model: 'gpt-4o',
    inputTokens: 100,
    outputTokens: 50,
    cacheReadTokens: 100,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 1,
    totalTokens: 250,
    costUsd: 5,
    costParts: { input: 1, output: 2, cacheRead: 2, cacheWrite: 0 },
    matchType: 'exact',
    pricingStatus: 'matched',
    isReferencePrice: false,
    ...overrides,
  }
}

function names(rows: readonly UsageBreakdownRow[]): string[] {
  return rows.map(entry => `${entry.provider}/${entry.model}`)
}

test('header sort cycles default -> descending -> ascending -> default and switches start descending', () => {
  let state: BreakdownSortState | null = null
  state = nextBreakdownSort(state, 'total')
  assert.deepEqual(state, { column: 'total', direction: 'desc' })
  state = nextBreakdownSort(state, 'total')
  assert.deepEqual(state, { column: 'total', direction: 'asc' })
  state = nextBreakdownSort(state, 'total')
  assert.equal(state, null)
  state = nextBreakdownSort(null, 'input')
  assert.deepEqual(state, { column: 'input', direction: 'desc' })
  state = nextBreakdownSort(state, 'output')
  assert.deepEqual(state, { column: 'output', direction: 'desc' })
})

test('default order uses lastUsedAt descending and falls back to cost/tokens/names', () => {
  const recent = sortBreakdownRows([
    row({ provider: 'a', model: 'old', costUsd: 10, lastUsedAt: 100 }),
    row({ provider: 'b', model: 'new', costUsd: 1, lastUsedAt: 300 }),
    row({ provider: 'c', model: 'middle', costUsd: 5, lastUsedAt: 200 }),
  ])
  assert.deepEqual(names(recent), ['b/new', 'c/middle', 'a/old'])

  const tied = sortBreakdownRows([
    row({ provider: 'b', model: 'cheap', costUsd: 1, totalTokens: 900, lastUsedAt: 500 }),
    row({ provider: 'a', model: 'rich', costUsd: 8, totalTokens: 100, lastUsedAt: 500 }),
    row({ provider: 'a', model: 'tie', costUsd: 8, totalTokens: 200, lastUsedAt: 500 }),
  ])
  assert.deepEqual(names(tied), ['a/tie', 'a/rich', 'b/cheap'])

  const missing = sortBreakdownRows([
    row({ provider: 'a', model: 'low', costUsd: 1 }),
    row({ provider: 'b', model: 'high', costUsd: 9 }),
    row({ provider: 'c', model: 'mid', costUsd: 4 }),
  ])
  assert.deepEqual(names(missing), ['b/high', 'c/mid', 'a/low'], 'legacy rows without lastUsedAt keep the old order')
})

test('default order is transitive when dated and undated rows are mixed', () => {
  // A low-cost new row, an undated mid-cost row, and an old high-cost row.
  // Dated rows always precede undated ones, so the cycle the old pairwise
  // fallback could create (A < B < C < A) is impossible.
  const fresh = row({ provider: 'a', model: 'fresh', costUsd: 1, lastUsedAt: 300 })
  const undated = row({ provider: 'b', model: 'undated', costUsd: 5 })
  const old = row({ provider: 'c', model: 'old', costUsd: 10, lastUsedAt: 100 })

  assert.deepEqual(
    names(sortBreakdownRows([fresh, undated, old])),
    ['a/fresh', 'c/old', 'b/undated'],
  )
  assert.deepEqual(names(sortBreakdownRows([undated, old, fresh])), ['a/fresh', 'c/old', 'b/undated'])
  assert.deepEqual(names(sortBreakdownRows([old, fresh, undated])), ['a/fresh', 'c/old', 'b/undated'])
  assert.deepEqual(names(sortBreakdownRows([fresh, old])), ['a/fresh', 'c/old'])
  assert.deepEqual(names(sortBreakdownRows([undated, fresh])), ['a/fresh', 'b/undated'],
    'a dated row always precedes an undated row regardless of cost')
  assert.deepEqual(names(sortBreakdownRows([old, undated])), ['c/old', 'b/undated'])
})

test('token-metric header sorts follow requests, input, output, cache read, cache rate, and total', () => {
  const rows = [
    row({
      provider: 'a',
      model: 'a',
      requests: 5,
      inputTokens: 100,
      outputTokens: 10,
      cacheReadTokens: 5,
      cacheWriteTokens: 5,
      totalTokens: 120,
      costUsd: 5,
      costParts: { input: 1, output: 1, cacheRead: 0.5, cacheWrite: 0.5 },
      lastUsedAt: 1,
    }),
    row({
      provider: 'b',
      model: 'b',
      requests: 1,
      inputTokens: 500,
      outputTokens: 50,
      cacheReadTokens: 50,
      cacheWriteTokens: 0,
      totalTokens: 600,
      costUsd: 1,
      costParts: { input: 2, output: 0.1, cacheRead: 0.1, cacheWrite: 0 },
      lastUsedAt: 1,
    }),
    row({
      provider: 'c',
      model: 'c',
      requests: 3,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      totalTokens: 10,
      costUsd: 0,
      costParts: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      lastUsedAt: 1,
    }),
    row({
      provider: 'd',
      model: 'd',
      requests: 2,
      inputTokens: 999,
      outputTokens: 200,
      cacheReadTokens: 100,
      cacheWriteTokens: 0,
      totalTokens: 999,
      costUsd: 0,
      pricingStatus: 'unmatched',
      lastUsedAt: 1,
    }),
  ]

  const byInputDesc = sortBreakdownRows(rows, { column: 'input', direction: 'desc' }, 'tokens')
  assert.deepEqual(byInputDesc.map(entry => entry.model), ['d', 'b', 'a', 'c'])
  const byInputAsc = sortBreakdownRows(rows, { column: 'input', direction: 'asc' }, 'tokens')
  assert.deepEqual(byInputAsc.map(entry => entry.model), ['c', 'a', 'b', 'd'])

  const byRequests = sortBreakdownRows(rows, { column: 'requests', direction: 'desc' }, 'tokens')
  assert.deepEqual(byRequests.map(entry => entry.requests), [5, 3, 2, 1])

  const byOutput = sortBreakdownRows(rows, { column: 'output', direction: 'desc' }, 'tokens')
  assert.deepEqual(byOutput.map(entry => entry.model), ['d', 'b', 'a', 'c'])

  const byCacheRead = sortBreakdownRows(rows, { column: 'cacheRead', direction: 'desc' }, 'tokens')
  assert.deepEqual(byCacheRead.map(entry => entry.model), ['d', 'b', 'a', 'c'])

  const byTotalAsc = sortBreakdownRows(rows, { column: 'total', direction: 'asc' }, 'tokens')
  assert.deepEqual(byTotalAsc.map(entry => entry.totalTokens), [10, 120, 600, 999])
})

test('cost-metric sorts follow the active metric and always sink unknown costs and zero-denominator rates', () => {
  const rows = [
    row({
      provider: 'a',
      model: 'a',
      inputTokens: 100,
      outputTokens: 10,
      cacheReadTokens: 5,
      cacheWriteTokens: 5,
      totalTokens: 120,
      costUsd: 5,
      costParts: { input: 1, output: 1, cacheRead: 0.5, cacheWrite: 0.5 },
      lastUsedAt: 1,
    }),
    row({
      provider: 'b',
      model: 'b',
      inputTokens: 500,
      outputTokens: 50,
      cacheReadTokens: 50,
      cacheWriteTokens: 0,
      totalTokens: 600,
      costUsd: 1,
      costParts: { input: 2, output: 0.1, cacheRead: 0.1, cacheWrite: 0 },
      lastUsedAt: 1,
    }),
    row({
      provider: 'c',
      model: 'c',
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      totalTokens: 10,
      costUsd: 0,
      costParts: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      lastUsedAt: 1,
    }),
    row({
      provider: 'd',
      model: 'd',
      inputTokens: 999,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      totalTokens: 999,
      costUsd: 0,
      pricingStatus: 'unmatched',
      lastUsedAt: 1,
    }),
    row({
      provider: 'e',
      model: 'e',
      inputTokens: 10,
      outputTokens: 0,
      cacheReadTokens: 10,
      cacheWriteTokens: 0,
      totalTokens: 20,
      costUsd: 0,
      pricingStatus: 'no-price',
      lastUsedAt: 1,
    }),
  ]

  const inputCostDesc = sortBreakdownRows(rows, { column: 'input', direction: 'desc' }, 'cost')
  assert.deepEqual(inputCostDesc.map(entry => entry.model), ['b', 'a', 'c', 'd', 'e'])
  const inputCostAsc = sortBreakdownRows(rows, { column: 'input', direction: 'asc' }, 'cost')
  assert.deepEqual(inputCostAsc.map(entry => entry.model), ['c', 'a', 'b', 'd', 'e'],
    'unknown quotes sink in both directions')

  const totalCostDesc = sortBreakdownRows(rows, { column: 'total', direction: 'desc' }, 'cost')
  assert.deepEqual(totalCostDesc.map(entry => entry.model), ['a', 'b', 'c', 'd', 'e'])
  const totalCostAsc = sortBreakdownRows(rows, { column: 'total', direction: 'asc' }, 'cost')
  assert.deepEqual(totalCostAsc.map(entry => entry.model), ['c', 'b', 'a', 'd', 'e'])

  const cacheCostDesc = sortBreakdownRows(rows, { column: 'cacheRead', direction: 'desc' }, 'cost')
  assert.deepEqual(cacheCostDesc.map(entry => entry.model), ['a', 'b', 'c', 'd', 'e'],
    'cache cost includes cache-write as displayed')

  const rateDesc = sortBreakdownRows(rows, { column: 'cacheHitRate', direction: 'desc' }, 'tokens')
  assert.deepEqual(rateDesc.map(entry => entry.model), ['e', 'b', 'a', 'd', 'c'],
    'cache rate uses read / (input + read + write); zero-denominator rows sink')

  const rateAsc = sortBreakdownRows(rows, { column: 'cacheHitRate', direction: 'asc' }, 'tokens')
  assert.deepEqual(rateAsc.map(entry => entry.model), ['d', 'a', 'b', 'e', 'c'],
    'zero-denominator cache rates sink in ascending order too')

  // Requests are not a double-value column: the metric never changes their sort.
  assert.deepEqual(
    sortBreakdownRows(rows, { column: 'requests', direction: 'desc' }, 'cost').map(entry => entry.model),
    sortBreakdownRows(rows, { column: 'requests', direction: 'desc' }, 'tokens').map(entry => entry.model),
  )
})

test('model grouping aligns canonical names, falls back to path/channel normalization, and keeps raw members', () => {
  const rows = [
    row({
      provider: 'openai',
      model: 'DeepSeek-V4.1-Flash',
      canonicalModel: 'deepseek-v4.1-flash',
      totalTokens: 100,
      costUsd: 1,
      costParts: { input: 0.2, output: 0.3, cacheRead: 0.5, cacheWrite: 0 },
      lastUsedAt: 100,
    }),
    row({
      provider: 'fireworks',
      model: 'accounts/fireworks/models/deepseek-v4.1-flash',
      canonicalModel: 'deepseek-v4.1-flash',
      totalTokens: 200,
      costUsd: 2,
      costParts: { input: 0.4, output: 0.6, cacheRead: 1, cacheWrite: 0 },
      lastUsedAt: 400,
    }),
    row({
      provider: 'deepseek-ai',
      model: 'deepseek-ai/DeepSeek-V4.1-Flash:free',
      totalTokens: 300,
      costUsd: 0,
      pricingStatus: 'free',
      lastUsedAt: 200,
    }),
    row({
      provider: 'meta',
      model: 'Llama-3',
      totalTokens: 50,
      costUsd: 0.5,
      lastUsedAt: 50,
    }),
  ]
  assert.equal(displayModelName(rows[2]!), 'DeepSeek-V4.1-Flash')
  assert.equal(modelMergeKey(rows[2]!), 'deepseek-v4.1-flash')
  assert.equal(displayModelName(rows[1]!), 'deepseek-v4.1-flash')

  const grouped = buildBreakdownRows(rows, 'model')
  const merged = grouped.find(entry => entry.model.toLowerCase() === 'deepseek-v4.1-flash')
  assert.ok(merged !== undefined)
  assert.equal(grouped.length, 2, 'all three DeepSeek spellings merge into one public-model group')
  assert.equal(merged.model, 'deepseek-v4.1-flash', 'the canonical model name is the display name')
  assert.equal(merged.requests, 3)
  assert.equal(merged.totalTokens, 600)
  assert.equal(merged.costUsd, 3)
  assert.equal(merged.costKnown, true)
  assert.equal(merged.lastUsedAt, 400, 'merged lastUsedAt is the maximum member timestamp')
  assert.deepEqual(merged.providers, ['deepseek-ai', 'fireworks', 'openai'])
  assert.deepEqual(merged.models, [
    'DeepSeek-V4.1-Flash',
    'accounts/fireworks/models/deepseek-v4.1-flash',
    'deepseek-ai/DeepSeek-V4.1-Flash:free',
  ])

  assert.deepEqual(
    filterBreakdownRows(grouped, 'fireworks').map(entry => entry.model),
    ['deepseek-v4.1-flash'],
    'search still matches raw provider/model members',
  )
  assert.deepEqual(
    filterBreakdownRows(grouped, 'deepseek-ai/deepseek-v4.1-flash:free').map(entry => entry.model),
    ['deepseek-v4.1-flash'],
  )
  assert.deepEqual(
    filterBreakdownRows(grouped, 'DEEPSEEK-V4.1-FLASH').map(entry => entry.model),
    ['deepseek-v4.1-flash'],
    'search matches the canonical display name case-insensitively',
  )

  const fallback = buildBreakdownRows([
    row({ provider: 'a', model: 'deepseek-ai/DeepSeek-V4.1-Flash', totalTokens: 10 }),
    row({ provider: 'b', model: 'accounts/fireworks/models/deepseek-v4.1-flash:free', totalTokens: 20 }),
  ], 'model')
  assert.equal(fallback.length, 1, 'rows without canonicalModel still align by normalized model name')
  assert.equal(fallback[0]!.model, 'DeepSeek-V4.1-Flash')
  assert.equal(fallback[0]!.totalTokens, 30)
})
