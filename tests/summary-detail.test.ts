import test from 'node:test'
import assert from 'node:assert/strict'
import type { PricingStatus, UsageBreakdownRow } from '../src/shared/types.ts'
import { cacheSplit, modelCostLines, requestsByProvider } from '../src/client/summary-detail.ts'

function row(provider: string, model: string, requests: number, costUsd: number, pricingStatus: PricingStatus): UsageBreakdownRow {
  return {
    provider,
    model,
    inputTokens: requests * 10,
    outputTokens: requests * 5,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests,
    totalTokens: requests * 15,
    costUsd,
    matchType: 'exact',
    pricingStatus,
    isReferencePrice: false,
  }
}

test('requestsByProvider sums requests per provider, highest first then name', () => {
  assert.deepEqual(
    requestsByProvider([
      row('openai', 'gpt-4o', 7, 1, 'matched'),
      row('anthropic', 'claude', 3, 1, 'matched'),
      row('openai', 'gpt-4o-mini', 2, 0, 'free'),
      row('empty', 'none', 0, 0, 'matched'),
    ]),
    [
      { provider: 'openai', requests: 9 },
      { provider: 'anthropic', requests: 3 },
    ],
  )
})

test('cacheSplit reports hit, miss (input + cacheWrite), and total prompt tokens', () => {
  assert.deepEqual(
    cacheSplit({ inputTokens: 1000, cacheReadTokens: 2000, cacheWriteTokens: 250 }),
    { hit: 2000, miss: 1250, total: 3250 },
  )
  assert.deepEqual(
    cacheSplit({ inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }),
    { hit: 0, miss: 0, total: 0 },
  )
})

test('modelCostLines falls back to actual breakdown amounts without synthesizing parts', () => {
  const lines = modelCostLines([
    row('local', 'unknown', 1, 0, 'unmatched'),
    row('openai', 'gpt-4o', 1, 0.8, 'matched'),
    row('anthropic', 'claude', 1, 0.45, 'reference'),
    row('empty', 'zero', 0, 0, 'matched'),
  ])
  assert.deepEqual(
    lines.map(line => [line.provider, line.model, line.costUsd, line.pricingStatus]),
    [
      ['openai', 'gpt-4o', 0.8, 'matched'],
      ['anthropic', 'claude', 0.45, 'reference'],
      ['local', 'unknown', 0, 'unmatched'],
    ],
  )
})
