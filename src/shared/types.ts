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
 * One UTC-hour bucket keyed by hour, provider, model, and normalized workdir
 * (the workdir dimension is omitted from the key for the uncategorized `''`
 * bucket so old ledgers keep their keys).
 * Deleting a session never decrements rows; only a same-`(turn, step)`
 * settlement replacement corrects the superseded sample in its bucket.
 */
export interface HourBucket extends TokenCounts {
  /** UTC hour start in epoch milliseconds. */
  hourEpochMs: number
  provider: string
  model: string
  /**
   * Normalized main-repository workdir. Omitted (or `''`) for usage whose
   * source session is gone or had no cwd.
   */
  workdir?: string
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
  /**
   * Newest usage settlement of one `(turn, step)` when that settlement is
   * still replaceable under DSH token-meter's replacement-slot semantics.
   * Absent when the slot is closed or when the session had no such event.
   */
  replacement?: ReplacementSlot
  /**
   * True when `replacement` reflects replacement-slot semantics for every
   * event this cursor has accounted through `lastSeq`. Cursors written by
   * older plugin versions omit it; a history scan derives their active slot
   * from the already-accounted events without recounting them.
   */
  replacementTracked?: boolean
  /** Persisted event count observed by the last complete history scan. */
  scannedEventCount?: number
  /** Persisted artifact size in bytes observed by the last complete history scan. */
  scannedSizeBytes?: number
  /**
   * Stable short fingerprint of the session's `seq=0` event. Sessions in one
   * fork tree inherit the same prefix (and therefore the same `seq=0` event),
   * so equal fingerprints identify a shared fork lineage across sessions.
   */
  seedFingerprint?: string
  /**
   * Stable fingerprints of the usage events this session has actually
   * accounted. Together with `seedFingerprint`, they identify events within
   * one fork tree so sibling/ancestor sessions never account the same event
   * twice, even when branches diverge after the fork point.
   */
  accountedEventFingerprints?: string[]
  /**
   * True once a history scan has checked this session's fork-inherited prefix
   * for events not yet accounted locally (including events below `lastSeq`
   * that were accounted from live events only). Absent on cursors created by
   * live events before their first history scan.
   */
  inheritedChecked?: boolean
  /**
   * Session header's fork-lineage flag. Used only to keep event-level
   * deduplication inside real fork trees: two unrelated root sessions whose
   * `seq=0` events happen to be identical must not affect each other.
   */
  isSeeded?: boolean
  updatedAt: number
}

/**
 * One recorded settlement that a later settlement of the same `(turn, step)`
 * may replace (mirrors token-meter v3's `last` slot). The ledger keeps the
 * bucket identity and contribution so a replacement corrects the bucket that
 * the earlier settlement was written to.
 */
export interface ReplacementSlot {
  turn: number
  step: number
  usage: RawTokenUsage
  hourEpochMs: number
  provider: string
  model: string
  workdir?: string
  /**
   * True when this slot was reconstructed from a legacy cursor by replaying
   * history with the current workdir resolver. Its recorded workdir may not
   * match the bucket that actually holds the contribution, so deductions must
   * verify the target bucket and reject ambiguous workdir candidates.
   */
  inferred?: boolean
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
  /** models.dev `release_date` as provided (usually `YYYY-MM-DD`). */
  releaseDate?: string
  /** models.dev `last_updated` as provided (usually `YYYY-MM-DD`). */
  lastUpdated?: string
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

/** Time-range presets accepted by `usage.query`. */
export type UsageRangePreset = '24h' | '7d' | '30d' | 'custom' | 'all'

/** Parameters of the `usage.query` RPC. */
export interface UsageQueryParams {
  /** Inclusive range start (epoch milliseconds). */
  startMs: number
  /** Inclusive range end (epoch milliseconds). */
  endMs: number
  granularity: UsageGranularity
  /** Client timezone offset east of UTC in minutes (UTC+8 = 480). */
  tzOffsetMinutes: number
  /**
   * Optional range preset. `'all'` tells the Host to resolve the range from
   * the ledger's earliest bucket to now and to ignore `startMs`/`endMs`.
   */
  range?: UsageRangePreset
  provider?: string
  model?: string
  /**
   * Optional normalized workdir filter. `undefined` means all workdirs;
   * `''` (or the `'__uncategorized__'` UI sentinel, normalized by the Host)
   * selects the uncategorized bucket.
   */
  workdir?: string
}

/**
 * Parameters for an "all history" query. The Host resolves the range from the
 * ledger (earliest recorded bucket to now, or today for an empty ledger) and
 * defaults `granularity` to `'day'` when omitted.
 */
export interface UsageHistoryQueryParams {
  range: 'all'
  /** Ignored for `'all'`; accepted so legacy clients may reuse their builder. */
  startMs?: number
  endMs?: number
  /** Optional explicit granularity; defaults to `'day'`. */
  granularity?: UsageGranularity
  /** Client timezone offset east of UTC in minutes (UTC+8 = 480). */
  tzOffsetMinutes: number
  provider?: string
  model?: string
  /** Same semantics as {@link UsageQueryParams.workdir}. */
  workdir?: string
}

/** Any payload accepted by `usage.query`. */
export type UsageQueryInput = UsageQueryParams | UsageHistoryQueryParams

/** One raw `(provider, model)` source contributing to a series point. */
export interface UsageSource extends TokenCounts {
  provider: string
  model: string
  /**
   * Clean standard model name matched in the catalog (same rule as breakdown
   * rows); used by the client chart to align a public model across providers.
   */
  canonicalModel?: string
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

/**
 * Standard catalog price of a matched model, in USD per 1M tokens.
 * `cacheRead` / `cacheWrite` are present only when the pricing entry quotes
 * them separately; billing falls back to `input` when absent.
 */
export interface UnitPricing {
  input: number
  output: number
  cacheRead?: number
  cacheWrite?: number
}

/** One aggregated `(provider, model)` breakdown row. */
export interface UsageBreakdownRow extends TokenCounts {
  provider: string
  model: string
  totalTokens: number
  costUsd: number
  /**
   * USD cost split into input/output/cacheRead/cacheWrite parts for this row;
   * the four parts sum to `costUsd` and all rows sum to `summary.costParts`.
   * Unknown pricing contributes all zeros. New query results always include
   * this field.
   */
  costParts?: UsageCostParts
  matchType: MatchType
  pricingStatus: PricingStatus
  isReferencePrice: boolean
  /** Matched catalog provider id, when a match was found. */
  matchedProviderId?: string
  /** Matched catalog model id, when a match was found. */
  matchedModelId?: string
  /**
   * Clean standard model name matched in the catalog: the matched entry's
   * `canonicalModelId` (or `modelId`) with any `provider/` prefix removed.
   * Used by the client to align the same public model across providers.
   */
  canonicalModel?: string
  /**
   * Greatest `updatedAt` (falling back to `hourEpochMs`) among this row's
   * buckets inside the queried range. Drives the default "recently used" order.
   */
  lastUsedAt?: number
  /**
   * Standard API unit price of the matched pricing entry (USD per 1M tokens).
   * Omitted when unmatched or when the matched entry has no cost quote.
   */
  unitPricing?: UnitPricing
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

/** Filter choices available in the queried time range (before provider/model/workdir filtering). */
export interface UsageFilterOptions {
  providers: string[]
  models: string[]
  modelsByProvider: Record<string, string[]>
  /**
   * Workdirs observed in the queried range, sorted ascending with the
   * uncategorized `''` entry last when present.
   */
  workdirs?: string[]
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

/** Parameters of the `pricing.list` RPC. */
export interface PricingListParams {
  query?: string
  limit?: number
}

/** One model in the `pricing.list` catalog view (prices in USD per 1M tokens). */
export interface PricingCatalogItem {
  provider: string
  model: string
  input: number | null
  output: number | null
  cacheRead: number | null
  cacheWrite: number | null
}

/** Result of `pricing.list`. */
export interface PricingListResult {
  /** Epoch milliseconds of the last successful catalog fetch, or null when none is cached. */
  updatedAt: number | null
  /** Total number of models in the cached pricing catalog before filtering. */
  total: number
  /** Number of models matching the active filter (query, ledger usage, or recent window). */
  matched: number
  items: PricingCatalogItem[]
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
  pricingList: 'pricing.list',
  indexerStatus: 'indexer.status',
} as const

export type RpcMethod = (typeof RPC_METHODS)[keyof typeof RPC_METHODS]
