import test from 'node:test'
import assert from 'node:assert/strict'
import { buildChartTicks, chartHasData, formatChartAxisValue } from '../src/client/chart-scale.ts'

test('cost axis adapts decimals so small values never repeat labels', () => {
  for (const max of [0.00001, 0.00025, 0.0042, 0.05, 0.5, 1, 12.345]) {
    const { step, ticks } = buildChartTicks(max, 'cost')
    const labels = ticks.map(value => formatChartAxisValue(value, 'cost', step))
    assert.equal(new Set(labels).size, labels.length, `duplicate cost labels for ${max}: ${labels.join(', ')}`)
  }
  const small = buildChartTicks(0.0042, 'cost')
  assert.deepEqual(
    small.ticks.map(value => formatChartAxisValue(value, 'cost', small.step)),
    ['$0', '$0.002', '$0.004', '$0.006'],
  )
})

test('token axis stays on whole-number ticks with distinct labels', () => {
  for (const max of [1, 3, 12, 1234, 9999, 1_000_000]) {
    const { step, ticks } = buildChartTicks(max, 'tokens')
    assert.ok(Number.isInteger(step))
    for (const tick of ticks) assert.ok(Number.isInteger(tick))
    const labels = ticks.map(value => formatChartAxisValue(value, 'tokens', step))
    assert.equal(new Set(labels).size, labels.length, `duplicate token labels for ${max}: ${labels.join(', ')}`)
  }
  assert.deepEqual(buildChartTicks(1, 'tokens').ticks, [0, 1])
})

test('chart data availability keeps free zero lines, unknown no-pricing, and empty states distinct', () => {
  assert.equal(chartHasData('cost', 24, 'full'), true)
  assert.equal(chartHasData('cost', 24, 'partial'), true)
  assert.equal(chartHasData('cost', 24, 'none'), false)
  assert.equal(chartHasData('cost', 24, 'empty'), false)
  assert.equal(chartHasData('tokens', 24, 'none'), true)
  assert.equal(chartHasData('tokens', 24, 'empty'), false)
  assert.equal(chartHasData('cost', 0, 'full'), false)
  assert.deepEqual(buildChartTicks(0, 'cost').ticks, [0, 0.5, 1])
})
