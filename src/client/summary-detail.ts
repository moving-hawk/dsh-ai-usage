/**
 * Pure cache hit/miss split for the compact hit-rate summary cell.
 * Hit is cache-read input; miss is uncached input plus cache-write input.
 */
import type { UsageSummary } from '../shared/types.ts'

export interface CacheSplit {
  hit: number
  miss: number
}

/**
 * Split prompt tokens into cache hits (`cacheRead`) and misses (`input +
 * cacheWrite`).
 * @param summary - token counts containing the three prompt components.
 * @returns hit and miss token counts.
 */
export function cacheSplit(
  summary: Pick<UsageSummary, 'inputTokens' | 'cacheReadTokens' | 'cacheWriteTokens'>,
): CacheSplit {
  return {
    hit: summary.cacheReadTokens,
    miss: summary.inputTokens + summary.cacheWriteTokens,
  }
}
