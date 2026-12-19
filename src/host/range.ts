/**
 * Pure Host-side resolution of `usage.query` time ranges.
 *
 * Legacy callers pass explicit `startMs` / `endMs` (optionally alongside a
 * preset). `all` is resolved against the ledger itself — from the earliest
 * recorded bucket hour to now (or the latest bucket hour when it is later
 * than now), falling back to today's local day for an empty ledger.
 * Granularity defaults to `day`, except the `24h` preset which defaults to
 * `hour`; an explicit `hour` / `day` is always respected.
 */

import type {
  HourBucket,
  UsageGranularity,
  UsageQueryInput,
  UsageRangePreset,
} from '../shared/types.ts'

export const MINUTE_MS = 60_000
export const HOUR_MS = 3_600_000
export const DAY_MS = 86_400_000

export interface ResolvedUsageRange {
  startMs: number
  endMs: number
  granularity: UsageGranularity
}

/**
 * Align an instant to the start of its local period for a fixed UTC offset.
 * @param epochMs - UTC instant in milliseconds.
 * @param offsetMs - offset east of UTC in milliseconds.
 * @param periodMs - period length (hour or day).
 * @returns the period start as a UTC epoch millisecond value.
 */
export function alignToLocalPeriod(epochMs: number, offsetMs: number, periodMs: number): number {
  return Math.floor((epochMs + offsetMs) / periodMs) * periodMs - offsetMs
}

/** Floor an instant to the start of its UTC hour bucket. */
export function floorUtcHour(epochMs: number): number {
  return Math.floor(epochMs / HOUR_MS) * HOUR_MS
}

/**
 * Default granularity for a preset: hourly for the last day, daily otherwise.
 * @param range - selected preset, if any.
 * @returns granularity used when the caller did not specify one.
 */
export function defaultGranularityFor(range: UsageRangePreset | undefined): UsageGranularity {
  return range === '24h' ? 'hour' : 'day'
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function resolveAllHistory(
  buckets: readonly HourBucket[],
  nowMs: number,
  offsetMs: number,
): { startMs: number; endMs: number } {
  let earliest: number | undefined
  let latest: number | undefined
  for (const bucket of buckets) {
    if (!isFiniteNumber(bucket.hourEpochMs)) continue
    const hour = floorUtcHour(bucket.hourEpochMs)
    if (earliest === undefined || hour < earliest) earliest = hour
    if (latest === undefined || hour > latest) latest = hour
  }
  if (earliest === undefined) {
    return {
      startMs: alignToLocalPeriod(nowMs, offsetMs, DAY_MS),
      endMs: nowMs,
    }
  }
  return {
    startMs: earliest,
    endMs: latest !== undefined && latest > nowMs ? latest : nowMs,
  }
}

/**
 * Resolve the effective query range and granularity for one `usage.query`.
 * Throws `RangeError` when the parameters cannot define a valid range.
 * @param params - raw query parameters.
 * @param buckets - current ledger buckets (used only by the `all` preset).
 * @param nowMs - reference instant for preset ranges.
 * @returns concrete inclusive bounds and the granularity to use.
 */
export function resolveUsageRange(
  params: UsageQueryInput,
  buckets: readonly HourBucket[],
  nowMs: number = Date.now(),
): ResolvedUsageRange {
  if (
    !isFiniteNumber(params.tzOffsetMinutes)
    || Math.abs(params.tzOffsetMinutes) > 14 * 60
  ) {
    throw new RangeError('usage.query tzOffsetMinutes must be a finite offset within ±14 hours')
  }
  if (!isFiniteNumber(nowMs)) {
    throw new RangeError('usage.query nowMs must be a finite number')
  }

  const granularity = params.granularity ?? defaultGranularityFor(params.range)
  if (granularity !== 'hour' && granularity !== 'day') {
    throw new RangeError(`usage.query granularity must be 'hour' or 'day'`)
  }

  const offsetMs = params.tzOffsetMinutes * MINUTE_MS
  const range = params.range

  if (range === 'all') {
    const resolved = resolveAllHistory(buckets, nowMs, offsetMs)
    return { ...resolved, granularity }
  }

  const startMs = params.startMs
  const endMs = params.endMs
  if (!isFiniteNumber(startMs) || !isFiniteNumber(endMs)) {
    if (range === 'custom') {
      throw new RangeError('usage.query custom range requires finite startMs and endMs')
    }
    throw new RangeError('usage.query requires finite startMs and endMs')
  }
  if (endMs < startMs) {
    throw new RangeError('usage.query requires endMs >= startMs')
  }
  return { startMs, endMs, granularity }
}
