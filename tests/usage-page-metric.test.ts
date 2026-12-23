import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  createHooks,
  createJsxRuntime,
  createLoader,
  findAllElements,
  findElement,
} from './support/tsx-harness.ts'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))

interface DeferredCall {
  method: string
  resolve: (value: unknown) => void
  reject: (reason?: unknown) => void
}

function queryResult(provider: string) {
  return {
    summary: {
      inputTokens: 100,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
      requests: 1,
      totalTokens: 100,
      costUsd: 1,
      cacheHitRate: 0,
    },
    series: [{
      bucketMs: 0,
      inputTokens: 100,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
      requests: 1,
      totalTokens: 100,
      costUsd: 1,
    }],
    breakdown: [{
      provider,
      model: 'model',
      inputTokens: 100,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
      requests: 1,
      totalTokens: 100,
      costUsd: 1,
      matchType: 'exact',
      pricingStatus: 'matched',
      isReferencePrice: false,
    }],
    filters: { providers: [provider], models: ['model'], modelsByProvider: { [provider]: ['model'] } },
    pricingMeta: { fetchedAt: 100, modelCount: 1 },
  }
}

test('UsagePage owns the bar chart metric and keeps the last layout dimmed during a filter change', async () => {
  const calls: DeferredCall[] = []
  const connection = {
    rpc: {
      call: (_channel: string, method: string) => new Promise<unknown>((resolve, reject) => {
        calls.push({ method, resolve, reject })
      }),
    },
  }
  const hooks = createHooks()
  const load = createLoader(hooks.react, createJsxRuntime())
  const { UsagePage } = load(path.join(projectRoot, 'src/client/components/UsagePage.tsx')).exports as {
    UsagePage: (props: unknown) => unknown
  }
  const t = (key: string): string => key
  const props = { t, connection }

  let tree = hooks.render(UsagePage, props)
  assert.equal(findElement(tree, 'UsageBarChart'), undefined)
  assert.equal(calls.length, 1)

  calls[0]!.resolve({ ok: true, value: queryResult('provider-a') })
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()

  tree = hooks.render(UsagePage, props)
  let chart = findElement(tree, 'UsageBarChart')
  assert.ok(chart, 'chart renders after the first query succeeds')
  assert.ok(findElement(tree, 'SummaryPills'), 'summary pills render with the visible snapshot')
  assert.equal(chart.props.metric, 'tokens')
  assert.equal(chart.props.onMetricChange, undefined, 'the chart no longer owns the metric switch')
  assert.equal(chart.props.costCoverage, 'full')

  let filterBar = findElement(tree, 'FilterBar')
  assert.ok(filterBar, 'the filter bar hosts the metric switch')
  assert.equal(filterBar.props.metric, 'tokens')
  filterBar.props.onMetricChange('cost')
  tree = hooks.render(UsagePage, props)
  chart = findElement(tree, 'UsageBarChart')
  assert.equal(chart?.props.metric, 'cost')
  assert.equal(findElement(tree, 'BreakdownTable')?.props.metric, 'cost')
  filterBar = findElement(tree, 'FilterBar')
  assert.equal(filterBar?.props.metric, 'cost')

  filterBar!.props.onChange({ ...filterBar!.props.value, range: '7d', granularity: 'day' })
  tree = hooks.render(UsagePage, props)
  // The last good snapshot stays on screen (dimmed) while the new key loads,
  // so the chart never unmounts and the metric selection survives.
  const retainedChart = findElement(tree, 'UsageBarChart')
  assert.ok(retainedChart, 'the old chart remains rendered while the new query loads')
  assert.equal(retainedChart?.props.metric, 'cost')
  assert.equal(retainedChart?.props.granularity, 'hour')
  assert.equal(findElement(tree, 'FilterBar')?.props.metric, 'cost')
  assert.ok(findElement(tree, 'SummaryPills'), 'the old summary pills stay visible while loading')
  const layout = findAllElements(tree, (element) => {
    const value = element.props.className
    return typeof value === 'string' && value.split(/\s+/).includes('dsh-ai-usage-layout')
  })[0]
  assert.ok(layout)
  assert.match(String(layout?.props.className), /dsh-ai-usage-refreshing/)
  assert.deepEqual(findElement(tree, 'FilterBar')?.props.filters.providers, ['provider-a'])
  assert.equal(calls.length, 2)

  calls[1]!.resolve({ ok: true, value: queryResult('provider-b') })
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()

  tree = hooks.render(UsagePage, props)
  const remounted = findElement(tree, 'UsageBarChart')
  assert.ok(remounted, 'chart shows the refreshed data after the second query succeeds')
  assert.equal(remounted.props.metric, 'cost')
  assert.equal(remounted.props.granularity, 'day')
  const settledLayout = findAllElements(tree, (element) => {
    const value = element.props.className
    return typeof value === 'string' && value.split(/\s+/).includes('dsh-ai-usage-layout')
  })[0]
  assert.ok(settledLayout)
  assert.doesNotMatch(String(settledLayout?.props.className), /dsh-ai-usage-refreshing/)
  hooks.dispose()
})
