import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildChartSourcePlan,
  estimateTooltipHeight,
  fitTooltipSources,
  isMeaningfulSource,
  placeSideTooltip,
  projectTooltipLayout,
  readSources,
  shortModelName,
  sourceCostLabel,
  sourceKey,
  tooltipLayout,
  tooltipTopForBar,
  TOOLTIP_BOTTOM_RESERVE,
  type ChartPoint,
  type ChartSource,
} from '../src/client/chart-sources.ts'
import type { PricingStatus } from '../src/shared/types.ts'

const HOUR_MS = 3_600_000

function makeSource(
  provider: string,
  model: string,
  totalTokens: number,
  costUsd: number,
  pricingStatus: PricingStatus = 'matched',
): ChartSource {
  return {
    provider,
    model,
    inputTokens: totalTokens,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: totalTokens > 0 ? 1 : 0,
    totalTokens,
    costUsd,
    pricingStatus,
  }
}

function makePoint(index: number, sources: ChartSource[]): ChartPoint {
  const totalTokens = sources.reduce((sum, source) => sum + source.totalTokens, 0)
  const costUsd = sources.reduce((sum, source) => sum + source.costUsd, 0)
  return {
    bucketMs: 1_700_000_000_000 + index * HOUR_MS,
    inputTokens: totalTokens,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 1,
    totalTokens,
    costUsd,
    sources,
  }
}

test('shortModelName strips the vendor path and falls back to the original id', () => {
  assert.equal(shortModelName('deepseek/deepseek-chat'), 'deepseek-chat')
  assert.equal(shortModelName('gpt-4o'), 'gpt-4o')
  assert.equal(shortModelName('  openai/gpt-4o  '), 'gpt-4o')
  assert.equal(shortModelName(''), '')
  assert.equal(shortModelName('vendor/'), 'vendor/')
  assert.notEqual(sourceKey('a', 'b/c'), sourceKey('a/b', 'c'))
})

test('readSources treats missing and empty source lists as legacy points', () => {
  const point = makePoint(0, [makeSource('p', 'm', 10, 1)])
  assert.equal(readSources(point)?.length, 1)
  assert.equal(readSources({ ...point, sources: [] }), undefined)
  const legacy: ChartPoint = { ...point }
  delete (legacy as { sources?: ChartSource[] }).sources
  assert.equal(readSources(legacy), undefined)
})

test('range-wide top four are chosen by total tokens, the rest is folded into other', () => {
  const sources = [
    makeSource('p1', 'vendor/m1', 50, 1),
    makeSource('p2', 'vendor/m2', 40, 2),
    makeSource('p3', 'vendor/m3', 30, 3),
    makeSource('p4', 'vendor/m4', 20, 4),
    makeSource('p5', 'vendor/m5', 10, 5),
  ]
  const point = makePoint(0, sources)
  const plan = buildChartSourcePlan([point], 'tokens', 'Other')

  assert.equal(plan.hasSources, true)
  assert.deepEqual(plan.topKeys, sources.slice(0, 4).map(source => sourceKey(source.provider, source.model)))
  assert.equal(plan.legend.length, 5)
  assert.deepEqual(plan.legend.slice(0, 4).map(entry => entry.label), ['m1', 'm2', 'm3', 'm4'])
  assert.deepEqual(
    plan.legend.slice(0, 4).map(entry => entry.provider),
    ['p1', 'p2', 'p3', 'p4'],
    'every top source exposes its provider for the two-line legend',
  )
  const otherLegend = plan.legend[4]!
  assert.equal(otherLegend.kind, 'other')
  assert.equal(otherLegend.label, 'Other')
  assert.equal(otherLegend.value, 10)
  assert.equal(otherLegend.colorSlot, 'other')
  assert.equal(otherLegend.provider, undefined)

  const bucket = plan.buckets[0]!
  assert.equal(bucket.hasSources, true)
  assert.equal(bucket.rows.length, 5)
  assert.deepEqual(bucket.rows.map(row => row.model), ['vendor/m1', 'vendor/m2', 'vendor/m3', 'vendor/m4', 'vendor/m5'])
  assert.equal(bucket.groups.length, 5)
  assert.equal(bucket.groups[4]!.kind, 'other')
  assert.equal(bucket.groups[4]!.value, 10)
  assert.equal(bucket.groups[4]!.memberCount, 1)
  assert.equal(bucket.groups.reduce((sum, group) => sum + group.value, 0), point.totalTokens)
})

test('range-wide top four break token ties by known cost, then by key', () => {
  const sources = [
    makeSource('pz', 'm-zero', 1_000, 0, 'matched'),
    makeSource('pa', 'm-z', 1_000, 5, 'matched'),
    makeSource('pa', 'm-a', 1_000, 5, 'matched'),
    makeSource('pb', 'm-one', 1_000, 1, 'matched'),
    makeSource('aa', 'm-unknown', 1_000, 999, 'no-price'),
  ]
  const plan = buildChartSourcePlan([makePoint(0, sources)], 'tokens', 'Other')
  assert.deepEqual(
    plan.topKeys,
    [
      sourceKey('pa', 'm-a'),
      sourceKey('pa', 'm-z'),
      sourceKey('pb', 'm-one'),
      sourceKey('aa', 'm-unknown'),
    ],
    'unknown quotes contribute zero known cost, and the key breaks the remaining tie',
  )
  assert.deepEqual(
    plan.legend.slice(0, 4).map(entry => entry.colorSlot),
    [0, 1, 2, 3],
  )
})

test('top sources and folded other are computed per range, not per bucket', () => {
  const a = makeSource('pa', 'm-a', 30, 1)
  const b = makeSource('pb', 'm-b', 20, 1)
  const c = makeSource('pc', 'm-c', 15, 1)
  const d = makeSource('pd', 'm-d', 10, 1)
  const e = makeSource('pe', 'm-e', 5, 1)
  const points = [
    makePoint(0, [a, e]),
    makePoint(1, [b, c, d]),
    makePoint(2, [a, b, c, d, e]),
  ]
  const plan = buildChartSourcePlan(points, 'tokens', 'Other')
  assert.equal(plan.topKeys.length, 4)
  assert.equal(plan.topKeys.includes(sourceKey('pe', 'm-e')), false)

  // Bucket 0 contains one top source and the folded other source.
  assert.deepEqual(plan.buckets[0]!.groups.map(group => group.kind), ['source', 'other'])
  assert.equal(plan.buckets[0]!.groups[1]!.value, 5)
  // Bucket 1 has three top sources and no other group.
  assert.deepEqual(plan.buckets[1]!.groups.map(group => group.kind), ['source', 'source', 'source'])
  // Bucket 2 shows the four top sources plus other.
  assert.equal(plan.buckets[2]!.groups.length, 5)
  assert.equal(plan.buckets[2]!.groups.reduce((sum, group) => sum + group.value, 0), 80)
})

test('every source exposes the short model label and provider separately, including unique names', () => {
  const openai = makeSource('openai', 'acme/gpt-4o', 50, 1)
  const azure = makeSource('azure', 'other/gpt-4o', 40, 1)
  const unique = makeSource('anthropic', 'vendor/claude', 30, 1)
  const plan = buildChartSourcePlan([makePoint(0, [openai, azure, unique])], 'tokens', 'Other')
  const labels = plan.legend.map(entry => entry.label)
  assert.equal(labels.length, 3)
  assert.deepEqual(labels, ['gpt-4o', 'gpt-4o', 'claude'])
  assert.deepEqual(
    plan.legend.map(entry => entry.provider),
    ['openai', 'azure', 'anthropic'],
    'all source entries carry a provider for the muted second legend line',
  )
  assert.deepEqual(
    plan.legend.map(entry => entry.model),
    ['acme/gpt-4o', 'other/gpt-4o', 'vendor/claude'],
  )
  for (const label of labels) assert.equal(label.includes('/'), false)
})

test('cost re-ranks the top four while shared sources keep their token-anchored color slots', () => {
  const a = makeSource('pa', 'm-a', 100, 1)
  const b = makeSource('pb', 'm-b', 80, 2)
  const c = makeSource('pc', 'm-c', 60, 3)
  const d = makeSource('pd', 'm-d', 40, 4)
  const points = [makePoint(0, [a, b, c, d]), makePoint(1, [d, c, b, a])]
  const tokenPlan = buildChartSourcePlan(points, 'tokens', 'Other')
  const costPlan = buildChartSourcePlan(points, 'cost', 'Other')

  const tokenSlots = new Map<string, unknown>()
  for (const entry of tokenPlan.legend) tokenSlots.set(entry.key, entry.colorSlot)
  assert.equal(new Set(tokenSlots.values()).size, 4)
  for (const bucket of tokenPlan.buckets) {
    for (const row of bucket.rows) {
      assert.equal(row.colorSlot, tokenSlots.get(row.key))
    }
  }
  const costSlots = new Map<string, unknown>()
  for (const entry of costPlan.legend) costSlots.set(entry.key, entry.colorSlot)
  for (const [key, slot] of tokenSlots) {
    assert.equal(costSlots.get(key), slot, `shared source ${key} keeps its anchored slot`)
  }
  assert.deepEqual(costPlan.topKeys, [
    sourceKey('pd', 'm-d'),
    sourceKey('pc', 'm-c'),
    sourceKey('pb', 'm-b'),
    sourceKey('pa', 'm-a'),
  ])
  assert.deepEqual(
    costPlan.legend.map(entry => entry.key),
    costPlan.topKeys,
  )
  assert.deepEqual(
    costPlan.legend.map(entry => entry.colorSlot),
    [3, 2, 1, 0],
    'cost ordering reuses the token-anchored slots instead of recoloring',
  )
  assert.deepEqual(
    [...tokenSlots.values()],
    [0, 1, 2, 3],
    'top sources take slots in fixed token-rank order',
  )
})

test('model grouping aligns canonical names across providers and keeps token-ranked colors stable', () => {
  const aligned = (canonicalModel: string, provider: string, model: string, totalTokens: number, costUsd: number) => ({
    ...makeSource(provider, model, totalTokens, costUsd),
    canonicalModel,
  })
  const sources = [
    aligned('deepseek-v4.1-flash', 'openai', 'DeepSeek-V4.1-Flash', 100, 1),
    aligned('deepseek-v4.1-flash', 'fireworks', 'accounts/fireworks/models/deepseek-v4.1-flash', 80, 2),
    // No canonicalModel: the path/channel normalization still folds it into the same group.
    makeSource('deepseek-ai', 'deepseek-ai/DeepSeek-V4.1-Flash:free', 20, 0, 'free'),
    aligned('gemini-4', 'google', 'gemini-4', 60, 3),
    aligned('claude-sonnet', 'anthropic', 'claude-sonnet', 10, 1),
  ]
  const point = makePoint(0, sources)
  const tokenPlan = buildChartSourcePlan([point], 'tokens', 'Other', 'model')
  assert.deepEqual(
    tokenPlan.legend.map(entry => entry.label),
    ['deepseek-v4.1-flash', 'gemini-4', 'claude-sonnet'],
    'cross-provider sources merge into one aligned model group; top order uses grouped token totals',
  )
  const deepseekLegend = tokenPlan.legend[0]!
  assert.equal(deepseekLegend.subtitle, '3 providers')
  assert.equal(deepseekLegend.provider, undefined, 'a multi-provider group uses the count subtitle')
  assert.equal(deepseekLegend.model, 'deepseek-v4.1-flash')
  assert.equal(tokenPlan.legend[1]!.subtitle, 'google')
  assert.equal(tokenPlan.legend[1]!.provider, 'google')
  assert.equal(tokenPlan.legend[2]!.subtitle, 'anthropic')
  assert.deepEqual(
    tokenPlan.legend.map(entry => entry.colorSlot),
    [0, 1, 2],
  )

  const bucket = tokenPlan.buckets[0]!
  const deepseekRow = bucket.rows.find(row => row.key === tokenPlan.topKeys[0])!
  assert.equal(deepseekRow.totalTokens, 200)
  assert.equal(deepseekRow.label, 'deepseek-v4.1-flash')
  assert.equal(deepseekRow.subtitle, '3 providers')
  assert.equal(deepseekRow.memberCount, 3)
  assert.equal(bucket.rows.length, 3)
  assert.equal(bucket.groups.reduce((sum, group) => sum + group.value, 0), point.totalTokens)
  assert.equal(bucket.groups[0]!.label, 'deepseek-v4.1-flash')
  assert.equal(bucket.groups[0]!.subtitle, '3 providers')

  // The cost perspective keeps the exact same top set, order, and color slots.
  const costPlan = buildChartSourcePlan([point], 'cost', 'Other', 'model')
  assert.deepEqual(costPlan.topKeys, tokenPlan.topKeys)
  assert.deepEqual(
    costPlan.legend.map(entry => [entry.key, entry.colorSlot]),
    tokenPlan.legend.map(entry => [entry.key, entry.colorSlot]),
  )
})

test('provider grouping merges models and renders localized provider/model count subtitles', () => {
  const sources = [
    makeSource('openai', 'gpt-4o', 50, 1),
    makeSource('openai', 'gpt-4o-mini', 30, 2),
    makeSource('anthropic', 'claude-sonnet', 40, 3),
    makeSource('google', 'gemini-4', 20, 4),
  ]
  const point = makePoint(0, sources)
  const labels = {
    providerCount: (count: number) => `${count} 个 Provider`,
    modelCount: (count: number) => `${count} 个模型`,
  }
  const tokenPlan = buildChartSourcePlan([point], 'tokens', '其他', 'provider', labels)
  assert.deepEqual(
    tokenPlan.legend.map(entry => entry.label),
    ['openai', 'anthropic', 'google'],
  )
  assert.deepEqual(
    tokenPlan.legend.map(entry => entry.subtitle),
    ['2 个模型', 'claude-sonnet', 'gemini-4'],
  )
  assert.deepEqual(
    tokenPlan.legend.map(entry => entry.provider),
    ['openai', 'anthropic', 'google'],
  )
  assert.equal(tokenPlan.legend[0]!.model, undefined)
  assert.equal(tokenPlan.legend[1]!.model, 'claude-sonnet')
  assert.deepEqual(tokenPlan.legend.map(entry => entry.colorSlot), [0, 1, 2])

  const bucket = tokenPlan.buckets[0]!
  assert.equal(bucket.rows.length, 3)
  const openaiRow = bucket.rows.find(row => row.provider === 'openai')!
  assert.equal(openaiRow.totalTokens, 80)
  assert.equal(openaiRow.model, '')
  assert.equal(openaiRow.label, 'openai')
  assert.equal(openaiRow.subtitle, '2 个模型')
  assert.equal(openaiRow.memberCount, 2)
  assert.equal(bucket.groups.reduce((sum, group) => sum + group.value, 0), point.totalTokens)

  const costPlan = buildChartSourcePlan([point], 'cost', '其他', 'provider', labels)
  assert.deepEqual(costPlan.topKeys, [
    'provider\u0000google',
    'provider\u0000openai',
    'provider\u0000anthropic',
  ])
  assert.deepEqual(
    costPlan.legend.map(entry => [entry.key, entry.colorSlot]),
    [
      ['provider\u0000google', 2],
      ['provider\u0000openai', 0],
      ['provider\u0000anthropic', 1],
    ],
    'cost re-orders providers but each provider keeps its anchored token slot',
  )
})

test('model grouping with one provider shows the provider as the subtitle', () => {
  const sources = [
    { ...makeSource('openai', 'vendor/GPT-5', 50, 1), canonicalModel: 'gpt-5' },
    { ...makeSource('openai', 'GPT-5:free', 10, 0, 'free'), canonicalModel: 'gpt-5' },
  ]
  const plan = buildChartSourcePlan([makePoint(0, sources)], 'tokens', 'Other', 'model')
  assert.equal(plan.legend[0]!.label, 'gpt-5')
  assert.equal(plan.legend[0]!.subtitle, 'openai')
  assert.equal(plan.legend[0]!.provider, 'openai')
  assert.equal(plan.buckets[0]!.rows[0]!.memberCount, 2)
  assert.equal(plan.buckets[0]!.rows[0]!.totalTokens, 60)
})

test('cost metric selects the cost top four, folds low-cost heavy-token sources into other, and keeps shared anchors colored', () => {
  const highTokens = makeSource('p-high', 'm-high-token-low-cost', 1_000, 0.1, 'matched')
  const cost1 = makeSource('p-c1', 'm-cost-1', 100, 10, 'matched')
  const cost2 = makeSource('p-c2', 'm-cost-2', 90, 9, 'matched')
  const cost3 = makeSource('p-c3', 'm-cost-3', 80, 8, 'matched')
  const cost4 = makeSource('p-c4', 'm-cost-4', 70, 7, 'matched')
  const free = makeSource('p-free', 'm-free', 200, 0, 'free')
  const unknown = makeSource('p-unknown', 'm-no-price', 300, 0, 'no-price')
  const unmatched = makeSource('p-unmatched', 'm-unmatched', 50, 0, 'unmatched')
  const point = makePoint(0, [highTokens, cost1, cost2, cost3, cost4, free, unknown, unmatched])

  const tokenPlan = buildChartSourcePlan([point], 'tokens', 'Other')
  assert.deepEqual(
    tokenPlan.legend.slice(0, 4).map(entry => entry.model),
    ['m-high-token-low-cost', 'm-no-price', 'm-free', 'm-cost-1'],
    'token mode keeps the token-ranked top four',
  )
  assert.deepEqual(tokenPlan.legend.slice(0, 4).map(entry => entry.colorSlot), [0, 1, 2, 3])

  const costPlan = buildChartSourcePlan([point], 'cost', 'Other')
  assert.deepEqual(
    costPlan.topKeys,
    [cost1, cost2, cost3, cost4].map(source => sourceKey(source.provider, source.model)),
    'cost mode re-selects the four highest known-cost sources',
  )
  assert.equal(
    costPlan.topKeys.includes(sourceKey(highTokens.provider, highTokens.model)),
    false,
    'a low-cost heavy-token source leaves the top four under cost',
  )
  assert.deepEqual(
    costPlan.legend.map(entry => [entry.model ?? 'other', entry.colorSlot]),
    [
      ['m-cost-1', 3],
      ['m-cost-2', 0],
      ['m-cost-3', 1],
      ['m-cost-4', 2],
      ['other', 'other'],
    ],
    'the shared anchor keeps slot 3 and new entrants fill the freed slots in ascending order',
  )
  const other = costPlan.legend.find(entry => entry.kind === 'other')!
  assert.equal(other.label, 'Other')
  assert.equal(other.value, 0.1, 'the folded other group carries the low-cost heavy source cost')

  // Only known prices contribute to the stacked cost; unknown/free rows stay at zero.
  const bucket = costPlan.buckets[0]!
  const totalCost = bucket.groups.reduce((sum, group) => sum + group.value, 0)
  assert.ok(Math.abs(totalCost - 34.1) < 1e-9)
  assert.equal(bucket.rows.find(row => row.pricingStatus === 'free')!.value, 0)
  assert.equal(bucket.rows.find(row => row.pricingStatus === 'no-price')!.value, 0)
  assert.equal(bucket.rows.find(row => row.pricingStatus === 'unmatched')!.value, 0)

  const byStatus = new Map(bucket.rows.map(row => [row.pricingStatus, row]))
  assert.equal(sourceCostLabel(byStatus.get('free')!), '$0.00')
  assert.equal(sourceCostLabel(byStatus.get('no-price')!), '—')
  assert.equal(sourceCostLabel(byStatus.get('unmatched')!), '—')
  assert.equal(sourceCostLabel(bucket.rows.find(row => row.model === 'm-cost-4')!), '$7.00')
})

test('sourceCostLabel shows — for a partially known other group instead of an unqualified subtotal', () => {
  const topA = makeSource('pa', 'm-top-a', 10, 2, 'matched')
  const topB = makeSource('pb', 'm-top-b', 10, 0, 'free')
  const topC = makeSource('pc', 'm-top-c', 9, 1, 'matched')
  const topD = makeSource('pd', 'm-top-d', 8, 1, 'matched')
  const foldedKnown = makeSource('pe', 'm-folded-known', 1, 1, 'matched')
  const foldedUnknown = makeSource('pf', 'm-folded-unknown', 1, 0, 'unmatched')
  const plan = buildChartSourcePlan(
    [makePoint(0, [topA, topB, topC, topD, foldedKnown, foldedUnknown])],
    'tokens',
    'Other',
  )
  const other = plan.buckets[0]!.groups.find(group => group.kind === 'other')!
  assert.equal(other.hasKnownCost, true)
  assert.equal(other.hasUnknownCost, true)
  assert.equal(other.knownCostUsd, 1)
  assert.equal(sourceCostLabel(other), '—')
  assert.equal(other.memberCount, 2)

  const allKnown = buildChartSourcePlan(
    [makePoint(1, [topA, topB, topC, topD, foldedKnown])],
    'tokens',
    'Other',
  ).buckets[0]!.groups.find(group => group.kind === 'other')!
  assert.equal(sourceCostLabel(allKnown), '$1.00')
})

test('legacy points without sources produce no legend or bucket plan', () => {
  const legacy: ChartPoint = {
    bucketMs: 1_700_000_000_000,
    inputTokens: 100,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 1,
    totalTokens: 100,
    costUsd: 1,
  }
  const plan = buildChartSourcePlan([legacy], 'tokens', 'Other')
  assert.equal(plan.hasSources, false)
  assert.deepEqual(plan.legend, [])
  assert.deepEqual(plan.buckets[0], { hasSources: false, rows: [], groups: [] })
})

test('bucket coverage is derived from that bucket source rows, with legacy points omitting it', () => {
  const known = makeSource('pa', 'm-known', 100, 2, 'matched')
  const free = makeSource('pb', 'm-free', 100, 0, 'free')
  const unknown = makeSource('pc', 'm-unknown', 100, 0, 'no-price')
  const unmatched = makeSource('pd', 'm-unmatched', 100, 0, 'unmatched')
  const plan = buildChartSourcePlan([
    makePoint(0, [unknown, unmatched]),
    makePoint(1, [known]),
    makePoint(2, [free]),
    makePoint(3, []),
    makePoint(4, [known, unknown]),
  ], 'cost', 'Other')

  assert.equal(plan.buckets[0]!.coverage, 'none')
  assert.equal(plan.buckets[1]!.coverage, 'full')
  assert.equal(plan.buckets[2]!.coverage, 'full')
  assert.equal(plan.buckets[3]!.coverage, 'empty')
  assert.equal(plan.buckets[3]!.hasSources, false)
  assert.equal(plan.buckets[4]!.coverage, 'partial')

  const legacy: ChartPoint = {
    bucketMs: 1_700_000_000_000,
    inputTokens: 100,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 1,
    totalTokens: 100,
    costUsd: 1,
  }
  const legacyPlan = buildChartSourcePlan([legacy], 'cost', 'Other')
  assert.equal('coverage' in legacyPlan.buckets[0]!, false)
})

test('fitTooltipSources keeps four desktop sources and folds overflow behind the click hint on narrow frames', () => {
  assert.deepEqual(fitTooltipSources(4, 280, 260), { visibleCount: 4, hiddenCount: 0 })
  assert.deepEqual(fitTooltipSources(5, 280, 260), { visibleCount: 5, hiddenCount: 0 },
    'the compact two-line layout leaves room for all five top+other groups')
  assert.deepEqual(fitTooltipSources(0, 280, 260), { visibleCount: 0, hiddenCount: 0 })
  assert.deepEqual(fitTooltipSources(1, 280, 260), { visibleCount: 1, hiddenCount: 0 })

  const narrow = fitTooltipSources(5, 184, 185.7)
  assert.ok(narrow.visibleCount >= 1)
  assert.ok(narrow.visibleCount < 4)
  assert.equal(narrow.visibleCount + narrow.hiddenCount, 5)
  const tight = fitTooltipSources(4, 200, 180)
  assert.ok(tight.visibleCount < 4)
  assert.equal(tight.visibleCount + tight.hiddenCount, 4)

  // Wrapped long model labels reduce the visible source count and reserve the hint row.
  const long = [
    { label: 'deepseek-v4-flash', provider: 'deepseek' },
    { label: 'gemini-4-neon', provider: 'google' },
    { label: 'gpt-5-preview', provider: 'openai' },
    { label: 'claude-sonnet-4', provider: 'anthropic' },
  ]
  assert.deepEqual(fitTooltipSources(4, 280, 260, long), { visibleCount: 4, hiddenCount: 0 })
  const wrapped = long.map((row, index) => index === 0 ? { ...row, label: 'very-long-model-'.repeat(6) } : row)
  assert.deepEqual(fitTooltipSources(4, 280, 260, wrapped), { visibleCount: 4, hiddenCount: 0 },
    'a wrapping first label still fits thanks to the wider left column and compact line heights')
  const veryLong = wrapped.map(row => ({ ...row, label: 'very-long-model-'.repeat(20) }))
  const limited = fitTooltipSources(4, 280, 260, veryLong)
  assert.ok(limited.visibleCount < 4)
  assert.equal(limited.visibleCount + limited.hiddenCount, 4)

  // Acceptance evidence: a 130-char single source does not fit in 184x186; hint wins with zero rows.
  assert.deepEqual(
    fitTooltipSources(1, 184, 186, [{ label: 'm'.repeat(130), provider: 'openrouter' }]),
    { visibleCount: 0, hiddenCount: 1 },
  )
  // Four realistic long model names fit completely in a 280x260 tooltip frame.
  const realistic = Array.from({ length: 4 }, () => ({
    label: 'deepseek-v3.2-2026-01-01',
    provider: 'openrouter',
  }))
  assert.deepEqual(
    fitTooltipSources(4, 280, 260, realistic),
    { visibleCount: 4, hiddenCount: 0 },
  )
})

test('tooltipLayout clamps its center and width to the real available container width', () => {
  const narrow = tooltipLayout(50, 280)
  assert.equal(narrow.maxWidth, 204)
  assert.equal(narrow.x, 110)
  assert.ok(narrow.x - narrow.maxWidth / 2 >= 8)
  assert.ok(narrow.x + narrow.maxWidth / 2 <= 280 - 8)

  const wideLeft = tooltipLayout(0, 720)
  assert.equal(wideLeft.maxWidth, 204)
  assert.equal(wideLeft.x, 110)
  const wideRight = tooltipLayout(1_000, 720)
  assert.equal(wideRight.x, 610)

  const tiny = tooltipLayout(500, 100)
  assert.equal(tiny.maxWidth, 84)
  assert.equal(tiny.x, 50)
})

test('projectTooltipLayout projects the viewBox center into a 200px frame and keeps both edges inside', () => {
  const layout = projectTooltipLayout(164, 280, 200)
  assert.equal(layout.maxWidth, 184)
  assert.equal(layout.x, 100)
  assert.ok(layout.x - layout.maxWidth / 2 >= 8)
  assert.ok(layout.x + layout.maxWidth / 2 <= 200 - 8)

  // Both extreme viewBox centers collapse to the only valid center at 200px.
  for (const viewCenter of [0, 64, 280, 400]) {
    const clamped = projectTooltipLayout(viewCenter, 280, 200)
    assert.equal(clamped.x, 100)
    assert.ok(clamped.x - clamped.maxWidth / 2 >= 8)
    assert.ok(clamped.x + clamped.maxWidth / 2 <= 200 - 8)
  }

  const narrower = projectTooltipLayout(164, 280, 150)
  assert.equal(narrower.maxWidth, 134)
  assert.equal(narrower.x, 75)
  assert.ok(narrower.x - narrower.maxWidth / 2 >= 8)
  assert.ok(narrower.x + narrower.maxWidth / 2 <= 150 - 8)
})

test('sources with zero tokens and zero cost are filtered out of legend, rows, and groups', () => {
  assert.equal(isMeaningfulSource({ totalTokens: 0, costUsd: 0 }), false)
  assert.equal(isMeaningfulSource({ totalTokens: 1, costUsd: 0 }), true)
  assert.equal(isMeaningfulSource({ totalTokens: 0, costUsd: 0.01 }), true)

  const point = makePoint(0, [
    makeSource('pa', 'm-valid', 100, 1),
    makeSource('pb', 'm-zero', 0, 0),
    makeSource('pc', 'm-zero-unknown', 0, 0, 'no-price'),
  ])
  const plan = buildChartSourcePlan([point], 'tokens', 'Other')
  assert.deepEqual(plan.legend.map(entry => entry.label), ['m-valid'])
  assert.deepEqual(plan.topKeys, [sourceKey('pa', 'm-valid')])
  assert.deepEqual(plan.buckets[0]!.rows.map(row => row.model), ['m-valid'])
  assert.deepEqual(plan.buckets[0]!.groups.map(group => group.model), ['m-valid'])

  // A bucket whose only sources are invalid has nothing to stack or list.
  const emptyPoint = makePoint(1, [makeSource('pz', 'm-zero', 0, 0)])
  const emptyPlan = buildChartSourcePlan([emptyPoint], 'cost', 'Other')
  assert.equal(emptyPlan.hasSources, false)
  assert.deepEqual(emptyPlan.legend, [])
  assert.deepEqual(emptyPlan.buckets[0], {
    hasSources: false,
    rows: [],
    groups: [],
    coverage: 'empty',
  })
})

test('placeSideTooltip puts the card beside the bar on the open half and clamps it inside the frame', () => {
  assert.deepEqual(
    placeSideTooltip({ barLeft: 78, barRight: 114, frameWidth: 720 }),
    { side: 'right', left: 126, width: 204 },
  )
  assert.deepEqual(
    placeSideTooltip({ barLeft: 654, barRight: 690, frameWidth: 720 }),
    { side: 'left', left: 438, width: 204 },
  )
  // Narrow frame: width shrinks to the available side and both edges stay inside.
  const narrowRight = placeSideTooltip({ barLeft: 100, barRight: 130, frameWidth: 280 })
  assert.deepEqual(narrowRight, { side: 'right', left: 142, width: 130 })
  assert.ok(narrowRight.left + narrowRight.width <= 280 - 8)
  const narrowLeft = placeSideTooltip({ barLeft: 170, barRight: 200, frameWidth: 280 })
  assert.deepEqual(narrowLeft, { side: 'left', left: 8, width: 150 })
  assert.ok(narrowLeft.left >= 8)
  // Even a degenerate frame never produces a negative width or left edge.
  const tiny = placeSideTooltip({ barLeft: 5, barRight: 60, frameWidth: 70 })
  assert.ok(tiny.width >= 0)
  assert.ok(tiny.left >= 8 || tiny.left + tiny.width <= 62)
})

test('tooltipTopForBar follows the bar top and keeps the card bottom above the X-axis reserve', () => {
  assert.ok(TOOLTIP_BOTTOM_RESERVE >= 36, 'the axis band and time labels keep at least 36px clear')
  assert.equal(tooltipTopForBar({ barTop: 16, cardHeight: 122, frameHeight: 260 }), 10)
  // A short bar near the baseline rests just above the axis instead of covering it.
  const shortBarTop = tooltipTopForBar({ barTop: 230, cardHeight: 122, frameHeight: 260 })
  assert.equal(shortBarTop, 102)
  assert.equal(shortBarTop + 122, 224, 'card bottom stays above the 232px baseline')
  assert.ok(shortBarTop + 122 <= 252 - 8, 'time labels at y=252 stay uncovered')
  // Oversized cards start at the top edge; the caller caps their rendered height
  // to the same bottom limit so the axis band stays clear.
  const oversizedTop = tooltipTopForBar({ barTop: 100, cardHeight: 300, frameHeight: 260 })
  assert.equal(oversizedTop, 0)
  assert.ok(oversizedTop + Math.min(300, 260 - TOOLTIP_BOTTOM_RESERVE - oversizedTop) <= 224)
})

test('estimateTooltipHeight reserves the hint row only when sources overflow the budget', () => {
  const rows = Array.from({ length: 4 }, () => ({ label: 'm', provider: 'p' }))
  assert.equal(
    estimateTooltipHeight(4, 280, { visibleCount: 4, hiddenCount: 0 }, rows),
    52 + 4 * 29,
  )
  assert.equal(
    estimateTooltipHeight(5, 280, { visibleCount: 4, hiddenCount: 1 }, rows),
    52 + 4 * 29 + 20,
  )
  assert.equal(
    estimateTooltipHeight(0, 280, { visibleCount: 0, hiddenCount: 0 }, []),
    52,
  )
  assert.equal(
    estimateTooltipHeight(0, 280, { visibleCount: 0, hiddenCount: 0 }, [], 4),
    52 + 4 * 14,
    'legacy token rows add height so the compact header never clips them',
  )
})

test('legend entries carry the raw model id when display labels shorten it', () => {
  const nonePlan = buildChartSourcePlan(
    [makePoint(0, [makeSource('pa', 'vendor/model-a', 10, 1)])],
    'tokens',
    'Other',
  )
  const noneEntry = nonePlan.legend[0]!
  assert.equal(noneEntry.label, 'model-a')
  assert.equal(noneEntry.fullLabel, 'vendor/model-a')
  assert.equal(noneEntry.fullSubLabel, undefined)

  const plainPlan = buildChartSourcePlan(
    [makePoint(0, [makeSource('pa', 'gpt-4o', 10, 1)])],
    'tokens',
    'Other',
  )
  assert.equal('fullLabel' in plainPlan.legend[0]!, false)

  const providerPlan = buildChartSourcePlan(
    [makePoint(0, [makeSource('pa', 'vendor/model-x', 10, 1)])],
    'tokens',
    'Other',
    'provider',
  )
  const providerEntry = providerPlan.legend[0]!
  assert.equal(providerEntry.label, 'pa')
  assert.equal(providerEntry.subtitle, 'model-x')
  assert.equal(providerEntry.fullSubLabel, 'vendor/model-x')
  assert.equal(providerEntry.fullLabel, undefined)
})
