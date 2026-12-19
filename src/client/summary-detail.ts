/**
 * Pure aggregation helpers for the expandable summary strip: provider request
 * distribution, cache hit/miss split, and the old-Host cost fallback by model.
 */
import type { PricingStatus, UsageBreakdownRow, UsageSummary } from '../shared/types.ts'
import { isUnknownPricingStatus } from './cost-coverage.ts'

export interface ProviderRequests {
  provider: string
  requests: number
}

/**
 * Aggregate requests by provider for the request-distribution expansion.
 * @param rows - breakdown rows for the visible query.
 * @returns providers with positive requests, highest request count first.
 */
export function requestsByProvider(rows: readonly UsageBreakdownRow[]): ProviderRequests[] {
  const totals = new Map<string, number>()
  for (const row of rows) {
    if (row.requests <= 0) continue
    totals.set(row.provider, (totals.get(row.provider) ?? 0) + row.requests)
  }
  return [...totals.entries()]
    .map(([provider, requests]) => ({ provider, requests }))
    .sort((left, right) => {
      if (left.requests !== right.requests) return right.requests - left.requests
      return left.provider < right.provider ? -1 : left.provider > right.provider ? 1 : 0
    })
}

export interface CacheSplit {
  hit: number
  miss: number
  total: number
}

/**
 * Split prompt tokens into cache hits (`cacheRead`), misses (`input +
 * cacheWrite`), and their sum (`input + cacheRead + cacheWrite`).
 * @param summary - token counts containing the three prompt components.
 * @returns hit/miss/total counts for the cache-hit-rate expansion.
 */
export function cacheSplit(
  summary: Pick<UsageSummary, 'inputTokens' | 'cacheReadTokens' | 'cacheWriteTokens'>,
): CacheSplit {
  const hit = summary.cacheReadTokens
  const miss = summary.inputTokens + summary.cacheWriteTokens
  return { hit, miss, total: hit + miss }
}

export interface ModelCostLine {
  key: string
  provider: string
  model: string
  costUsd: number
  pricingStatus: PricingStatus
}

/**
 * Fallback cost rows for old Hosts that do not return `summary.costParts`.
 * Only existing breakdown amounts are surfaced (never synthesized per-part
 * splits); unknown-price rows keep their pricing status so they render as `—`.
 * @param rows - breakdown rows for the visible query.
 * @returns active rows ordered known-priced first, then highest cost first.
 */
export function modelCostLines(rows: readonly UsageBreakdownRow[]): ModelCostLine[] {
  return rows
    .filter(row => row.requests > 0 || row.totalTokens > 0)
    .map(row => ({
      key: `${row.provider}\u0000${row.model}`,
      provider: row.provider,
      model: row.model,
      costUsd: row.costUsd,
      pricingStatus: row.pricingStatus,
    }))
    .sort((left, right) => {
      const leftUnknown = isUnknownPricingStatus(left.pricingStatus)
      const rightUnknown = isUnknownPricingStatus(right.pricingStatus)
      if (leftUnknown !== rightUnknown) return leftUnknown ? 1 : -1
      if (left.costUsd !== right.costUsd) return right.costUsd - left.costUsd
      if (left.provider !== right.provider) return left.provider < right.provider ? -1 : 1
      return left.model < right.model ? -1 : left.model > right.model ? 1 : 0
    })
}
