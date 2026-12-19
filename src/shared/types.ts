/**
 * Pure types and constants shared by the Host and Client halves.
 *
 * No Node API, Cordis, or React import belongs here: this module is bundled
 * into both sides and must stay free of runtime side effects.
 */

/** Token counts kept by the ledger. `reasoningTokens` is a subset of `outputTokens`. */
export interface TokenCounts {
  /** Uncached input tokens. */
  inputTokens: number
  /** Output tokens, including reasoning tokens. */
  outputTokens: number
  /** Cache-read input tokens (disjoint from `inputTokens`). */
  cacheReadTokens: number
  /** Cache-write input tokens (disjoint from `inputTokens`). */
  cacheWriteTokens: number
  /** Reasoning tokens (a subset of `outputTokens`). */
  reasoningTokens: number
  /** Billed requests / attempts. */
  requests: number
}

/** Raw usage supplied by one session event, before request counting and defaults. */
export interface RawTokenUsage {
  inputTokens?: number
  outputTokens?: number
  cacheReadTokens?: number
  cacheWriteTokens?: number
  reasoningTokens?: number
}

/**
 * One UTC-hour bucket keyed by `${hourEpochMs}|${provider}|${model}`.
 * Ledger rows are append-only: deleting a session never decrements them.
 */
export interface HourBucket extends TokenCounts {
  /** UTC hour start in epoch milliseconds. */
  hourEpochMs: number
  provider: string
  model: string
  updatedAt: number
}

/**
 * Per-session progress cursor keyed by `sessionId`.
 * `lastSeq` is the highest session event seq already accounted (-1 before the
 * first accounted usage event); `lastProvider` / `lastModel` fill route fields
 * missing from `assistant/attempt` events.
 */
export interface SessionCursor {
  sessionId: string
  lastSeq: number
  lastProvider?: string
  lastModel?: string
  updatedAt: number
}

/** Price per 1M tokens in USD. */
export interface ModelCost {
  input: number
  output: number
  cacheRead?: number
  cacheWrite?: number
  reasoning?: number
}

/** One trimmed models.dev catalog entry. */
export interface PricingModelEntry {
  providerId: string
  providerName: string
  modelId: string
  name: string
  family?: string
  /** Canonical cross-provider model id, e.g. `deepseek/deepseek-chat`. */
  canonicalModelId?: string
  /** `undefined` means unknown price; `cost.input === 0` is an explicit zero price. */
  cost?: ModelCost
}

/** Persisted trimmed catalog cache (stored in the domain global slot). */
export interface PricingCatalogCache {
  etag?: string
  fetchedAt: number
  models: PricingModelEntry[]
}

/** Match level that produced a pricing entry. */
export type MatchType = 'exact' | 'normalized' | 'canonical' | 'keyword' | 'unmatched'

/** Pricing outcome shown next to a breakdown row. */
export type PricingStatus = 'matched' | 'reference' | 'free' | 'no-price' | 'unmatched'

/** Result of matching one `(provider, model)` pair against the pricing catalog. */
export interface MatchResult {
  matchType: MatchType
  /** Matched entry; absent only for `unmatched`. */
  entry?: PricingModelEntry
  /** True when the price comes from another provider (L3 reference pricing). */
  isReferencePrice: boolean
}

export type UsageGranularity = 'hour' | 'day'

/** Parameters of the `usage.query` RPC. */
export interface UsageQueryParams {
  /** Inclusive range start (epoch milliseconds). */
  startMs: number
  /** Inclusive range end (epoch milliseconds). */
  endMs: number
  granularity: UsageGranularity
  /** Client timezone offset east of UTC in minutes (UTC+8 = 480). */
  tzOffsetMinutes: number
  provider?: string
  model?: string
}

/** One raw `(provider, model)` source contributing to a series point. */
export interface UsageSource extends TokenCounts {
  provider: string
  model: string
  totalTokens: number
  costUsd: number
  pricingStatus: PricingStatus
}

/** USD cost split by token category; `output` includes reasoning billing. */
export interface UsageCostParts {
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
}

/** One time-series point; empty periods are emitted with zero counts and cost. */
export interface UsageSeriesPoint extends TokenCounts {
  /** Start of the local hour/day period in epoch milliseconds. */
  bucketMs: number
  totalTokens: number
  costUsd: number
  /**
   * Raw provider/model sources contributing to this point (sparse: only
   * sources with recorded activity; empty points carry `[]`). New query
   * results always include this field; it never contains session details.
   */
  sources?: UsageSource[]
}

/** One aggregated `(provider, model)` breakdown row. */
export interface UsageBreakdownRow extends TokenCounts {
  provider: string
  model: string
  totalTokens: number
  costUsd: number
  matchType: MatchType
  pricingStatus: PricingStatus
  isReferencePrice: boolean
  /** Matched catalog provider id, when a match was found. */
  matchedProviderId?: string
  /** Matched catalog model id, when a match was found. */
  matchedModelId?: string
}

/** Summary totals across the filtered range. */
export interface UsageSummary extends TokenCounts {
  totalTokens: number
  costUsd: number
  /** cacheRead / (input + cacheRead + cacheWrite), 0 when no prompt tokens exist. */
  cacheHitRate: number
  /**
   * USD cost split into input/output/cacheRead/cacheWrite parts; `output`
   * includes reasoning and unknown pricing contributes 0. New query results
   * always include this field.
   */
  costParts?: UsageCostParts
}

/** Filter choices available in the queried time range (before provider/model filtering). */
export interface UsageFilterOptions {
  providers: string[]
  models: string[]
  modelsByProvider: Record<string, string[]>
}

/** Pricing catalog freshness reported with each query result. */
export interface UsagePricingMeta {
  /** Epoch milliseconds of the last successful catalog fetch, or null when none is cached. */
  fetchedAt: number | null
  modelCount: number
}

/** Result of `usage.query`. */
export interface UsageQueryResult {
  summary: UsageSummary
  series: UsageSeriesPoint[]
  breakdown: UsageBreakdownRow[]
  filters: UsageFilterOptions
  pricingMeta: UsagePricingMeta
}

/** Result of `pricing.refresh`. */
export interface PricingRefreshResult {
  ok: boolean
  modelCount: number
  fetchedAt: number
  fromCache: boolean
}

/** Result of `indexer.status`. */
export interface IndexerStatus {
  ready: boolean
  scannedSessions: number
  bucketCount: number
  lastEventAt: number | null
}

/** Authenticated Host RPC channel shared by the Host and Client halves. */
export const RPC_CHANNEL = '/ai-usage' as const

/** Host RPC endpoints exposed to the Client (channel-relative method names). */
export const RPC_METHODS = {
  usageQuery: 'usage.query',
  pricingRefresh: 'pricing.refresh',
  indexerStatus: 'indexer.status',
} as const

export type RpcMethod = (typeof RPC_METHODS)[keyof typeof RPC_METHODS]
