import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  createHooks,
  createJsxRuntime,
  createLoader,
  findElement,
} from './support/tsx-harness.ts'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))

interface DeferredCall {
  method: string
  payload: unknown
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

test('double-clicking a day bar switches to that local day with hourly granularity and re-queries', async () => {
  const calls: DeferredCall[] = []
  const connection = {
    rpc: {
      call: (_channel: string, method: string, payload: unknown) => new Promise<unknown>((resolve, reject) => {
        calls.push({ method, payload, resolve, reject })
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
  const flush = async (): Promise<void> => {
    for (let index = 0; index < 5; index += 1) await Promise.resolve()
  }

  let tree = hooks.render(UsagePage, props)
  assert.equal(calls.length, 1)
  calls[0]!.resolve({ ok: true, value: queryResult('provider-a') })
  await flush()

  // View a daily range first so the drill-down switches granularity from day to hour.
  tree = hooks.render(UsagePage, props)
  const filterBar = findElement(tree, 'FilterBar')
  assert.ok(filterBar)
  filterBar.props.onChange({ ...filterBar.props.value, range: '7d', granularity: 'day' })
  tree = hooks.render(UsagePage, props)
  assert.equal(calls.length, 2)
  calls[1]!.resolve({ ok: true, value: queryResult('provider-a') })
  await flush()
  tree = hooks.render(UsagePage, props)
  let chart = findElement(tree, 'UsageBarChart')
  assert.ok(chart)
  assert.equal(chart.props.granularity, 'day')
  assert.equal(typeof chart.props.onDayDoubleClick, 'function')

  const dayStartMs = new Date(2025, 0, 15, 0, 0, 0, 0).getTime()
  chart.props.onDayDoubleClick(dayStartMs)
  tree = hooks.render(UsagePage, props)

  const nextFilter = findElement(tree, 'FilterBar')
  assert.ok(nextFilter)
  assert.equal(nextFilter.props.value.range, 'custom')
  assert.equal(nextFilter.props.value.startDate, '2025-01-15')
  assert.equal(nextFilter.props.value.endDate, '2025-01-15')
  assert.equal(nextFilter.props.value.granularity, 'hour')
  assert.equal(calls.length, 3)

  const payload = calls[2]!.payload as {
    startMs?: number
    endMs?: number
    granularity?: string
  }
  assert.equal(payload.granularity, 'hour')
  assert.equal(payload.startMs, dayStartMs)
  assert.equal(payload.endMs, new Date(2025, 0, 15, 23, 59, 59, 999).getTime())

  calls[2]!.resolve({ ok: true, value: queryResult('provider-a') })
  await flush()
  tree = hooks.render(UsagePage, props)
  chart = findElement(tree, 'UsageBarChart')
  assert.ok(chart)
  assert.equal(chart.props.granularity, 'hour')
  assert.equal(chart.props.onDayDoubleClick === undefined, false)
  hooks.dispose()
})
