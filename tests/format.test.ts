import test from 'node:test'
import assert from 'node:assert/strict'
import {
  formatCompactCount,
  formatDateTimeLocal,
  formatInteger,
  formatPercent,
  formatShortDateTimeLocal,
  formatTokens,
  formatUnitPrice,
  formatUnitPricing,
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

test('formatCompactCount keeps small counts integral and abbreviates 1000+ with K/M/B', () => {
  assert.equal(formatCompactCount(0), '0')
  assert.equal(formatCompactCount(999), '999')
  assert.equal(formatCompactCount(999.4), '999')
  assert.equal(formatCompactCount(1_000), '1K')
  assert.equal(formatCompactCount(1_660), '1.66K')
  assert.equal(formatCompactCount(28_884), '28.9K')
  assert.equal(formatCompactCount(538_490), '538.5K')
  assert.equal(formatCompactCount(23_127_796), '23.13M')
  assert.equal(formatCompactCount(2_500_000_000), '2.5B')
  assert.equal(formatCompactCount(999_999), '1M')
  assert.equal(formatCompactCount(-1_660), '-1.66K')
  assert.equal(formatCompactCount(Number.NaN), '0')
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

test('formatShortDateTimeLocal renders local MM-DD HH:mm for compact pricing hints', () => {
  const value = new Date(2025, 0, 2, 3, 4, 5).getTime()
  assert.equal(formatShortDateTimeLocal(value), '01-02 03:04')
  assert.equal(formatShortDateTimeLocal(Number.NaN), '—')
  assert.equal(formatShortDateTimeLocal(Number.POSITIVE_INFINITY), '—')
})

test('formatUnitPrice trims trailing zeros and formats zero/invalid safely', () => {
  assert.equal(formatUnitPrice(2.5), '$2.5')
  assert.equal(formatUnitPrice(10), '$10')
  assert.equal(formatUnitPrice(0.25), '$0.25')
  assert.equal(formatUnitPrice(0), '$0')
  assert.equal(formatUnitPrice(-1), '$0')
  assert.equal(formatUnitPrice(Number.NaN), '$0')
})

test('formatUnitPricing shows input / output / effective cache read and only an independent cache write price', () => {
  assert.equal(
    formatUnitPricing({ input: 2.5, output: 10, cacheRead: 0.25 }),
    '$2.5 / $10 / $0.25',
  )
  // Missing cacheRead falls back to the input price, matching billing.
  assert.equal(formatUnitPricing({ input: 2.5, output: 10 }), '$2.5 / $10 / $2.5')
  // A separate cacheWrite price is appended only when it differs from input.
  assert.equal(
    formatUnitPricing({ input: 2.5, output: 10, cacheRead: 0.25, cacheWrite: 3.75 }),
    '$2.5 / $10 / $0.25 / $3.75',
  )
  assert.equal(
    formatUnitPricing({ input: 2.5, output: 10, cacheRead: 0.25, cacheWrite: 2.5 }),
    '$2.5 / $10 / $0.25',
  )
  assert.equal(formatUnitPricing({ input: 0, output: 0 }), '$0 / $0 / $0')
})
