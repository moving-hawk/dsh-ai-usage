/**
 * Durable storage domains for the usage ledger and trimmed pricing cache.
 *
 * `ai_usage` keeps the ledger tables (`buckets`, `cursors`) and, for backward
 * compatibility with existing installations, the legacy global pricing slot
 * plus an optional `pendingBatch` write-ahead log for ledger batches. Pricing
 * lives in the independent `ai_usage_pricing` domain so routine ledger writes
 * no longer rewrite the multi-megabyte catalog file.
 */

import { z } from 'zod'
import type { DomainSpec, DomainTableSpec } from '@deepseek-ai/dsh-storage-domain'
import type {
  HourBucket,
  PricingCatalogCache,
  PricingModelEntry,
  RawTokenUsage,
  ReplacementSlot,
  SessionCursor,
} from '../shared/types.ts'

const modelCostSchema = z.object({
  input: z.number(),
  output: z.number(),
  cacheRead: z.number().optional(),
  cacheWrite: z.number().optional(),
  reasoning: z.number().optional(),
}).strict()

const pricingModelEntrySchema: z.ZodType<PricingModelEntry> = z.object({
  providerId: z.string(),
  providerName: z.string(),
  modelId: z.string(),
  name: z.string(),
  family: z.string().optional(),
  canonicalModelId: z.string().optional(),
  releaseDate: z.string().optional(),
  lastUpdated: z.string().optional(),
  cost: modelCostSchema.optional(),
}).strict()

const hourBucketSchema: z.ZodType<HourBucket> = z.object({
  hourEpochMs: z.number().int().nonnegative(),
  provider: z.string(),
  model: z.string(),
  workdir: z.string().optional(),
  inputTokens: z.number().nonnegative(),
  outputTokens: z.number().nonnegative(),
  cacheReadTokens: z.number().nonnegative(),
  cacheWriteTokens: z.number().nonnegative(),
  reasoningTokens: z.number().nonnegative(),
  requests: z.number().nonnegative(),
  updatedAt: z.number(),
}).strict()

const rawTokenUsageSchema: z.ZodType<RawTokenUsage> = z.object({
  inputTokens: z.number().nonnegative().optional(),
  outputTokens: z.number().nonnegative().optional(),
  cacheReadTokens: z.number().nonnegative().optional(),
  cacheWriteTokens: z.number().nonnegative().optional(),
  reasoningTokens: z.number().nonnegative().optional(),
}).strict()

const replacementSlotSchema: z.ZodType<ReplacementSlot> = z.object({
  turn: z.number().int().nonnegative(),
  step: z.number().int().nonnegative(),
  usage: rawTokenUsageSchema,
  hourEpochMs: z.number().int().nonnegative(),
  provider: z.string(),
  model: z.string(),
  workdir: z.string().optional(),
  inferred: z.boolean().optional(),
}).strict()

const sessionCursorSchema: z.ZodType<SessionCursor> = z.object({
  sessionId: z.string(),
  lastSeq: z.number().int().min(-1),
  lastProvider: z.string().optional(),
  lastModel: z.string().optional(),
  replacement: replacementSlotSchema.optional(),
  replacementTracked: z.boolean().optional(),
  scannedEventCount: z.number().int().nonnegative().optional(),
  scannedSizeBytes: z.number().int().nonnegative().optional(),
  seedFingerprint: z.string().optional(),
  accountedEventFingerprints: z.array(z.string()).optional(),
  inheritedChecked: z.boolean().optional(),
  isSeeded: z.boolean().optional(),
  updatedAt: z.number(),
}).strict()

/** Absolute bucket/cursor rows written by one ledger batch (write-ahead log). */
export interface PendingLedgerBatch {
  buckets: HourBucket[]
  cursors: SessionCursor[]
  /** Bucket keys superseded by this batch (used by the workdir rebuild). */
  deletedBucketKeys?: string[]
}

const pendingLedgerBatchSchema: z.ZodType<PendingLedgerBatch> = z.object({
  buckets: z.array(hourBucketSchema),
  cursors: z.array(sessionCursorSchema),
  deletedBucketKeys: z.array(z.string()).optional(),
}).strict()

const pricingCatalogCacheSchema: z.ZodType<PricingCatalogCache> = z.object({
  etag: z.string().optional(),
  fetchedAt: z.number(),
  models: z.array(pricingModelEntrySchema),
}).strict()

/**
 * `ai_usage` global value: legacy pricing fields (until migrated) plus the
 * durable in-flight ledger batch log. Old files without `pendingBatch` remain
 * valid; the pricing domain uses {@link PricingCatalogCache} without the log.
 */
export interface LegacyUsageGlobal extends PricingCatalogCache {
  pendingBatch?: PendingLedgerBatch
  /**
   * Ledger layout marker. Version 2 means buckets carry the `workdir`
   * dimension; an absent marker means a pre-workdir ledger that still needs
   * the one-time session backfill.
   */
  ledgerVersion?: number
}

const legacyUsageGlobalSchema: z.ZodType<LegacyUsageGlobal> = z.object({
  etag: z.string().optional(),
  fetchedAt: z.number(),
  models: z.array(pricingModelEntrySchema),
  pendingBatch: pendingLedgerBatchSchema.optional(),
  ledgerVersion: z.number().int().nonnegative().optional(),
}).strict()

const bucketsTable: DomainTableSpec<string, HourBucket> = { valueSchema: hourBucketSchema }
const cursorsTable: DomainTableSpec<string, SessionCursor> = { valueSchema: sessionCursorSchema }

/** Empty pricing cache: the initial value and the cleared state of the legacy slot. */
export const EMPTY_PRICING_CACHE: PricingCatalogCache = { fetchedAt: 0, models: [] }

/**
 * Ledger domain declaration (name, version, buckets/cursors tables unchanged).
 * Its global slot stays declared for legacy pricing and the batch log.
 */
export const aiUsageDomain = {
  name: 'ai_usage',
  version: 1,
  tables: {
    buckets: bucketsTable,
    cursors: cursorsTable,
  },
  global: {
    schema: legacyUsageGlobalSchema,
    initial: EMPTY_PRICING_CACHE,
  },
} satisfies DomainSpec

/**
 * Independent pricing catalog domain. Only catalog refreshes write this file;
 * ledger increments never touch it.
 */
export const aiUsagePricingDomain = {
  name: 'ai_usage_pricing',
  version: 1,
  tables: {},
  global: {
    schema: pricingCatalogCacheSchema,
    initial: EMPTY_PRICING_CACHE,
  },
} satisfies DomainSpec

/** Structural view of one domain's pricing global slot used by the migration. */
export interface PricingGlobalLike {
  get(): PricingCatalogCache
  set(value: PricingCatalogCache): Promise<void>
}

/**
 * Structural view of the `ai_usage` global slot. `update` performs a
 * serialized read-modify-write; callers that share a domain use
 * {@link LegacyGlobalPort} so batch-log and pricing-cleanup writes cannot
 * overwrite each other.
 */
export interface LegacyGlobalLike {
  get(): LegacyUsageGlobal
  set(value: LegacyUsageGlobal): Promise<void>
  update?(transform: (current: LegacyUsageGlobal) => LegacyUsageGlobal): Promise<void>
}

/**
 * Serializes every mutation of one `ai_usage` global. Reads go straight to
 * the underlying domain handle; writes and read-modify-write updates run in
 * submission order, so batch-log updates and legacy pricing clears never
 * clobber one another.
 */
export class LegacyGlobalPort implements LegacyGlobalLike {
  private readonly raw: LegacyGlobalLike
  private chain: Promise<void> = Promise.resolve()

  constructor(raw: LegacyGlobalLike) {
    this.raw = raw
  }

  get(): LegacyUsageGlobal {
    return this.raw.get()
  }

  set(value: LegacyUsageGlobal): Promise<void> {
    return this.enqueue(() => this.raw.set(value))
  }

  update(transform: (current: LegacyUsageGlobal) => LegacyUsageGlobal): Promise<void> {
    return this.enqueue(async () => {
      const current = this.raw.get()
      const next = transform(current)
      if (next !== current) await this.raw.set(next)
    })
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.chain.then(task, task)
    this.chain = run.then(() => undefined, () => undefined)
    return run
  }
}

/** Whether a cache value carries pricing data worth preserving. */
export function hasPricingCacheData(cache: PricingCatalogCache): boolean {
  return cache.models.length > 0 || cache.fetchedAt > 0 || cache.etag !== undefined
}

/**
 * Strip non-pricing fields (notably `pendingBatch`) and clone pricing data for
 * the independent pricing domain.
 * @param cache - legacy global or pricing cache value.
 * @returns a plain pricing cache with `models` deep-cloned.
 */
export function pricingFieldsOf(cache: PricingCatalogCache): PricingCatalogCache {
  return {
    ...(cache.etag === undefined ? {} : { etag: cache.etag }),
    fetchedAt: cache.fetchedAt,
    models: structuredClone(cache.models),
  }
}

/**
 * Cleared pricing fields that preserve any pending ledger batch log.
 * @param current - current legacy global value.
 * @returns empty pricing with the same optional `pendingBatch`.
 */
export function clearedLegacyPricing(current: LegacyUsageGlobal): LegacyUsageGlobal {
  return {
    fetchedAt: 0,
    models: [],
    ...(current.pendingBatch === undefined ? {} : { pendingBatch: structuredClone(current.pendingBatch) }),
    ...(current.ledgerVersion === undefined ? {} : { ledgerVersion: current.ledgerVersion }),
  }
}

/**
 * Current legacy global with the pending batch log removed, preserving pricing
 * fields and the ledger schema marker.
 * @param current - current legacy global value.
 * @returns a copy without `pendingBatch`.
 */
export function clearedLegacyPendingBatch(current: LegacyUsageGlobal): LegacyUsageGlobal {
  return {
    ...(current.etag === undefined ? {} : { etag: current.etag }),
    fetchedAt: current.fetchedAt,
    models: current.models,
    ...(current.ledgerVersion === undefined ? {} : { ledgerVersion: current.ledgerVersion }),
  }
}

export interface LegacyPricingMigrationResult {
  /** True when the legacy slot still holds pricing data that needs another attempt. */
  pending: boolean
  /** True when this attempt copied legacy pricing into `ai_usage_pricing`. */
  migrated: boolean
  /** True when this attempt cleared the legacy pricing slot. */
  cleared: boolean
  /** First failure of this attempt, if any. */
  error?: unknown
}

/**
 * Move the legacy `ai_usage` global pricing cache into `ai_usage_pricing`.
 *
 * The new domain is written and durably awaited first; the legacy global is
 * cleared to {@link EMPTY_PRICING_CACHE} only after that succeeds. A failed
 * copy leaves the legacy cache untouched and retryable; a failed clear leaves
 * the copy in the new domain, so retrying clears the legacy slot without
 * overwriting the new catalog. Only global handles are touched — ledger
 * buckets and cursors are never modified or deleted.
 * @param legacy - legacy `ai_usage` global handle.
 * @param pricing - new `ai_usage_pricing` global handle.
 * @returns what happened, and whether another attempt is still needed.
 */
export async function migrateLegacyPricing(
  legacy: LegacyGlobalLike,
  pricing: PricingGlobalLike,
): Promise<LegacyPricingMigrationResult> {
  const legacyCache = legacy.get()
  if (!hasPricingCacheData(legacyCache)) {
    return { pending: false, migrated: false, cleared: false }
  }

  let migrated = false
  if (!hasPricingCacheData(pricing.get())) {
    try {
      // Only pricing fields cross into the pricing domain, never pendingBatch.
      await pricing.set(pricingFieldsOf(legacyCache))
      migrated = true
    } catch (error) {
      return { pending: true, migrated: false, cleared: false, error }
    }
  }

  try {
    if (legacy.update !== undefined) {
      await legacy.update(current => hasPricingCacheData(current) ? clearedLegacyPricing(current) : current)
    } else {
      const current = legacy.get()
      if (hasPricingCacheData(current)) await legacy.set(clearedLegacyPricing(current))
    }
  } catch (error) {
    return { pending: true, migrated, cleared: false, error }
  }
  return { pending: false, migrated, cleared: true }
}
