/**
 * Small, defensive `localStorage` persistence for dashboard UI preferences.
 *
 * The search box, provider/model filters and custom date inputs are
 * deliberately not persisted. Reads and writes tolerate a missing
 * `localStorage` (SSR / Node), privacy-mode access errors, corrupt JSON, and
 * stale or invalid values: invalid fields are dropped and defaults apply.
 */
import type { UsageGranularity } from '../shared/types.ts'
import type { BreakdownGroupBy } from './breakdown-group.ts'
import type { ChartMetric } from './chart-scale.ts'
import type { QuickRange } from './range.ts'
import {
  BREAKDOWN_SORT_COLUMNS,
  type BreakdownSortState,
} from './table-order.ts'

/** Plugin-scoped preference key, versioned for future schema changes. */
export const UI_PREFS_STORAGE_KEY = 'dsh-ai-usage:ui-prefs:v1'

/** UI preferences remembered across reloads. */
export interface PersistedUiPrefs {
  /** Time-range preset shown in the filter bar. */
  preset?: QuickRange
  /** Hourly / daily chart granularity. */
  granularity?: UsageGranularity
  /** Chart metric that also drives the breakdown table's double-value columns. */
  metric?: ChartMetric
  /** Breakdown table fold mode. */
  groupBy?: BreakdownGroupBy
  /** Breakdown header sort; `null` means the default recent-first order. */
  sort?: BreakdownSortState | null
}

const RANGES: readonly QuickRange[] = ['24h', '7d', '30d', 'all', 'custom']
const GRANULARITIES: readonly UsageGranularity[] = ['hour', 'day']
const METRICS: readonly ChartMetric[] = ['tokens', 'cost']
const GROUP_BY_VALUES: readonly BreakdownGroupBy[] = ['none', 'model', 'provider']
const SORT_DIRECTIONS = ['asc', 'desc'] as const

function resolveStorage(store: Storage | null | undefined): Storage | null {
  if (store !== undefined) return store
  try {
    if (typeof globalThis === 'undefined') return null
    return (globalThis as { localStorage?: Storage }).localStorage ?? null
  } catch {
    return null
  }
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
}

function parseSort(value: unknown): BreakdownSortState | null | undefined {
  if (value === null) return null
  if (typeof value !== 'object' || value === undefined) return undefined
  const candidate = value as { column?: unknown; direction?: unknown }
  if (
    !oneOf(candidate.column, BREAKDOWN_SORT_COLUMNS)
    || !oneOf(candidate.direction, SORT_DIRECTIONS)
  ) {
    return undefined
  }
  return { column: candidate.column, direction: candidate.direction }
}

function sanitize(raw: Record<string, unknown> | null): PersistedUiPrefs {
  if (raw === null) return {}
  const prefs: PersistedUiPrefs = {}
  if (oneOf(raw.preset, RANGES)) prefs.preset = raw.preset
  // Accept the early `range` spelling as a read-only alias.
  else if (oneOf(raw.range, RANGES)) prefs.preset = raw.range
  if (oneOf(raw.granularity, GRANULARITIES)) prefs.granularity = raw.granularity
  if (oneOf(raw.metric, METRICS)) prefs.metric = raw.metric
  if (oneOf(raw.groupBy, GROUP_BY_VALUES)) prefs.groupBy = raw.groupBy
  if ('sort' in raw) {
    const sort = parseSort(raw.sort)
    if (sort !== undefined) prefs.sort = sort
  }
  return prefs
}

function rawPrefs(store: Storage | null): Record<string, unknown> | null {
  if (store === null) return null
  try {
    const raw = store.getItem(UI_PREFS_STORAGE_KEY)
    if (raw === null || raw.trim() === '') return null
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null
    return parsed as Record<string, unknown>
  } catch {
    return null
  }
}

/**
 * Load and validate persisted UI preferences.
 * @param store - optional storage override (defaults to `globalThis.localStorage`).
 * @returns validated preferences; missing/corrupt data yields `{}`.
 */
export function loadUiPrefs(
  store: Storage | null | undefined = undefined,
): PersistedUiPrefs {
  return sanitize(rawPrefs(resolveStorage(store)))
}

/**
 * Merge a preference patch into the stored object. Fields not present in the
 * patch are preserved; passing `sort: null` explicitly clears the sort.
 * Storage failures are ignored so persistence never breaks the dashboard.
 * @param patch - preference fields to remember.
 * @param store - optional storage override (defaults to `globalThis.localStorage`).
 */
export function saveUiPrefs(
  patch: PersistedUiPrefs,
  store: Storage | null | undefined = undefined,
): void {
  const target = resolveStorage(store)
  if (target === null) return
  const next = { ...loadUiPrefs(target), ...sanitize(patch as Record<string, unknown>) }
  try {
    target.setItem(UI_PREFS_STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Quota exceeded / privacy mode: preferences are best-effort.
  }
}
