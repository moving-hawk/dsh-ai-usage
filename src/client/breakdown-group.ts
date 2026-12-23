/**
 * Display-only grouping for the breakdown table.
 *
 * The Host always returns one row per `(provider, model)`. The client may roll
 * those rows up by model or by provider, recomputing the cache-hit rate from
 * the merged token totals. Everything here is pure so the aggregation rules
 * can be unit tested without React.
 */
import type {
  PricingStatus,
  UsageBreakdownRow,
  UsageCostParts,
} from '../shared/types.ts'
import type { ChartMetric } from './chart-scale.ts'
import { isUnknownPricingStatus } from './cost-coverage.ts'
import { formatPercent } from './format.ts'
import {
  sortBreakdownRows,
  type BreakdownSortState,
} from './table-order.ts'

/** How the breakdown table folds its `(provider, model)` rows. */
export type BreakdownGroupBy = 'none' | 'model' | 'provider'

/** One displayed breakdown row, together with its leaf rows for search/hints. */
export interface BreakdownGroupRow extends UsageBreakdownRow {
  /** Leaf rows merged into this display row (a single row for `none`). */
  members: readonly UsageBreakdownRow[]
  /** Distinct providers in the group, sorted ascending. */
  providers: readonly string[]
  /** Distinct models in the group, sorted ascending. */
  models: readonly string[]
  /**
   * Whether at least one member has known pricing. When false every cost cell
   * shows `—`; when true the known members' costs are summed.
   */
  costKnown: boolean
  /** Member count per pricing status, used for the status hint summary. */
  pricingCounts: Readonly<Record<PricingStatus, number>>
}

const MATCH_RANK = {
  unmatched: 0,
  keyword: 1,
  canonical: 2,
  normalized: 3,
  exact: 4,
} as const

function countPricing(statuses: readonly PricingStatus[]): Record<PricingStatus, number> {
  const counts: Record<PricingStatus, number> = {
    matched: 0,
    reference: 0,
    free: 0,
    'no-price': 0,
    unmatched: 0,
  }
  for (const status of statuses) counts[status] += 1
  return counts
}

function weakestPricingStatus(counts: Record<PricingStatus, number>): PricingStatus {
  if (counts.unmatched > 0) return 'unmatched'
  if (counts['no-price'] > 0) return 'no-price'
  if (counts.reference > 0) return 'reference'
  if (counts.matched > 0) return 'matched'
  return 'free'
}

function sumCostParts(members: readonly UsageBreakdownRow[]): UsageCostParts | undefined {
  let found = false
  let input = 0
  let output = 0
  let cacheRead = 0
  let cacheWrite = 0
  for (const member of members) {
    if (isUnknownPricingStatus(member.pricingStatus) || member.costParts === undefined) continue
    found = true
    input += member.costParts.input
    output += member.costParts.output
    cacheRead += member.costParts.cacheRead
    cacheWrite += member.costParts.cacheWrite
  }
  return found ? { input, output, cacheRead, cacheWrite } : undefined
}

function distinctSorted(values: readonly string[]): string[] {
  return [...new Set(values)].sort()
}

/** Channel suffixes such as OpenRouter's `:free` are not part of the model name. */
const CHANNEL_SUFFIX = /:(?:free|beta|alpha|extended|nitro|exacto|online|thinking)$/iu

function stripModelPrefix(value: string): string {
  const trimmed = value.trim()
  const slash = trimmed.lastIndexOf('/')
  return (slash >= 0 ? trimmed.slice(slash + 1) : trimmed).trim()
}

function stripChannelSuffix(value: string): string {
  return value.replace(CHANNEL_SUFFIX, '')
}

/**
 * Clean display name of a row's model: the Host-projected canonical model
 * name when available, otherwise the raw model id reduced to its last path
 * segment and stripped of common channel suffixes. Casing is preserved.
 * @param row - breakdown row, raw or grouped.
 * @returns clean model name used as the model-group label.
 */
export function displayModelName(
  row: Pick<UsageBreakdownRow, 'model' | 'canonicalModel'>,
): string {
  const canonical = typeof row.canonicalModel === 'string'
    ? stripModelPrefix(row.canonicalModel)
    : ''
  if (canonical !== '') return stripChannelSuffix(canonical)
  return stripChannelSuffix(stripModelPrefix(row.model))
}

/**
 * Merge key used when grouping by model: the clean display name lower-cased so
 * `deepseek-ai/DeepSeek-V4.1-Flash` and
 * `accounts/fireworks/models/deepseek-v4.1-flash` fold into one row.
 * @param row - breakdown row, raw or grouped.
 * @returns case-insensitive merge key.
 */
export function modelMergeKey(
  row: Pick<UsageBreakdownRow, 'model' | 'canonicalModel'>,
): string {
  return displayModelName(row).toLowerCase()
}

function leafGroupRow(row: UsageBreakdownRow): BreakdownGroupRow {
  return {
    ...row,
    members: [row],
    providers: [row.provider],
    models: [row.model],
    costKnown: !isUnknownPricingStatus(row.pricingStatus),
    pricingCounts: countPricing([row.pricingStatus]),
  }
}

function mergeRows(
  groupBy: Exclude<BreakdownGroupBy, 'none'>,
  key: string,
  members: readonly UsageBreakdownRow[],
): BreakdownGroupRow {
  const pricingCounts = countPricing(members.map(member => member.pricingStatus))
  const status = weakestPricingStatus(pricingCounts)
  const costKnown = members.some(member => !isUnknownPricingStatus(member.pricingStatus))
  let inputTokens = 0
  let outputTokens = 0
  let cacheReadTokens = 0
  let cacheWriteTokens = 0
  let reasoningTokens = 0
  let requests = 0
  let totalTokens = 0
  let costUsd = 0
  let lastUsedAt: number | undefined
  let matchType: UsageBreakdownRow['matchType'] = 'exact'
  let isReferencePrice = false
  for (const member of members) {
    inputTokens += member.inputTokens
    outputTokens += member.outputTokens
    cacheReadTokens += member.cacheReadTokens
    cacheWriteTokens += member.cacheWriteTokens
    reasoningTokens += member.reasoningTokens
    requests += member.requests
    totalTokens += member.totalTokens
    if (!isUnknownPricingStatus(member.pricingStatus)) costUsd += member.costUsd
    if (MATCH_RANK[member.matchType] < MATCH_RANK[matchType]) matchType = member.matchType
    if (member.isReferencePrice) isReferencePrice = true
    if (typeof member.lastUsedAt === 'number' && Number.isFinite(member.lastUsedAt)) {
      lastUsedAt = lastUsedAt === undefined
        ? member.lastUsedAt
        : Math.max(lastUsedAt, member.lastUsedAt)
    }
  }
  const providers = distinctSorted(members.map(member => member.provider))
  const models = distinctSorted(members.map(member => member.model))
  const single = members.length === 1 ? members[0] : undefined
  const canonicalMembers = members.filter(member => (
    typeof member.canonicalModel === 'string' && member.canonicalModel.trim() !== ''
  ))
  const modelDisplay = groupBy === 'model'
    ? displayModelName(canonicalMembers[0] ?? members[0]!)
    : undefined
  return {
    provider: groupBy === 'provider' ? key : '',
    model: modelDisplay ?? '',
    inputTokens,
    outputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    reasoningTokens,
    requests,
    totalTokens,
    costUsd,
    ...(lastUsedAt === undefined ? {} : { lastUsedAt }),
    costParts: sumCostParts(members),
    matchType,
    pricingStatus: status,
    isReferencePrice,
    matchedProviderId: single?.matchedProviderId,
    matchedModelId: single?.matchedModelId,
    unitPricing: single?.unitPricing,
    ...(modelDisplay === undefined ? {} : { canonicalModel: modelDisplay }),
    members,
    providers,
    models,
    costKnown,
    pricingCounts,
  }
}

/**
 * Drop only the Host's fully empty `unknown / unknown` placeholder row. Non-zero
 * unknown rows still represent real usage and stay visible.
 * @param row - breakdown row from the Host.
 * @returns true when the row is the empty placeholder.
 */
export function isHiddenUnknownRow(row: UsageBreakdownRow): boolean {
  return row.provider === 'unknown'
    && row.model === 'unknown'
    && row.totalTokens === 0
    && row.costUsd === 0
}

/**
 * Filter placeholders, fold rows by the selected dimension, and sort with the
 * existing cost/token/provider/model ordering.
 * @param rows - Host breakdown rows (never mutated).
 * @param groupBy - `none`, `model`, or `provider`.
 * @returns sorted display rows.
 */
export function buildBreakdownRows(
  rows: readonly UsageBreakdownRow[],
  groupBy: BreakdownGroupBy,
  sort: BreakdownSortState | null = null,
  metric: ChartMetric = 'tokens',
): BreakdownGroupRow[] {
  const visible = rows.filter(row => !isHiddenUnknownRow(row))
  if (groupBy === 'none') {
    return sortBreakdownRows(visible.map(leafGroupRow), sort, metric)
  }
  const buckets = new Map<string, UsageBreakdownRow[]>()
  for (const row of visible) {
    const key = groupBy === 'model' ? modelMergeKey(row) : row.provider
    const bucket = buckets.get(key)
    if (bucket === undefined) buckets.set(key, [row])
    else bucket.push(row)
  }
  const merged = [...buckets].map(([key, members]) => mergeRows(groupBy, key, members))
  return sortBreakdownRows(merged, sort, metric)
}

/**
 * Filter grouped rows by a case-insensitive search over every member model and
 * provider, so a model search still finds a provider group that contains it.
 * @param rows - grouped display rows in display order.
 * @param query - raw search input.
 * @returns matching rows in the same order.
 */
export function filterBreakdownRows(
  rows: readonly BreakdownGroupRow[],
  query: string,
): BreakdownGroupRow[] {
  const keyword = query.trim().toLowerCase()
  if (keyword === '') return [...rows]
  return rows.filter(row => (
    row.model.toLowerCase().includes(keyword)
    || (row.canonicalModel ?? '').toLowerCase().includes(keyword)
    || row.members.some(member => (
      member.model.toLowerCase().includes(keyword)
      || member.provider.toLowerCase().includes(keyword)
      || (member.canonicalModel ?? '').toLowerCase().includes(keyword)
    ))
  ))
}

/**
 * Cache-read share of prompt tokens for one row (before grouping or after).
 * @param row - row with token counts.
 * @returns ratio in 0..1, or null when the denominator is non-positive.
 */
export function cacheHitRateOf(
  row: Pick<UsageBreakdownRow, 'inputTokens' | 'cacheReadTokens' | 'cacheWriteTokens'>,
): number | null {
  const denom = row.inputTokens + row.cacheReadTokens + row.cacheWriteTokens
  if (!Number.isFinite(denom) || denom <= 0) return null
  return row.cacheReadTokens / denom
}

/**
 * Format one row's cache-hit rate, showing `—` when it has no prompt tokens.
 * @param row - row with token counts.
 * @returns one-decimal percentage or `—`.
 */
export function formatCacheHitRate(
  row: Pick<UsageBreakdownRow, 'inputTokens' | 'cacheReadTokens' | 'cacheWriteTokens'>,
): string {
  const rate = cacheHitRateOf(row)
  return rate === null ? '—' : formatPercent(rate)
}
