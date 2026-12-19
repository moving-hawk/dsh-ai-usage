/**
 * Durable storage domain for the usage ledger and trimmed pricing cache.
 *
 * Tables: `buckets` (key `${hourEpochMs}|${provider}|${model}`) and `cursors`
 * (key `sessionId`). Global slot: the trimmed pricing catalog cache.
 */

import { z } from 'zod'
import type { DomainSpec, DomainTableSpec } from '@deepseek-ai/dsh-storage-domain'
import type { HourBucket, PricingCatalogCache, PricingModelEntry, SessionCursor } from '../shared/types.ts'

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
  cost: modelCostSchema.optional(),
}).strict()

const pricingCatalogCacheSchema: z.ZodType<PricingCatalogCache> = z.object({
  etag: z.string().optional(),
  fetchedAt: z.number(),
  models: z.array(pricingModelEntrySchema),
}).strict()

const hourBucketSchema: z.ZodType<HourBucket> = z.object({
  hourEpochMs: z.number().int().nonnegative(),
  provider: z.string(),
  model: z.string(),
  inputTokens: z.number().nonnegative(),
  outputTokens: z.number().nonnegative(),
  cacheReadTokens: z.number().nonnegative(),
  cacheWriteTokens: z.number().nonnegative(),
  reasoningTokens: z.number().nonnegative(),
  requests: z.number().nonnegative(),
  updatedAt: z.number(),
}).strict()

const sessionCursorSchema: z.ZodType<SessionCursor> = z.object({
  sessionId: z.string(),
  lastSeq: z.number().int().min(-1),
  lastProvider: z.string().optional(),
  lastModel: z.string().optional(),
  updatedAt: z.number(),
}).strict()

const bucketsTable: DomainTableSpec<string, HourBucket> = { valueSchema: hourBucketSchema }
const cursorsTable: DomainTableSpec<string, SessionCursor> = { valueSchema: sessionCursorSchema }

const EMPTY_PRICING_CACHE: PricingCatalogCache = { fetchedAt: 0, models: [] }

/** Domain declaration opened by the Host entry through `ctx.storageDomain`. */
export const aiUsageDomain = {
  name: 'ai_usage',
  version: 1,
  tables: {
    buckets: bucketsTable,
    cursors: cursorsTable,
  },
  global: {
    schema: pricingCatalogCacheSchema,
    initial: EMPTY_PRICING_CACHE,
  },
} satisfies DomainSpec
