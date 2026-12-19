import test from 'node:test'
import assert from 'node:assert/strict'
import type { UsageBreakdownRow } from '../src/shared/types.ts'
import { sortBreakdownRows } from '../src/client/table-order.ts'

function row(provider: string, model: string, costUsd: number, totalTokens = 0): UsageBreakdownRow {
  return {
    provider,
    model,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 0,
    totalTokens,
    costUsd,
    matchType: 'exact',
    pricingStatus: 'matched',
    isReferencePrice: false,
  }
}

test('breakdown rows sort by cost descending (then tokens, provider, model) without mutating Host order', () => {
  const hostOrder = [
    row('openai', 'gpt-4o', 10),
    row('anthropic', 'claude-3-haiku', 5),
    row('openai', 'gpt-4o-mini', 3),
    row('anthropic', 'claude-3', 8),
    row('zeta', 'tie-b', 3, 50),
    row('alpha', 'tie-a', 3, 50),
  ]
  const original = hostOrder.map(entry => `${entry.provider}/${entry.model}`)
  const sorted = sortBreakdownRows(hostOrder)
  assert.deepEqual(
    sorted.map(entry => `${entry.provider}/${entry.model}`),
    [
      'openai/gpt-4o',
      'anthropic/claude-3',
      'anthropic/claude-3-haiku',
      'alpha/tie-a',
      'zeta/tie-b',
      'openai/gpt-4o-mini',
    ],
  )
  assert.deepEqual(
    hostOrder.map(entry => `${entry.provider}/${entry.model}`),
    original,
  )
  assert.notEqual(sorted, hostOrder)
})
