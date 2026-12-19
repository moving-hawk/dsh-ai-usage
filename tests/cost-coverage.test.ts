import test from 'node:test'
import assert from 'node:assert/strict'
import type { PricingStatus, UsageBreakdownRow } from '../src/shared/types.ts'
import {
  computeCostCoverage,
  formatBreakdownCost,
  formatCoverageCost,
  isUnknownPricingStatus,
} from '../src/client/cost-coverage.ts'

function row(status: PricingStatus, requests = 1, costUsd = 0): UsageBreakdownRow {
  return {
    provider: 'provider',
    model: 'model',
    inputTokens: requests === 0 ? 0 : 100,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests,
    totalTokens: requests === 0 ? 0 : 100,
    costUsd,
    matchType: 'exact',
    pricingStatus: status,
    isReferencePrice: false,
  }
}

test('cost coverage classifies empty, none, partial, and full', () => {
  assert.equal(computeCostCoverage([]), 'empty')
  assert.equal(computeCostCoverage([row('matched', 0, 0), row('unmatched', 0, 0)]), 'empty')

  assert.equal(computeCostCoverage([row('unmatched')]), 'none')
  assert.equal(computeCostCoverage([row('no-price')]), 'none')
  assert.equal(computeCostCoverage([row('unmatched'), row('no-price')]), 'none')

  assert.equal(computeCostCoverage([row('matched', 1, 0.5), row('unmatched')]), 'partial')
  assert.equal(computeCostCoverage([row('free', 1, 0), row('no-price')]), 'partial')

  assert.equal(computeCostCoverage([row('matched', 1, 0.5)]), 'full')
  assert.equal(computeCostCoverage([row('reference', 1, 0.25)]), 'full')
  assert.equal(computeCostCoverage([row('free', 1, 0)]), 'full')
})

test('unknown pricing statuses are only unmatched and no-price', () => {
  assert.equal(isUnknownPricingStatus('unmatched'), true)
  assert.equal(isUnknownPricingStatus('no-price'), true)
  assert.equal(isUnknownPricingStatus('matched'), false)
  assert.equal(isUnknownPricingStatus('reference'), false)
  assert.equal(isUnknownPricingStatus('free'), false)
})

test('cost display never prints $0.00 for unknown pricing, but does for explicit free', () => {
  assert.equal(formatCoverageCost(0, 'none'), '—')
  assert.equal(formatCoverageCost(0, 'partial'), '$0.00')
  assert.equal(formatCoverageCost(0, 'full'), '$0.00')
  assert.equal(formatCoverageCost(1.25, 'full'), '$1.25')

  assert.equal(formatBreakdownCost(row('unmatched', 1, 0)), '—')
  assert.equal(formatBreakdownCost(row('no-price', 1, 0)), '—')
  assert.equal(formatBreakdownCost(row('free', 1, 0)), '$0.00')
  assert.equal(formatBreakdownCost(row('matched', 1, 1.25)), '$1.25')
})
