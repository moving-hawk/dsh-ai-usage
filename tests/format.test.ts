import test from 'node:test'
import assert from 'node:assert/strict'
import {
  formatDateTimeLocal,
  formatInteger,
  formatPercent,
  formatTokens,
  formatUsd,
} from '../src/client/format.ts'

test('formatTokens groups small counts and abbreviates large ones', () => {
  assert.equal(formatTokens(0), '0')
  assert.equal(formatTokens(999), '999')
  assert.equal(formatTokens(1_234), '1,234')
  assert.equal(formatTokens(9_999), '9,999')
  assert.equal(formatTokens(10_000), '10K')
  assert.equal(formatTokens(12_500), '12.5K')
  assert.equal(formatTokens(150_000), '150K')
  assert.equal(formatTokens(999_999), '1M')
  assert.equal(formatTokens(1_234_000), '1.23M')
  assert.equal(formatTokens(2_500_000_000), '2.5B')
  assert.equal(formatTokens(-1_234), '-1,234')
})

test('formatInteger keeps exact counts with grouping', () => {
  assert.equal(formatInteger(0), '0')
  assert.equal(formatInteger(12_345), '12,345')
  assert.equal(formatInteger(12_345.6), '12,346')
})

test('formatUsd keeps precision for sub-cent estimates', () => {
  assert.equal(formatUsd(0), '$0.00')
  assert.equal(formatUsd(0.0042), '$0.0042')
  assert.equal(formatUsd(0.01), '$0.01')
  assert.equal(formatUsd(1.25), '$1.25')
  assert.equal(formatUsd(12.3456), '$12.35')
  assert.equal(formatUsd(0.00001), '<$0.0001')
  assert.equal(formatUsd(-1.25), '-$1.25')
})

test('formatPercent renders one decimal', () => {
  assert.equal(formatPercent(0), '0.0%')
  assert.equal(formatPercent(0.642), '64.2%')
  assert.equal(formatPercent(1), '100.0%')
})

test('formatDateTimeLocal renders local YYYY-MM-DD HH:mm', () => {
  const value = new Date(2025, 0, 2, 3, 4, 5).getTime()
  assert.equal(formatDateTimeLocal(value), '2025-01-02 03:04')
  assert.equal(formatDateTimeLocal(Number.NaN), '—')
})
