import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildChartLegendStats,
  legendBubbleSegments,
  withOtherLegendTotals,
} from '../src/client/chart-legend.ts'
import { sourceKey } from '../src/client/chart-sources.ts'
import type { UsageBreakdownRow } from '../src/shared/types.ts'

function row(overrides: Partial<UsageBreakdownRow>): UsageBreakdownRow {
  return {
    provider: 'openai',
    model: 'gpt-4o',
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 1,
    totalTokens: 0,
    costUsd: 0,
    matchType: 'exact',
    pricingStatus: 'matched',
    isReferencePrice: false,
    ...overrides,
  }
}

test('legend stats aggregate tokens, known cost, and cache-hit rate per chart group', () => {
  const rows = [
    row({
      provider: 'pa',
      model: 'model-a',
      inputTokens: 100,
      outputTokens: 10,
      cacheReadTokens: 900,
      totalTokens: 1_010,
      costUsd: 2,
    }),
    row({
      provider: 'pb',
      model: 'model-b',
      inputTokens: 80,
      cacheReadTokens: 20,
      totalTokens: 100,
      costUsd: 3,
    }),
    row({
      provider: 'pc',
      model: 'model-unknown',
      inputTokens: 50,
      totalTokens: 50,
      costUsd: 99,
      pricingStatus: 'no-price',
    }),
  ]
  const stats = buildChartLegendStats(rows, 'none')
  const a = stats.get(sourceKey('pa', 'model-a'))!
  assert.equal(a.totalTokens, 1_010)
  assert.equal(a.costKnown, true)
  assert.equal(a.costUsd, 2)
  assert.equal(a.cacheReadTokens, 900)
  assert.equal(a.inputTokens, 100)
  assert.equal(a.cacheWriteTokens, 0)

  const unknown = stats.get(sourceKey('pc', 'model-unknown'))!
  assert.equal(unknown.costKnown, false, 'unknown quotes contribute no known cost')
  assert.equal(unknown.costUsd, 0)
  assert.equal(unknown.totalTokens, 50)
})

test('legend stats follow the chart grouping mode and fold the rest into other', () => {
  const rows = [
    row({ provider: 'openai', model: 'vendor/a', inputTokens: 10, totalTokens: 10, costUsd: 1 }),
    row({ provider: 'azure', model: 'other/a', inputTokens: 20, totalTokens: 20, costUsd: 2 }),
    row({ provider: 'google', model: 'gemini', inputTokens: 30, totalTokens: 30, costUsd: 3 }),
  ]
  const providerStats = buildChartLegendStats(rows, 'provider')
  assert.equal(providerStats.size, 3)
  assert.equal(providerStats.get('provider\u0000openai')?.totalTokens, 10)

  const withOther = withOtherLegendTotals(providerStats, ['provider\u0000openai'])
  const other = withOther.get('other')!
  assert.equal(other.totalTokens, 50)
  assert.equal(other.costUsd, 5)
  assert.equal(other.itemCount, 2, 'two provider groups are folded')
  assert.equal(other.cacheReadTokens, 0)
})

test('legend bubble segments format tokens, known/unknown cost, cache rate, and other item count', () => {
  const totals = {
    totalTokens: 1_010,
    inputTokens: 100,
    cacheReadTokens: 900,
    cacheWriteTokens: 0,
    costUsd: 2,
    costKnown: true,
    itemCount: 1,
  }
  assert.deepEqual(
    legendBubbleSegments({ kind: 'source' }, totals, 'tokens', count => `${count} items`),
    [
      { key: 'tokens', text: '1,010 tok', primary: true },
      { key: 'cost', text: '$2.00', primary: false },
      { key: 'rate', text: '90.0%', primary: false },
    ],
  )
  assert.deepEqual(
    legendBubbleSegments({ kind: 'source' }, totals, 'cost', count => `${count} items`)
      .map(segment => [segment.key, segment.primary]),
    [['tokens', false], ['cost', true], ['rate', false]],
  )

  const unknownCost = { ...totals, costKnown: false, costUsd: 0 }
  assert.equal(
    legendBubbleSegments({ kind: 'source' }, unknownCost, 'cost', count => `${count} items`)[1]!.text,
    '—',
  )
  const noPromptTokens = { ...totals, inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, itemCount: 3 }
  assert.deepEqual(
    legendBubbleSegments({ kind: 'other' }, noPromptTokens, 'tokens', count => `${count} items`),
    [
      { key: 'tokens', text: '1,010 tok', primary: true },
      { key: 'cost', text: '$2.00', primary: false },
      { key: 'rate', text: '—', primary: false },
      { key: 'items', text: '3 items', primary: false },
    ],
  )
  assert.equal(
    legendBubbleSegments({ kind: 'source' }, undefined, 'tokens', count => `${count} items`)[1]!.text,
    '—',
  )
})
