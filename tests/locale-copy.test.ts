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

test('locale key sets stay aligned and obsolete pricing-panel copy is removed', () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort())
  for (const obsolete of [
    'action.refreshPricing',
    'action.refreshingPricing',
    'summary.details',
    'summary.cacheDetail',
  ]) {
    assert.equal(obsolete in en, false, obsolete)
    assert.equal(obsolete in zh, false, obsolete)
  }
})

test('Chinese summary and table copy is concise with full meanings left in titles', () => {
  assert.deepEqual(
    [zh['summary.short.tokens'], zh['summary.short.cost'], zh['summary.short.requests'], zh['summary.short.cacheHitRate']],
    ['Token', '费用', '请求', '命中率'],
  )
  assert.deepEqual(
    [zh['table.short.input'], zh['table.short.output'], zh['table.short.cache'], zh['table.short.cost']],
    ['输入', '输出', '读·写', '$'],
  )
  for (const key of [
    'table.short.requests',
    'table.short.input',
    'table.short.output',
    'table.short.cache',
    'table.short.cost',
    'table.short.status',
  ]) {
    assert.doesNotMatch(en[key]!, /USD|Token/)
    assert.doesNotMatch(zh[key]!, /USD|Token/)
  }
  assert.deepEqual(
    [en['chart.tokens'], zh['chart.tokens'], en['chart.cost'], zh['chart.cost']],
    ['Token', 'Token', '$', '$'],
  )
})

test('new expansion and chart-source copy exists in both locales', () => {
  for (const key of [
    'action.updatingPricing',
    'action.updatedPricing',
    'summary.short.tokens',
    'summary.short.cost',
    'summary.short.requests',
    'summary.short.cacheHitRate',
    'summary.hit',
    'summary.miss',
    'summary.totalInput',
    'summary.hitTitle',
    'summary.missTitle',
    'summary.totalInputTitle',
    'summary.noRequests',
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
  ]) {
    assert.ok(en[key] && zh[key], key)
  }
  assert.deepEqual(
    [zh['summary.hit'], zh['summary.miss'], zh['summary.totalInput']],
    ['命中', '未命中', '总输入'],
  )
})
