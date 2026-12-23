import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))

function flatten(value: Record<string, unknown>, prefix = ''): Record<string, string> {
  let out: Record<string, string> = {}
  for (const [key, child] of Object.entries(value)) {
    const next = prefix === '' ? key : `${prefix}.${key}`
    if (typeof child === 'string') out[next] = child
    else out = { ...out, ...flatten(child as Record<string, unknown>, next) }
  }
  return out
}

function load(locale: 'en' | 'zh') {
  return flatten(JSON.parse(fs.readFileSync(path.join(root, 'locale', `${locale}.json`), 'utf8')))
}

const en = load('en')
const zh = load('zh')

test('locale key sets stay aligned and obsolete summary/table/action copy is removed', () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort())
  for (const obsolete of [
    'action.updatePricing',
    'action.updatingPricing',
    'action.updatedPricing',
    'action.refreshData',
    'action.refreshingData',
    'action.refreshPricing',
    'action.refreshingPricing',
    'summary.aria',
    'summary.details',
    'summary.cacheDetail',
    'summary.knownOnly',
    'summary.totalInput',
    'summary.totalInputTitle',
    'summary.hitTitle',
    'summary.missTitle',
    'summary.noRequests',
    'summary.costUnknown',
    'summary.totalTokens',
    'summary.cacheHitRate',
    'summary.hit',
    'summary.miss',
    'summary.read',
    'summary.write',
    'summary.short.tokens',
    'summary.short.cost',
    'summary.short.requests',
    'summary.short.cacheHitRate',
    'table.provider',
    'table.status',
    'table.short.status',
    'table.title',
    'table.rowCount',
    'chart.emptyCost',
    'chart.allFree',
  ]) {
    assert.equal(obsolete in en, false, `en should not define ${obsolete}`)
    assert.equal(obsolete in zh, false, `zh should not define ${obsolete}`)
  }
})

test('Chinese copy uses 金额 for every cost label and unified cache wording', () => {
  for (const key of [
    'summary.cost',
    'chart.cost',
    'chart.metricCost',
    'chart.tooltipCost',
    'table.short.cost',
    'table.cost',
  ]) {
    assert.equal(en[key], 'Cost', key)
    assert.equal(zh[key], '金额', key)
  }
  assert.equal(en['chart.tokens'], 'Token')
  assert.equal(zh['chart.tokens'], 'Token')
  assert.equal(en['chart.metricTokens'], 'Token')
  assert.equal(zh['chart.metricTokens'], 'Token')
  assert.equal(en['chart.metricCost'], 'Cost')
  assert.equal(zh['chart.metricCost'], '金额')
  assert.equal(zh['summary.cacheRead'], '缓存读取')
  assert.equal(zh['summary.cacheWrite'], '缓存写入')
  assert.equal(zh['summary.cacheHit'], '缓存命中')
  assert.equal(zh['summary.uncachedInput'], '未缓存输入')
  assert.equal(zh['table.short.cacheRead'], '缓存读')
  assert.equal(zh['table.short.cache'], '读 / 写')
  assert.equal(en['table.short.cacheRead'], 'Cache read')
  assert.equal(en['table.short.cache'], 'Read / Write')
})

test('table total column, two-line pricing hint, and compact unit-price line use concise copy', () => {
  for (const key of ['table.total', 'table.short.total']) {
    assert.equal(zh[key], '总计', key)
    assert.equal(en[key], 'Total', key)
  }
  assert.equal(zh['table.unitPricingLine'], '{prices} /M')
  assert.equal(en['table.unitPricingLine'], '{prices} /M')
  assert.equal(zh['summary.pricingUpdated'], '同步: {time}')
  assert.equal(en['summary.pricingUpdated'], 'Synced: {time}')
  assert.equal(zh['summary.pricingModels'], '模型数量: {count}')
  assert.equal(en['summary.pricingModels'], 'Models: {count}')
})

test('dashboard copy has no known-only caveat or standalone currency labels outside numeric values', () => {
  const visibleKeys = [...Object.keys(en)].filter(key => !key.startsWith('meta.') && !key.startsWith('nav.'))
  for (const key of visibleKeys) {
    if (key === 'table.unitPricingAria') continue
    for (const value of [en[key]!, zh[key]!]) {
      assert.doesNotMatch(value, /Known prices only|仅含已知报价|Partially known|部分报价/i, key)
      assert.doesNotMatch(value, /费用|\$|USD/, `${key}: ${value}`)
    }
  }
})

test('toolbar, pill, unit-price, and status-dot copy exists in both locales', () => {
  for (const key of [
    'action.refresh',
    'action.refreshing',
    'action.refreshed',
    'action.retry',
    'filter.range.all',
    'summary.tokensTitle',
    'summary.cacheHit',
    'summary.uncachedInput',
    'summary.pill.tokens',
    'summary.pill.cost',
    'summary.pill.tokensAria',
    'summary.pill.costAria',
    'summary.pricingUpdated',
    'summary.pricingNotFetched',
    'summary.pricingModels',
    'table.short.cacheRead',
    'table.cacheReadTokens',
    'table.total',
    'table.short.total',
    'table.unitPricingAria',
    'table.unitPricingLine',
    'table.statusValue.matched',
    'table.statusValue.reference',
    'table.statusValue.free',
    'table.statusValue.noPrice',
    'table.statusValue.unmatched',
    'chart.other',
    'chart.metricTokens',
    'chart.metricCost',
    'chart.metricToggleAria',
    'chart.sources',
    'chart.sourceDetails',
    'chart.close',
    'chart.moreSources',
  ]) {
    assert.ok(en[key] && zh[key], key)
  }
  assert.equal(zh['summary.pill.cost'], '{cost} · {requests} 次')
  assert.equal(en['summary.pill.cost'], '{cost} · {requests} req')
  assert.equal(zh['summary.pill.tokens'], '{tokens} tok · {rate}')
  assert.equal(en['summary.pill.tokens'], '{tokens} tok · {rate}')
  assert.equal(zh['action.refreshed'], '已刷新')
})

test('pricing catalog headers carry only the column names without units', () => {
  assert.equal(en['pricing.input'], 'Input')
  assert.equal(en['pricing.output'], 'Output')
  assert.equal(en['pricing.cacheRead'], 'Cache Read')
  assert.equal(en['pricing.cacheWrite'], 'Cache Write')
  assert.equal(zh['pricing.input'], '输入')
  assert.equal(zh['pricing.output'], '输出')
  assert.equal(zh['pricing.cacheRead'], '缓存读')
  assert.equal(zh['pricing.cacheWrite'], '缓存写')
  for (const key of ['pricing.input', 'pricing.output', 'pricing.cacheRead', 'pricing.cacheWrite']) {
    assert.doesNotMatch(en[key]!, /\$|\/M|每百万|每M/i, key)
    assert.doesNotMatch(zh[key]!, /\$|\/M|每百万|每M/i, key)
  }
})

test('cache-rate and grouping copy exists in both locales', () => {
  for (const key of [
    'table.cacheHitRate',
    'table.short.cacheRate',
    'table.groupByLabel',
    'table.groupBy.none',
    'table.groupBy.model',
    'table.groupBy.provider',
    'table.group.providerHeader',
    'table.group.providerCount',
    'table.group.modelCount',
    'table.group.providers',
    'table.group.models',
  ]) {
    assert.ok(en[key] && zh[key], key)
  }
  assert.equal(zh['table.short.cacheRate'], '缓存率')
  assert.equal(en['table.short.cacheRate'], 'Cache rate')
  assert.equal(zh['table.groupBy.none'], '明细（不合并）')
  assert.equal(zh['table.groupBy.model'], '按模型合并')
  assert.equal(zh['table.groupBy.provider'], '按 Provider 合并')
  assert.equal(zh['table.group.providerCount'], '{count} 个 Provider')
  assert.equal(zh['table.group.modelCount'], '{count} 个模型')
})
