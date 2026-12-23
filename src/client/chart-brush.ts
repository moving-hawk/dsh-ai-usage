/**
 * Pure helpers for the chart's two-line interval brush. A selection always
 * stores inclusive bucket indexes plus the inclusive epoch-millisecond bounds
 * sent to `usage.query`: the start of the first bucket and the last
 * millisecond of the final bucket (local calendar day for daily buckets).
 */
import type { UsageGranularity } from '../shared/types.ts'
import { formatDateInput, parseLocalDate } from './range.ts'

export interface ChartBrushSelection {
  startIndex: number
  endIndex: number
  startMs: number
  endMs: number
}

/** Horizontal pointer movement (px) before a press becomes a brush drag. */
export const BRUSH_DRAG_THRESHOLD = 6

const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS

/**
 * Inclusive end of one chart bucket. Hourly buckets last exactly one hour;
 * daily buckets end at the last millisecond of the local calendar day so DST
 * transitions and half-hour offsets resolve through the same local-date math
 * as the custom range picker.
 * @param bucketMs - start of the bucket in epoch milliseconds.
 * @param granularity - chart bucket granularity.
 * @returns inclusive end timestamp in epoch milliseconds.
 */
export function brushBucketEndMs(bucketMs: number, granularity: UsageGranularity): number {
  if (granularity === 'hour') return bucketMs + HOUR_MS - 1
  const endOfDay = parseLocalDate(formatDateInput(new Date(bucketMs)), true)
  return endOfDay ?? bucketMs + DAY_MS - 1
}

/**
 * Map a plot x coordinate (in SVG viewBox units) to the bucket slot under it,
 * clamped to the first/last slot when the pointer leaves the plot.
 * @param x - pointer x in viewBox units.
 * @param plotLeft - left edge of the first slot.
 * @param slotWidth - width of one bucket slot.
 * @param count - number of buckets.
 * @returns bucket index in `[0, count - 1]`.
 */
export function brushSlotIndexAt(
  x: number,
  plotLeft: number,
  slotWidth: number,
  count: number,
): number {
  if (count <= 0) return 0
  if (!(slotWidth > 0)) return 0
  const index = Math.floor((x - plotLeft) / slotWidth)
  return Math.max(0, Math.min(count - 1, index))
}

/**
 * Build an ordered selection between the pressed and current bucket indexes.
 * @param series - chart series providing each bucket's start timestamp.
 * @param anchorIndex - bucket where the drag started.
 * @param targetIndex - bucket currently under the pointer.
 * @param granularity - chart bucket granularity.
 * @returns normalized selection, or `null` for an empty series.
 */
export function buildBrushSelection(
  series: readonly { bucketMs: number }[],
  anchorIndex: number,
  targetIndex: number,
  granularity: UsageGranularity,
): ChartBrushSelection | null {
  if (series.length === 0) return null
  const lastIndex = series.length - 1
  const clamp = (index: number): number => Math.max(0, Math.min(lastIndex, index))
  const startIndex = clamp(Math.min(anchorIndex, targetIndex))
  const endIndex = clamp(Math.max(anchorIndex, targetIndex))
  const startPoint = series[startIndex]
  const endPoint = series[endIndex]
  if (startPoint === undefined || endPoint === undefined) return null
  return {
    startIndex,
    endIndex,
    startMs: startPoint.bucketMs,
    endMs: brushBucketEndMs(endPoint.bucketMs, granularity),
  }
}

/**
 * Re-anchor a locked selection after the outer series changes (notably the
 * `all` preset, whose bucket range can shrink after a provider/model/workdir
 * filter). The selection keeps its original timestamps and merely refreshes
 * its bucket indexes; when the start bucket no longer exists, the selection
 * can no longer be represented and is cleared safely.
 * @param series - new outer series.
 * @param selection - previously locked selection.
 * @param granularity - chart bucket granularity.
 * @returns the realigned selection (possibly with a clamped end bucket), or `null` when the start bucket is gone.
 */
export function realignBrushSelection(
  series: readonly { bucketMs: number }[],
  selection: ChartBrushSelection,
  granularity: UsageGranularity,
): ChartBrushSelection | null {
  if (series.length === 0) return null
  const startIndex = series.findIndex(point => point.bucketMs === selection.startMs)
  if (startIndex < 0) return null
  const exactEndIndex = series.findIndex(
    point => brushBucketEndMs(point.bucketMs, granularity) === selection.endMs,
  )
  if (exactEndIndex >= startIndex) {
    return {
      startIndex,
      endIndex: exactEndIndex,
      startMs: selection.startMs,
      endMs: selection.endMs,
    }
  }
  // The trailing bucket disappeared while the leading bucket remains: keep
  // the buckets that are still inside the old interval rather than dropping
  // the whole selection.
  let lastInside = -1
  for (let index = startIndex; index < series.length; index += 1) {
    const point = series[index]
    if (point === undefined) break
    if (brushBucketEndMs(point.bucketMs, granularity) <= selection.endMs) lastInside = index
    else break
  }
  if (lastInside < startIndex) return null
  const endPoint = series[lastInside]
  if (endPoint === undefined) return null
  return {
    startIndex,
    endIndex: lastInside,
    startMs: selection.startMs,
    endMs: brushBucketEndMs(endPoint.bucketMs, granularity),
  }
}
