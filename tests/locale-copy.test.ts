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

test('locale key sets stay aligned and obsolete compact-summary copy is removed', () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort())
  for (const obsolete of [
    'action.refreshPricing',
    'action.refreshingPricing',
    'summary.details',
    'summary.cacheDetail',
    'summary.knownOnly',
    'summary.totalInput',
    'summary.totalInputTitle',
    'summary.hitTitle',
    'summary.missTitle',
    'summary.noRequests',
    'summary.costUnknown',
    'chart.emptyCost',
    'chart.allFree',
  ]) {
    assert.equal(obsolete in en, false, obsolete)
    assert.equal(obsolete in zh, false, obsolete)
  }
})

test('Chinese summary/table copy is concise and every amount label is unified as 金额 / Cost', () => {
  assert.deepEqual(
    [zh['summary.short.tokens'], zh['summary.short.cost'], zh['summary.short.requests'], zh['summary.short.cacheHitRate']],
    ['Token', '金额', '请求', '命中率'],
  )
  assert.deepEqual(
    [zh['summary.read'], zh['summary.write'], en['summary.read'], en['summary.write']],
    ['读', '写', 'Read', 'Write'],
  )
  assert.deepEqual(
    [zh['table.short.input'], zh['table.short.output'], zh['table.short.cache'], zh['table.short.cost']],
    ['输入', '输出', '读·写', '金额'],
  )
  assert.equal(en['table.short.cost'], 'Cost')
  for (const key of [
    'summary.short.cost',
    'summary.cost',
    'chart.cost',
    'chart.tooltipCost',
    'table.short.cost',
    'table.cost',
  ]) {
    assert.equal(en[key], 'Cost', key)
    assert.equal(zh[key], '金额', key)
  }
  assert.equal(en['chart.tokens'], 'Token')
  assert.equal(zh['chart.tokens'], 'Token')
  for (const key of [
    'table.short.requests',
    'table.short.input',
    'table.short.output',
    'table.short.cache',
    'table.short.cost',
    'table.short.status',
  ]) {
    assert.doesNotMatch(en[key]!, /USD|Token|\$/)
    assert.doesNotMatch(zh[key]!, /USD|Token|\$/)
  }
})

test('dashboard copy has no known-only caveat or standalone currency labels outside numeric values', () => {
  const visibleKeys = [...Object.keys(en)].filter(key => !key.startsWith('meta.') && !key.startsWith('nav.'))
  for (const key of visibleKeys) {
    for (const value of [en[key]!, zh[key]!]) {
      assert.doesNotMatch(value, /Known prices only|仅含已知报价|Partially known|部分报价/i, key)
      assert.doesNotMatch(value, /费用|\$|USD/, `${key}: ${value}`)
    }
  }
})

test('new in-cell expansion and chart-source copy exists in both locales', () => {
  for (const key of [
    'action.updatingPricing',
    'action.updatedPricing',
    'summary.short.tokens',
    'summary.short.cost',
    'summary.short.requests',
    'summary.short.cacheHitRate',
    'summary.read',
    'summary.write',
    'summary.hit',
    'summary.miss',
    'table.short.requests',
    'table.short.input',
    'table.short.output',
    'table.short.cache',
    'table.short.cost',
    'table.short.status',
    'chart.other',
    'chart.sources',
    'chart.sourceDetails',
    'chart.close',
    'chart.moreSources',
  ]) {
    assert.ok(en[key] && zh[key], key)
  }
  assert.deepEqual(
    [zh['summary.hit'], zh['summary.miss'], zh['chart.moreSources']],
    ['命中', '未命中', '点击查看全部'],
  )
})
