/**
 * Range/granularity/filter aggregation over the hour-bucket ledger.
 *
 * Costs are applied at query time from the current matcher, so a catalog
 * refresh immediately re-prices historical buckets.
 */

import type {
  HourBucket,
  MatchResult,
  PricingStatus,
  PricingModelEntry,
  TokenCounts,
  UnitPricing,
  UsageBreakdownRow,
  UsageCostParts,
  UsageFilterOptions,
  UsageGranularity,
  UsagePricingMeta,
  UsageQueryInput,
  UsageQueryResult,
  UsageSeriesPoint,
  UsageSource,
  UsageSummary,
} from '../shared/types.ts'
import { calculateTokenCostBreakdown } from './calculator.ts'
import { canonicalModelNameOf, type ModelMatcher } from './matcher.ts'
import { WORKDIR_FILTER_UNCATEGORIZED, normalizeWorkdir } from '../shared/workdir.ts'
import {
  DAY_MS,
  MINUTE_MS,
  alignToLocalPeriod,
  floorUtcHour,
  resolveUsageRange,
} from './range.ts'

export { alignToLocalPeriod } from './range.ts'

const HOUR_MS = 3_600_000
/** Upper bound on emitted series points (guards huge RPC ranges). */
export const MAX_SERIES_POINTS = 20_000

function periodMsOf(granularity: UsageGranularity): number {
  return granularity === 'hour' ? HOUR_MS : DAY_MS
}

function emptyCounts(): TokenCounts {
  return {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    requests: 0,
  }
}

function totalTokensOf(counts: Pick<TokenCounts, 'inputTokens' | 'outputTokens' | 'cacheReadTokens' | 'cacheWriteTokens'>): number {
  return counts.inputTokens + counts.outputTokens + counts.cacheReadTokens + counts.cacheWriteTokens
}

/**
 * Placeholder `unknown/unknown` buckets with no tokens (including reasoning)
 * carry no filter information and are excluded from filter options.
 */
function isZeroUnknownBucket(bucket: HourBucket): boolean {
  return bucket.provider === 'unknown'
    && bucket.model === 'unknown'
    && bucket.inputTokens + bucket.outputTokens + bucket.reasoningTokens
      + bucket.cacheReadTokens + bucket.cacheWriteTokens === 0
}

function addCounts(target: TokenCounts, source: TokenCounts): void {
  target.inputTokens += source.inputTokens
  target.outputTokens += source.outputTokens
  target.cacheReadTokens += source.cacheReadTokens
  target.cacheWriteTokens += source.cacheWriteTokens
  target.reasoningTokens += source.reasoningTokens
  target.requests += source.requests
}

interface BreakdownAccumulator extends TokenCounts {
  provider: string
  model: string
  lastUsedAt: number
  canonicalModel?: string
  costUsd: number
  costParts: UsageCostParts
  matchType: UsageBreakdownRow['matchType']
  pricingStatus: UsageBreakdownRow['pricingStatus']
  isReferencePrice: boolean
  matchedProviderId?: string
  matchedModelId?: string
  unitPricing?: UnitPricing
}

interface SourceAccumulator extends TokenCounts {
  provider: string
  model: string
  canonicalModel?: string
  costUsd: number
  pricingStatus: PricingStatus
}

function matchKey(provider: string, model: string): string {
  return `${provider}\u0000${model}`
}

/** Last-use timestamp of one bucket: `updatedAt`, falling back to the hour start. */
function bucketUsedAt(bucket: HourBucket): number {
  return typeof bucket.updatedAt === 'number' && Number.isFinite(bucket.updatedAt)
    ? bucket.updatedAt
    : bucket.hourEpochMs
}

function matchedOf(entry: PricingModelEntry | undefined): { matchedProviderId?: string; matchedModelId?: string } {
  if (entry === undefined) return {}
  return { matchedProviderId: entry.providerId, matchedModelId: entry.modelId }
}

/** Normalize a catalog price the same way the calculator sanitizes counts. */
function priceAmount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

/**
 * Standard unit pricing of a matched entry, omitted for unmatched entries and
 * entries without a cost quote (mirrors the pricing status rules).
 */
function unitPricingOf(entry: PricingModelEntry | undefined): { unitPricing?: UnitPricing } {
  const cost = entry?.cost
  if (cost === undefined) return {}
  return {
    unitPricing: {
      input: priceAmount(cost.input),
      output: priceAmount(cost.output),
      ...(cost.cacheRead === undefined ? {} : { cacheRead: priceAmount(cost.cacheRead) }),
      ...(cost.cacheWrite === undefined ? {} : { cacheWrite: priceAmount(cost.cacheWrite) }),
    },
  }
}

function compareAggregatedRows(
  left: { provider: string; model: string; costUsd: number; totalTokens: number },
  right: { provider: string; model: string; costUsd: number; totalTokens: number },
): number {
  if (left.costUsd !== right.costUsd) return right.costUsd - left.costUsd
  if (left.totalTokens !== right.totalTokens) return right.totalTokens - left.totalTokens
  if (left.provider !== right.provider) return left.provider < right.provider ? -1 : 1
  return left.model < right.model ? -1 : left.model > right.model ? 1 : 0
}

/** Whether a bucket contributes anything worth listing as a point source. */
function hasSourceContribution(bucket: HourBucket, costUsd: number): boolean {
  return bucket.requests > 0
    || bucket.inputTokens !== 0
    || bucket.outputTokens !== 0
    || bucket.cacheReadTokens !== 0
    || bucket.cacheWriteTokens !== 0
    || bucket.reasoningTokens !== 0
    || costUsd !== 0
}

/**
 * Aggregate buckets into summary totals, a zero-filled time series, and a
 * provider/model breakdown.
 *
 * Granularity only controls display grouping and never changes which buckets
 * are selected: the range is the closed UTC-hour interval
 * `[floorHour(startMs), floorHour(endMs)]`, so switching between hourly and
 * daily views keeps totals and breakdown rows identical. Selected buckets are
 * then grouped by the local hour/day aligned to the client's fixed UTC offset
 * (UTC+8 = `tzOffsetMinutes: 480`), and every period from the first to the last
 * selected bucket is emitted, including empty ones with zero tokens and cost.
 * @param buckets - hour buckets from the ledger (unfiltered).
 * @param matcher - current pricing matcher.
 * @param pricingMeta - catalog freshness metadata copied into the result.
 * @param params - range/preset, granularity, timezone offset, and provider/model filters.
 * @param nowMs - reference instant used to resolve preset ranges (defaults to `Date.now()`).
 * @returns summary, series, breakdown, available filters, and pricing metadata.
 */
export function queryUsage(
  buckets: readonly HourBucket[],
  matcher: ModelMatcher,
  pricingMeta: UsagePricingMeta,
  params: UsageQueryInput,
  nowMs: number = Date.now(),
): UsageQueryResult {
  const { startMs, endMs, granularity } = resolveUsageRange(params, buckets, nowMs)

  const offsetMs = params.tzOffsetMinutes * MINUTE_MS
  const periodMs = periodMsOf(granularity)
  const rangeStartHour = floorUtcHour(startMs)
  const rangeEndHour = floorUtcHour(endMs)
  const startPeriod = alignToLocalPeriod(rangeStartHour, offsetMs, periodMs)
  const endPeriod = alignToLocalPeriod(rangeEndHour, offsetMs, periodMs)
  const periodCount = Math.floor((endPeriod - startPeriod) / periodMs) + 1
  if (periodCount > MAX_SERIES_POINTS) {
    throw new RangeError(`usage.query range spans ${periodCount} periods; narrow the range or use a coarser granularity`)
  }

  const providerFilter = params.provider === '' ? undefined : params.provider
  const modelFilter = params.model === '' ? undefined : params.model
  const workdirFilter = params.workdir === undefined
    ? undefined
    : params.workdir === WORKDIR_FILTER_UNCATEGORIZED
      ? ''
      : normalizeWorkdir(params.workdir)

  // Filter once on the closed UTC-hour range; granularity never widens or
  // narrows it. Available filter options come from every selected bucket,
  // before provider/model/workdir narrowing, so the UI can keep its dropdowns stable.
  const providerSet = new Set<string>()
  const modelSet = new Set<string>()
  const modelsByProvider = new Map<string, Set<string>>()
  const workdirSet = new Set<string>()
  const rangeBuckets: Array<{ bucket: HourBucket; period: number; workdir: string }> = []
  for (const bucket of buckets) {
    if (bucket.hourEpochMs < rangeStartHour || bucket.hourEpochMs > rangeEndHour) continue
    const period = alignToLocalPeriod(bucket.hourEpochMs, offsetMs, periodMs)
    const workdir = normalizeWorkdir(bucket.workdir)
    rangeBuckets.push({ bucket, period, workdir })
    if (isZeroUnknownBucket(bucket)) continue
    providerSet.add(bucket.provider)
    modelSet.add(bucket.model)
    workdirSet.add(workdir)
    let models = modelsByProvider.get(bucket.provider)
    if (models === undefined) {
      models = new Set<string>()
      modelsByProvider.set(bucket.provider, models)
    }
    models.add(bucket.model)
  }

  const filters: UsageFilterOptions = {
    providers: [...providerSet].sort(),
    models: [...modelSet].sort(),
    modelsByProvider: Object.fromEntries(
      [...modelsByProvider.entries()]
        .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
        .map(([provider, models]) => [provider, [...models].sort()]),
    ),
    workdirs: [...workdirSet].sort((left, right) => {
      if (left === right) return 0
      if (left === '') return 1
      if (right === '') return -1
      return left < right ? -1 : 1
    }),
  }

  const series: UsageSeriesPoint[] = []
  for (let index = 0; index < periodCount; index += 1) {
    series.push({
      bucketMs: startPeriod + index * periodMs,
      ...emptyCounts(),
      totalTokens: 0,
      costUsd: 0,
      sources: [],
    })
  }

  const breakdown = new Map<string, BreakdownAccumulator>()
  // Sparse per-point source maps, keyed by index and raw provider/model.
  const sourceMaps = new Map<number, Map<string, SourceAccumulator>>()
  const summaryCounts = emptyCounts()
  let summaryCost = 0
  const summaryCostParts: UsageCostParts = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
  const matchCache = new Map<string, MatchResult>()

  for (const { bucket, period, workdir } of rangeBuckets) {
    if (providerFilter !== undefined && bucket.provider !== providerFilter) continue
    if (modelFilter !== undefined && bucket.model !== modelFilter) continue
    if (workdirFilter !== undefined && workdir !== workdirFilter) continue

    const key = matchKey(bucket.provider, bucket.model)
    let match = matchCache.get(key)
    if (match === undefined) {
      match = matcher.match(bucket.provider, bucket.model)
      matchCache.set(key, match)
    }
    const { costUsd, pricingStatus, costParts } = calculateTokenCostBreakdown(bucket, match)

    const seriesIndex = Math.floor((period - startPeriod) / periodMs)
    const point = series[seriesIndex] as UsageSeriesPoint
    addCounts(point, bucket)
    point.costUsd += costUsd
    if (hasSourceContribution(bucket, costUsd)) {
      let sources = sourceMaps.get(seriesIndex)
      if (sources === undefined) {
        sources = new Map<string, SourceAccumulator>()
        sourceMaps.set(seriesIndex, sources)
      }
      let source = sources.get(key)
      if (source === undefined) {
        const canonicalModel = canonicalModelNameOf(match.entry)
        source = {
          provider: bucket.provider,
          model: bucket.model,
          ...(canonicalModel === undefined ? {} : { canonicalModel }),
          ...emptyCounts(),
          costUsd: 0,
          pricingStatus,
        }
        sources.set(key, source)
      }
      addCounts(source, bucket)
      source.costUsd += costUsd
    }

    let row = breakdown.get(key)
    if (row === undefined) {
      const canonicalModel = canonicalModelNameOf(match.entry)
      row = {
        provider: bucket.provider,
        model: bucket.model,
        lastUsedAt: bucketUsedAt(bucket),
        ...(canonicalModel === undefined ? {} : { canonicalModel }),
        ...emptyCounts(),
        costUsd: 0,
        costParts: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
        matchType: match.matchType,
        pricingStatus,
        isReferencePrice: match.isReferencePrice,
        ...matchedOf(match.entry),
        ...unitPricingOf(match.entry),
      }
      breakdown.set(key, row)
    }
    const usedAt = bucketUsedAt(bucket)
    if (usedAt > row.lastUsedAt) row.lastUsedAt = usedAt
    addCounts(row, bucket)
    row.costUsd += costUsd
    row.costParts.input += costParts.input
    row.costParts.output += costParts.output
    row.costParts.cacheRead += costParts.cacheRead
    row.costParts.cacheWrite += costParts.cacheWrite

    addCounts(summaryCounts, bucket)
    summaryCost += costUsd
    summaryCostParts.input += costParts.input
    summaryCostParts.output += costParts.output
    summaryCostParts.cacheRead += costParts.cacheRead
    summaryCostParts.cacheWrite += costParts.cacheWrite
  }

  for (let index = 0; index < series.length; index += 1) {
    const point = series[index] as UsageSeriesPoint
    point.totalTokens = totalTokensOf(point)
    const sources = sourceMaps.get(index)
    if (sources === undefined) {
      point.sources = []
      continue
    }
    const rows: UsageSource[] = [...sources.values()]
      .map(source => ({ ...source, totalTokens: totalTokensOf(source) }))
      .sort(compareAggregatedRows)
    point.sources = rows
  }

  const breakdownRows: UsageBreakdownRow[] = [...breakdown.values()]
    .map((row) => ({
      ...row,
      totalTokens: totalTokensOf(row),
    }))
    .sort(compareAggregatedRows)

  const promptTokens = summaryCounts.inputTokens + summaryCounts.cacheReadTokens + summaryCounts.cacheWriteTokens
  const summary: UsageSummary = {
    ...summaryCounts,
    totalTokens: totalTokensOf(summaryCounts),
    costUsd: summaryCost,
    cacheHitRate: promptTokens > 0 ? summaryCounts.cacheReadTokens / promptTokens : 0,
    costParts: summaryCostParts,
  }

  return {
    summary,
    series,
    breakdown: breakdownRows,
    filters,
    pricingMeta: { fetchedAt: pricingMeta.fetchedAt, modelCount: pricingMeta.modelCount },
  }
}
