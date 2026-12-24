/**
 * Append-only usage ledger: UTC-hour buckets plus per-session cursors.
 *
 * The ledger is the Host's independent record of token consumption. It never
 * removes or decrements rows when a session disappears; `(sessionId, seq)`
 * idempotency lives in the persisted cursor (`lastSeq`).
 */

import { createHash } from 'node:crypto'
import type { HourBucket, RawTokenUsage, ReplacementSlot, SessionCursor } from '../shared/types.ts'
import { normalizeWorkdir } from '../shared/workdir.ts'
import type {
  LegacyGlobalLike,
  LegacyUsageGlobal,
  PendingLedgerBatch,
} from './domain.ts'
import { clearedLegacyPendingBatch } from './domain.ts'

export type { PendingLedgerBatch } from './domain.ts'

export const HOUR_MS = 3_600_000
/** Provider/model placeholder used when neither the event nor the cursor knows the route. */
export const UNKNOWN_PROVIDER = 'unknown'
export const UNKNOWN_MODEL = 'unknown'
/** Current ledger layout version (`2` adds the workdir bucket dimension). */
export const LEDGER_SCHEMA_VERSION = 2

/**
 * Deterministic bucket key. Uncategorized buckets keep the legacy
 * `${hourEpochMs}|${provider}|${model}` key; categorized buckets append
 * `\0${workdir}` so old ledger rows stay readable and overwritable in place.
 */
export function hourBucketKey(
  hourEpochMs: number,
  provider: string,
  model: string,
  workdir?: string,
): string {
  const normalized = normalizeWorkdir(workdir)
  const base = `${hourEpochMs}|${provider}|${model}`
  return normalized === '' ? base : `${base}\u0000${normalized}`
}

export interface LedgerSnapshot {
  buckets: HourBucket[]
  cursors: SessionCursor[]
}

/** Persistence seam for the ledger. */
export interface LedgerStore {
  load(): Promise<LedgerSnapshot>
  putBucket(bucket: HourBucket): Promise<void>
  putCursor(cursor: SessionCursor): Promise<void>
  /** Remove one bucket row by its canonical {@link hourBucketKey}. */
  deleteBucket?(key: string): Promise<void>
  /**
   * Ledger layout marker stored outside the tables. Implementations that omit
   * it are treated as already current (tests and in-memory stores).
   */
  getSchemaVersion?(): number | undefined
  setSchemaVersion?(version: number): Promise<void>
  /** Durable in-flight batch log (rows are absolute snapshots). */
  readPendingBatch?(): PendingLedgerBatch | undefined
  /** Persist the batch log before writing any of its rows. */
  putPendingBatch?(batch: PendingLedgerBatch): Promise<void>
  /** Clear the batch log after every row in it is durable. */
  clearPendingBatch?(): Promise<void>
}

function cloneBucket(bucket: HourBucket): HourBucket {
  return { ...bucket }
}

function cloneCursor(cursor: SessionCursor): SessionCursor {
  return {
    ...cursor,
    ...(cursor.replacement === undefined
      ? {}
      : { replacement: { ...cursor.replacement, usage: { ...cursor.replacement.usage } } }),
    ...(cursor.accountedEventFingerprints === undefined
      ? {}
      : { accountedEventFingerprints: [...cursor.accountedEventFingerprints] }),
  }
}

function clonePendingBatch(batch: PendingLedgerBatch): PendingLedgerBatch {
  return {
    buckets: batch.buckets.map(cloneBucket),
    cursors: batch.cursors.map(cloneCursor),
    ...(batch.deletedBucketKeys === undefined
      ? {}
      : { deletedBucketKeys: [...batch.deletedBucketKeys] }),
  }
}

/**
 * Recover an unfinished batch from the store's write-ahead log idempotently:
 * upsert every absolute row snapshot (buckets, then cursors), then clear the
 * log. A failure leaves the log in place so the next call retries from the
 * same snapshot; recovery never touches pricing fields.
 * @param store - ledger store whose pending log should be applied.
 * @returns true when a pending batch was found and recovered.
 */
export async function recoverPendingBatch(store: LedgerStore): Promise<boolean> {
  if (typeof store.readPendingBatch !== 'function') return false
  const pending = store.readPendingBatch()
  if (pending === undefined) return false
  for (const bucket of pending.buckets) await store.putBucket(cloneBucket(bucket))
  for (const cursor of pending.cursors) await store.putCursor(cloneCursor(cursor))
  if (typeof store.deleteBucket === 'function') {
    for (const key of pending.deletedBucketKeys ?? []) await store.deleteBucket(key)
  }
  if (typeof store.clearPendingBatch !== 'function') {
    throw new Error('ledger store cannot clear a pending batch log')
  }
  await store.clearPendingBatch()
  return true
}

/** In-memory store used by tests and as a safe default. */
export class MemoryLedgerStore implements LedgerStore {
  private readonly buckets = new Map<string, HourBucket>()
  private readonly cursors = new Map<string, SessionCursor>()
  private pendingBatch: PendingLedgerBatch | undefined
  private schemaVersion: number

  /**
   * @param schemaVersion - initial ledger layout marker; defaults to current.
   *   Pass `1` to simulate a pre-workdir ledger in tests.
   */
  constructor(schemaVersion: number = LEDGER_SCHEMA_VERSION) {
    this.schemaVersion = schemaVersion
  }

  async load(): Promise<LedgerSnapshot> {
    return {
      buckets: [...this.buckets.values()].map(cloneBucket),
      cursors: [...this.cursors.values()].map(cloneCursor),
    }
  }

  async putBucket(bucket: HourBucket): Promise<void> {
    this.buckets.set(
      hourBucketKey(bucket.hourEpochMs, bucket.provider, bucket.model, bucket.workdir),
      cloneBucket(bucket),
    )
  }

  async putCursor(cursor: SessionCursor): Promise<void> {
    this.cursors.set(cursor.sessionId, cloneCursor(cursor))
  }

  async deleteBucket(key: string): Promise<void> {
    this.buckets.delete(key)
  }

  getSchemaVersion(): number | undefined {
    return this.schemaVersion
  }

  async setSchemaVersion(version: number): Promise<void> {
    this.schemaVersion = version
  }

  readPendingBatch(): PendingLedgerBatch | undefined {
    return this.pendingBatch === undefined ? undefined : clonePendingBatch(this.pendingBatch)
  }

  async putPendingBatch(batch: PendingLedgerBatch): Promise<void> {
    this.pendingBatch = clonePendingBatch(batch)
  }

  async clearPendingBatch(): Promise<void> {
    this.pendingBatch = undefined
  }
}

/** Structural view of one `ctx.storageDomain` table used by the ledger. */
export interface LedgerTable<V> {
  entries(): IterableIterator<[string, V]>
  put(key: string, value: V): Promise<void>
  delete?(key: string): Promise<boolean>
}

export interface LedgerDomainTables {
  buckets: LedgerTable<HourBucket>
  cursors: LedgerTable<SessionCursor>
  global: LegacyGlobalLike
}

/**
 * Ledger store over the `ai_usage` storage domain. Reads come from the domain's
 * authoritative in-memory tables; writes resolve after backend durability.
 */
export class StorageDomainLedgerStore implements LedgerStore {
  private readonly tables: LedgerDomainTables

  constructor(tables: LedgerDomainTables) {
    this.tables = tables
  }

  async load(): Promise<LedgerSnapshot> {
    const buckets: HourBucket[] = []
    for (const [, value] of this.tables.buckets.entries()) {
      buckets.push({ ...value })
    }
    const cursors: SessionCursor[] = []
    for (const [, value] of this.tables.cursors.entries()) {
      cursors.push(cloneCursor(value))
    }
    return { buckets, cursors }
  }

  async putBucket(bucket: HourBucket): Promise<void> {
    await this.tables.buckets.put(
      hourBucketKey(bucket.hourEpochMs, bucket.provider, bucket.model, bucket.workdir),
      bucket,
    )
  }

  async putCursor(cursor: SessionCursor): Promise<void> {
    await this.tables.cursors.put(cursor.sessionId, cursor)
  }

  async deleteBucket(key: string): Promise<void> {
    await this.tables.buckets.delete?.(key)
  }

  getSchemaVersion(): number | undefined {
    return this.tables.global.get().ledgerVersion
  }

  async setSchemaVersion(version: number): Promise<void> {
    await this.updateGlobal(current => ({ ...current, ledgerVersion: version }))
  }

  readPendingBatch(): PendingLedgerBatch | undefined {
    const pending = this.tables.global.get().pendingBatch
    return pending === undefined ? undefined : clonePendingBatch(pending)
  }

  async putPendingBatch(batch: PendingLedgerBatch): Promise<void> {
    const snapshot = clonePendingBatch(batch)
    await this.updateGlobal(current => ({ ...current, pendingBatch: snapshot }))
  }

  async clearPendingBatch(): Promise<void> {
    await this.updateGlobal((current) => {
      if (current.pendingBatch === undefined) return current
      return clearedLegacyPendingBatch(current)
    })
  }

  private async updateGlobal(transform: (current: LegacyUsageGlobal) => LegacyUsageGlobal): Promise<void> {
    if (this.tables.global.update !== undefined) {
      await this.tables.global.update(transform)
      return
    }
    const current = this.tables.global.get()
    const next = transform(current)
    if (next !== current) await this.tables.global.set(next)
  }
}

/** One usage-bearing session event handed to {@link UsageLedger.recordEvent}. */
export interface UsageLedgerEvent {
  sessionId: string
  seq: number
  /** Event timestamp in epoch milliseconds (selects the UTC-hour bucket). */
  time: number
  provider?: string
  model?: string
  /** Step coordinate; with `step`, the event participates in a replacement slot. */
  turn?: number
  step?: number
  /**
   * Whether this settlement closes its replacement slot (an
   * `assistant/attempt` whose stream reached a `finish` chunk). Ignored
   * without a valid `turn`/`step`.
   */
  closesReplacement?: boolean
  /**
   * Normalized/resolved session workdir. Omitted or blank means uncategorized
   * (`''`), which is stored as a bucket without a `workdir` field.
   */
  workdir?: string
  /** Raw session event type (`assistant/message` / `assistant/attempt`). */
  eventType?: string
  /** `seq=0` tree fingerprint of the owning session, when known. */
  seedFingerprint?: string
  /** Session header's fork-lineage flag, when known. */
  isSeeded?: boolean
  /**
   * Allow this event to be accounted even when its seq is at or below the
   * cursor's `lastSeq`. Used only while checking a fork's inherited prefix for
   * events whose accounting happened live but whose prefix was never checked.
   */
  allowBelowLastSeq?: boolean
  /**
   * Advance the cursor and route without accounting usage. Used when an
   * inherited event is known to be covered by a legacy ancestor cursor whose
   * per-event fingerprint is unavailable.
   */
  skipAccounting?: boolean
  /**
   * Replay this event in a temporary route/replacement context isolated from
   * the cursor's newer live context. Used only for an older inherited prefix.
   */
  isolatedPrefix?: boolean
  usage: RawTokenUsage
}

/** Persisted-artifact watermark observed by one complete session scan. */
export interface SessionScanWatermark {
  eventCount?: number
  sizeBytes?: number
}

/** Fork-identity metadata observed by a complete session scan. */
export interface SessionIdentityMetadata {
  /** Stable fingerprint of the `seq=0` event, when present. */
  seedFingerprint?: string
  /** Event fingerprints already accounted by this session (union). */
  accountedEventFingerprints?: readonly string[]
  /** Whether the first scan has checked this session's inherited prefix. */
  inheritedChecked?: boolean
  /** Session header's fork-lineage flag. */
  isSeeded?: boolean
}

/** Transient route/replacement context for replaying an older inherited prefix. */
interface PrefixReplayState {
  provider?: string
  model?: string
  replacement?: ReplacementSlot
}

export interface RecordEventResult {
  /** False when the event was already accounted (or invalid) and nothing changed. */
  recorded: boolean
  /** True when another session in the same fork tree already accounted this event. */
  duplicate?: boolean
  bucketKey?: string
  bucket?: HourBucket
  cursor?: SessionCursor
}

export interface UsageLedgerOptions {
  /** Clock override for tests; defaults to Date.now. */
  now?: () => number
  /** Receives background persistence failures. */
  onError?: (error: unknown) => void
  /** Delay before retrying a failed background drain, in milliseconds. */
  retryDelayMs?: number
  /** Recover an unfinished batch log during {@link UsageLedger.create}; defaults to true. */
  recoverPendingBatch?: boolean
}

/** Default delay between background drain retries after a storage failure. */
export const DEFAULT_RETRY_DELAY_MS = 1_000

function cleanLabel(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed === '' ? undefined : trimmed
}

function nonNegative(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0
  return value
}

function sanitizedUsage(usage: RawTokenUsage): Required<RawTokenUsage> {
  return {
    inputTokens: nonNegative(usage.inputTokens),
    outputTokens: nonNegative(usage.outputTokens),
    cacheReadTokens: nonNegative(usage.cacheReadTokens),
    cacheWriteTokens: nonNegative(usage.cacheWriteTokens),
    reasoningTokens: nonNegative(usage.reasoningTokens),
  }
}

/** Raw fields that identify one usage settlement inside a fork tree. */
export interface UsageEventFingerprintInput {
  seq: number
  time: number
  type: string
  turn?: number
  step?: number
  usage: RawTokenUsage
  /** Whether the event closes its replacement slot (an attempt that reached `finish`). */
  finish?: boolean
  /** Explicit event route (assistant/message source), when present. */
  provider?: string
  model?: string
}

/**
 * Stable short fingerprint of one usage event. Fork-inherited events are
 * copied verbatim, so equal fingerprints identify the same event across
 * sessions in one tree; branch-local events with different content (even at
 * the same seq) stay distinct. Combine with the session's `seedFingerprint`.
 * @param input - event identity fields.
 * @returns the first 16 hex characters of the SHA-256 digest.
 */
export function usageEventFingerprint(input: UsageEventFingerprintInput): string {
  const usage = sanitizedUsage(input.usage)
  const payload = JSON.stringify([
    Number.isFinite(input.seq) ? input.seq : null,
    Number.isFinite(input.time) ? input.time : null,
    input.type,
    cleanLabel(input.provider) ?? null,
    cleanLabel(input.model) ?? null,
    input.turn ?? null,
    input.step ?? null,
    usage.inputTokens,
    usage.outputTokens,
    usage.cacheReadTokens,
    usage.cacheWriteTokens,
    usage.reasoningTokens,
    input.finish === true,
  ])
  return createHash('sha256').update(payload).digest('hex').slice(0, 16)
}

/** `undefined` unless both coordinates are valid non-negative integers. */
function replacementCoords(turn: unknown, step: unknown): { turn: number; step: number } | undefined {
  if (typeof turn !== 'number' || !Number.isInteger(turn) || turn < 0) return undefined
  if (typeof step !== 'number' || !Number.isInteger(step) || step < 0) return undefined
  return { turn, step }
}

/** Subtract one recorded settlement from a bucket (replacement semantics). */
function removeUsage(bucket: HourBucket, usage: RawTokenUsage): HourBucket {
  return {
    ...bucket,
    inputTokens: Math.max(0, bucket.inputTokens - nonNegative(usage.inputTokens)),
    outputTokens: Math.max(0, bucket.outputTokens - nonNegative(usage.outputTokens)),
    cacheReadTokens: Math.max(0, bucket.cacheReadTokens - nonNegative(usage.cacheReadTokens)),
    cacheWriteTokens: Math.max(0, bucket.cacheWriteTokens - nonNegative(usage.cacheWriteTokens)),
    reasoningTokens: Math.max(0, bucket.reasoningTokens - nonNegative(usage.reasoningTokens)),
    requests: Math.max(0, bucket.requests - 1),
  }
}

/**
 * Whether a bucket can fully contain one settlement's contribution. A bucket
 * with a single request must match every token count exactly; with several
 * requests it only has to be at least as large as the contribution.
 */
function bucketCanContainUsage(bucket: HourBucket, usage: RawTokenUsage): boolean {
  const expected = sanitizedUsage(usage)
  if (
    bucket.requests < 1
    || bucket.inputTokens < expected.inputTokens
    || bucket.outputTokens < expected.outputTokens
    || bucket.cacheReadTokens < expected.cacheReadTokens
    || bucket.cacheWriteTokens < expected.cacheWriteTokens
    || bucket.reasoningTokens < expected.reasoningTokens
  ) {
    return false
  }
  if (bucket.requests !== 1) return true
  return bucket.inputTokens === expected.inputTokens
    && bucket.outputTokens === expected.outputTokens
    && bucket.cacheReadTokens === expected.cacheReadTokens
    && bucket.cacheWriteTokens === expected.cacheWriteTokens
    && bucket.reasoningTokens === expected.reasoningTokens
}

/**
 * Whether `previous` may be subtracted from the bucket at `key`.
 *
 * An inferred slot was rebuilt from history with the current workdir
 * resolver, which may no longer resolve the same workdir as when the sample
 * was recorded. Require the target bucket to contain the contribution and to
 * be the only bucket at that hour and route able to do so; otherwise a
 * deleted or unrelated session's bucket could be deducted.
 */
function canSubtractReplacement(
  buckets: ReadonlyMap<string, HourBucket>,
  key: string,
  previous: ReplacementSlot,
): boolean {
  const target = buckets.get(key)
  if (target === undefined || !bucketCanContainUsage(target, previous.usage)) return false
  if (previous.inferred !== true) return true
  let candidates = 0
  for (const bucket of buckets.values()) {
    if (
      bucket.hourEpochMs !== previous.hourEpochMs
      || bucket.provider !== previous.provider
      || bucket.model !== previous.model
      || !bucketCanContainUsage(bucket, previous.usage)
    ) {
      continue
    }
    candidates += 1
    if (candidates > 1) return false
  }
  return candidates === 1
}

function scanWatermarkValue(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return undefined
  return Math.floor(value)
}

function sameStringArray(
  left: readonly string[] | undefined,
  right: readonly string[] | undefined,
): boolean {
  if (left === right) return true
  if (left === undefined || right === undefined) return false
  if (left.length !== right.length) return false
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false
  }
  return true
}

function mergeFingerprints(
  existing: readonly string[] | undefined,
  added: readonly string[] | undefined,
): string[] | undefined {
  if (existing === undefined && added === undefined) return undefined
  const result = [...(existing ?? [])]
  for (const fingerprint of added ?? []) {
    if (!result.includes(fingerprint)) result.push(fingerprint)
  }
  return result
}

function tokenTotal(bucket: Pick<HourBucket, 'inputTokens' | 'outputTokens' | 'cacheReadTokens' | 'cacheWriteTokens'>): number {
  return bucket.inputTokens + bucket.outputTokens + bucket.cacheReadTokens + bucket.cacheWriteTokens
}

/**
 * In-memory authoritative ledger with a coalescing durable write queue.
 *
 * Memory is updated synchronously inside {@link recordEvent} so back-to-back
 * calls for one session observe each other's cursors; the returned promise
 * settles after the dirty state it contributed to has been drained.
 *
 * Dirty buckets and cursors are coalesced by key and drained serially: one
 * drain snapshots the latest dirty values, writes every bucket first and every
 * cursor second, and loops if new dirt arrived meanwhile. Storing pricing in a
 * separate domain keeps each ledger write small; coalescing keeps bursts of
 * events from turning into one whole-file write per event. Failed writes stay
 * dirty and are retried, so no accepted event is silently dropped.
 */
export class UsageLedger {
  private readonly store: LedgerStore
  private buckets = new Map<string, HourBucket>()
  private cursors = new Map<string, SessionCursor>()
  private readonly dirtyBuckets = new Map<string, HourBucket>()
  private readonly dirtyCursors = new Map<string, SessionCursor>()
  private readonly clock: () => number
  private readonly onError: ((error: unknown) => void) | undefined
  private readonly retryDelayMs: number
  private backfilling = false
  private workdirBackfillPending = false
  /** Staging ledger built by a workdir backfill; readable rows stay on `buckets`/`cursors` until commit. */
  private backfillBuckets: Map<string, HourBucket> | undefined
  private backfillCursors: Map<string, SessionCursor> | undefined
  private backfillBaseline: Map<string, HourBucket> | undefined
  private backfillCursorSnapshot: Map<string, number> | undefined
  private backfillDeducted: Map<string, HourBucket> | undefined
  /** Sessions present in the workdir backfill scan; old cursors for others remain authoritative. */
  private backfillListedSessions: Set<string> | undefined
  /** Isolated route/replacement state for older inherited prefix replay per session. */
  private readonly prefixReplays = new Map<string, PrefixReplayState>()
  private previousBucketKeys = new Set<string>()
  private activeBatch: {
    batch: PendingLedgerBatch
    bucketIndex: number
    cursorIndex: number
  } | undefined
  private activeDrain: Promise<void> | undefined
  private retryTimer: ReturnType<typeof setTimeout> | undefined
  private scheduled = false
  private waiters: Array<{ resolve: () => void; reject: (error: unknown) => void }> = []
  private disposed = false
  private lastErrorMessage: string | undefined

  constructor(
    store: LedgerStore,
    options: UsageLedgerOptions = {},
  ) {
    this.store = store
    this.clock = options.now ?? (() => Date.now())
    this.onError = options.onError
    this.retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS
  }

  /**
   * Create a ledger and load its persisted buckets and cursors.
   * @param store - persistence backend.
   * @param options - clock and error sink.
   * @returns a ready ledger.
   */
  static async create(store: LedgerStore, options: UsageLedgerOptions = {}): Promise<UsageLedger> {
    const ledger = new UsageLedger(store, options)
    if (options.recoverPendingBatch !== false) {
      await recoverPendingBatch(store)
    }
    await ledger.load()
    if (typeof store.getSchemaVersion === 'function' && typeof store.setSchemaVersion === 'function') {
      const version = store.getSchemaVersion()
      if (version === undefined || version < LEDGER_SCHEMA_VERSION) {
        if (ledger.buckets.size === 0) {
          // Nothing historical to rebuild: stamp the new layout immediately so
          // later workdir-aware buckets are never mistaken for a legacy ledger.
          await store.setSchemaVersion(LEDGER_SCHEMA_VERSION)
        } else {
          ledger.workdirBackfillPending = true
        }
      }
    }
    return ledger
  }

  /** Load/reload buckets and cursors from the store, replacing memory. */
  async load(): Promise<void> {
    const snapshot = await this.store.load()
    this.backfilling = false
    this.backfillBuckets = undefined
    this.backfillCursors = undefined
    this.backfillBaseline = undefined
    this.backfillCursorSnapshot = undefined
    this.backfillDeducted = undefined
    this.backfillListedSessions = undefined
    this.prefixReplays.clear()
    this.previousBucketKeys.clear()
    this.dirtyBuckets.clear()
    this.dirtyCursors.clear()
    this.buckets = new Map()
    this.cursors = new Map()
    for (const bucket of snapshot.buckets) {
      this.buckets.set(
        hourBucketKey(bucket.hourEpochMs, bucket.provider, bucket.model, bucket.workdir),
        cloneBucket(bucket),
      )
    }
    for (const cursor of snapshot.cursors) {
      this.cursors.set(cursor.sessionId, cloneCursor(cursor))
    }
  }

  /** Number of hour buckets currently held. */
  get bucketCount(): number {
    return this.buckets.size
  }

  /** Last persistence error message, if any. */
  get lastError(): string | undefined {
    return this.lastErrorMessage
  }

  /** True when a legacy ledger still needs its one-time workdir backfill. */
  get needsWorkdirBackfill(): boolean {
    return this.workdirBackfillPending
  }

  /** True while a backfill scan is accumulating in-memory without persistence. */
  get isBackfilling(): boolean {
    return this.backfilling
  }

  /** Defensive copy of all buckets (used by query and tests). */
  listBuckets(): HourBucket[] {
    return [...this.buckets.values()].map(cloneBucket)
  }

  /** Copy of one session cursor, if known. */
  getCursor(sessionId: string): SessionCursor | undefined {
    const cursor = this.cursors.get(sessionId)
    return cursor === undefined ? undefined : cloneCursor(cursor)
  }

  /** Copy of one bucket by key (workdir omitted/blank selects uncategorized). */
  getBucket(
    hourEpochMs: number,
    provider: string,
    model: string,
    workdir?: string,
  ): HourBucket | undefined {
    const bucket = this.buckets.get(hourBucketKey(hourEpochMs, provider, model, workdir))
    return bucket === undefined ? undefined : cloneBucket(bucket)
  }

  /**
   * Start an isolated replay of an older inherited prefix. Its route and
   * replacement slot are transient and never read from or written to the
   * session cursor's newer live context.
   */
  beginIsolatedPrefixReplay(sessionId: string): void {
    const id = cleanLabel(sessionId)
    if (id !== undefined) this.prefixReplays.set(id, {})
  }

  /** Discard the temporary isolated prefix context after a scan pass. */
  endIsolatedPrefixReplay(sessionId: string): void {
    const id = cleanLabel(sessionId)
    if (id !== undefined) this.prefixReplays.delete(id)
  }

  private ensurePrefixReplayState(sessionId: string): PrefixReplayState {
    let state = this.prefixReplays.get(sessionId)
    if (state === undefined) {
      state = {}
      this.prefixReplays.set(sessionId, state)
    }
    return state
  }

  /** Number of dirty bucket/cursor keys waiting for persistence. */
  get pendingWrites(): number {
    const active = this.activeBatch
    const activeRemaining = active === undefined
      ? 0
      : Math.max(
        1,
        (active.batch.buckets.length - active.bucketIndex) + (active.batch.cursors.length - active.cursorIndex),
      )
    return activeRemaining + this.dirtyBuckets.size + this.dirtyCursors.size
  }

  /**
   * Record one usage event. Events whose seq was already accounted for are
   * ignored, making history scans and real-time delivery idempotent.
   *
 * Missing provider/model fall back to the session cursor's `lastProvider` /
 * `lastModel`, then to `unknown`. Rows otherwise only accumulate; the sole
 * correcting write replaces the sample of an earlier same-`(turn, step)`
 * settlement, matching token-meter v3.
   * @param event - usage event with session id, seq, time, and route.
   * @returns whether the event was newly recorded, plus the updated rows.
   */
  recordEvent(event: UsageLedgerEvent): Promise<RecordEventResult> {
    if (this.disposed) return Promise.reject(new Error('usage ledger is disposed'))
    const sessionId = cleanLabel(event.sessionId)
    if (sessionId === undefined) return Promise.resolve({ recorded: false })
    if (!Number.isFinite(event.seq) || event.seq < 0) return Promise.resolve({ recorded: false })

    // During a workdir backfill the rebuilt state accumulates in staging maps;
    // the formal maps keep serving reads (queries) until the commit swaps them.
    const buckets = this.backfillBuckets ?? this.buckets
    const cursors = this.backfillCursors ?? this.cursors
    const cursor = cursors.get(sessionId)
    const eventProvider = cleanLabel(event.provider)
    const eventModel = cleanLabel(event.model)
    const olderCursor = cursor !== undefined && event.seq < cursor.lastSeq ? cursor : undefined
    const isolatedPrefix = event.isolatedPrefix === true && olderCursor !== undefined
    const prefixState = isolatedPrefix ? this.ensurePrefixReplayState(sessionId) : undefined
    const provider = eventProvider
      ?? (prefixState === undefined ? cursor?.lastProvider : prefixState.provider)
      ?? UNKNOWN_PROVIDER
    const model = eventModel
      ?? (prefixState === undefined ? cursor?.lastModel : prefixState.model)
      ?? UNKNOWN_MODEL
    // Record explicit route fields into the isolated prefix context before any
    // early return so later prefix events inherit the correct historical route.
    if (prefixState !== undefined) {
      if (eventProvider !== undefined) prefixState.provider = eventProvider
      if (eventModel !== undefined) prefixState.model = eventModel
    }
    const nextProvider = olderCursor === undefined ? provider : olderCursor.lastProvider
    const nextModel = olderCursor === undefined ? model : olderCursor.lastModel
    const now = this.clock()
    const usage = sanitizedUsage(event.usage ?? {})
    const eventFingerprint = typeof event.eventType === 'string' && event.eventType !== ''
      ? usageEventFingerprint({
          seq: event.seq,
          time: event.time,
          type: event.eventType,
          ...(event.turn === undefined ? {} : { turn: event.turn }),
          ...(event.step === undefined ? {} : { step: event.step }),
          usage,
          finish: event.closesReplacement === true,
          ...(eventProvider === undefined ? {} : { provider: eventProvider }),
          ...(eventModel === undefined ? {} : { model: eventModel }),
        })
      : undefined
    const seedFingerprint = cleanLabel(event.seedFingerprint) ?? cursor?.seedFingerprint
    const isSeeded = event.isSeeded ?? cursor?.isSeeded
    const alreadyAccounted = eventFingerprint !== undefined
      && cursor?.accountedEventFingerprints?.includes(eventFingerprint) === true
    if (cursor !== undefined && event.seq <= cursor.lastSeq) {
      const allowedBelowLastSeq = event.skipAccounting === true
        || (event.allowBelowLastSeq === true && eventFingerprint !== undefined && !alreadyAccounted)
      if (!allowedBelowLastSeq) return Promise.resolve({ recorded: false })
    }
    if (alreadyAccounted) return Promise.resolve({ recorded: false })

    const duplicate = event.skipAccounting === true
      || (seedFingerprint !== undefined && eventFingerprint !== undefined
        && this.isUsageEventAccountedElsewhere(seedFingerprint, eventFingerprint, sessionId, isSeeded))
    if (duplicate) {
      // Another session in the same fork tree already accounted this event (or
      // a legacy ancestor cursor vouches for it). Advance this session past the
      // event and keep its route context, but leave buckets and replacement
      // slots untouched.
      const replacementTracked = cursor === undefined
        || cursor.lastSeq < 0
        || cursor.replacementTracked === true
      const skippedCursor: SessionCursor = {
        sessionId,
        lastSeq: Math.max(cursor?.lastSeq ?? -1, event.seq),
        ...(nextProvider === undefined ? {} : { lastProvider: nextProvider }),
        ...(nextModel === undefined ? {} : { lastModel: nextModel }),
        ...(cursor?.replacement === undefined ? {} : { replacement: cursor.replacement }),
        ...(replacementTracked ? { replacementTracked: true } : {}),
        ...(cursor?.scannedEventCount === undefined ? {} : { scannedEventCount: cursor.scannedEventCount }),
        ...(cursor?.scannedSizeBytes === undefined ? {} : { scannedSizeBytes: cursor.scannedSizeBytes }),
        ...(seedFingerprint === undefined ? {} : { seedFingerprint }),
        accountedEventFingerprints: cursor?.accountedEventFingerprints ?? [],
        ...(cursor?.inheritedChecked === undefined ? {} : { inheritedChecked: cursor.inheritedChecked }),
        ...(isSeeded === undefined ? {} : { isSeeded }),
        updatedAt: now,
      }
      cursors.set(sessionId, skippedCursor)
      const result: RecordEventResult = {
        recorded: false,
        duplicate: true,
        cursor: cloneCursor(skippedCursor),
      }
      if (this.backfilling) {
        // If this session's old cursor had accounted the skipped event, its
        // old contribution is being represented by the other session's staging
        // record; deduct it from the baseline so the rebuild never keeps both.
        const previousLastSeq = this.backfillCursorSnapshot?.get(sessionId)
        if (previousLastSeq !== undefined && event.seq <= previousLastSeq) {
          const time = Number.isFinite(event.time) ? event.time : now
          this.addBackfillDeduction(Math.floor(time / HOUR_MS) * HOUR_MS, provider, model, usage, now)
        }
      }
      return Promise.resolve(result)
    }

    const workdir = normalizeWorkdir(event.workdir)
    const time = Number.isFinite(event.time) ? event.time : now
    const hourEpochMs = Math.floor(time / HOUR_MS) * HOUR_MS
    const key = hourBucketKey(hourEpochMs, provider, model, workdir)
    const coords = replacementCoords(event.turn, event.step)
    const suppressCursorSlot = olderCursor !== undefined && !isolatedPrefix
    const contextReplacement = isolatedPrefix ? prefixState?.replacement : cursor?.replacement
    const previous = suppressCursorSlot || coords === undefined
      ? undefined
      : contextReplacement !== undefined
        && contextReplacement.turn === coords.turn
        && contextReplacement.step === coords.step
        ? contextReplacement
        : undefined
    let correctedKey: string | undefined
    if (previous !== undefined) {
      const previousKey = hourBucketKey(previous.hourEpochMs, previous.provider, previous.model, previous.workdir)
      const previousBucket = buckets.get(previousKey)
      if (previousBucket !== undefined && canSubtractReplacement(buckets, previousKey, previous)) {
        buckets.set(previousKey, removeUsage(previousBucket, previous.usage))
        correctedKey = previousKey
      }
    }
    const existing = buckets.get(key)

    const bucket: HourBucket = {
      hourEpochMs,
      provider,
      model,
      ...(workdir === '' ? {} : { workdir }),
      inputTokens: (existing?.inputTokens ?? 0) + usage.inputTokens,
      outputTokens: (existing?.outputTokens ?? 0) + usage.outputTokens,
      cacheReadTokens: (existing?.cacheReadTokens ?? 0) + usage.cacheReadTokens,
      cacheWriteTokens: (existing?.cacheWriteTokens ?? 0) + usage.cacheWriteTokens,
      reasoningTokens: (existing?.reasoningTokens ?? 0) + usage.reasoningTokens,
      requests: (existing?.requests ?? 0) + 1,
      updatedAt: now,
    }
    const computedReplacement: ReplacementSlot | undefined = coords === undefined
      ? contextReplacement
      : event.closesReplacement === true
        ? undefined
        : { turn: coords.turn, step: coords.step, usage, hourEpochMs, provider, model, ...(workdir === '' ? {} : { workdir }) }
    if (isolatedPrefix && prefixState !== undefined) {
      prefixState.replacement = computedReplacement
    }
    const cursorReplacement = olderCursor !== undefined ? cursor?.replacement : computedReplacement
    // Only a cursor created before any accounted usage, or one already
    // tracking slots, gains slot semantics from this event. An old cursor
    // with accounted events must be upgraded from its history first.
    const replacementTracked = olderCursor !== undefined
      ? olderCursor.replacementTracked === true
      : cursor === undefined
        || cursor.lastSeq < 0
        || cursor.replacementTracked === true
    let accountedEventFingerprints = cursor?.accountedEventFingerprints
    if (eventFingerprint !== undefined) {
      if (accountedEventFingerprints === undefined) {
        accountedEventFingerprints = [eventFingerprint]
      } else if (!accountedEventFingerprints.includes(eventFingerprint)) {
        accountedEventFingerprints = [...accountedEventFingerprints, eventFingerprint]
      }
    }
    const nextCursor: SessionCursor = {
      sessionId,
      lastSeq: Math.max(cursor?.lastSeq ?? -1, event.seq),
      ...(nextProvider === undefined ? {} : { lastProvider: nextProvider }),
      ...(nextModel === undefined ? {} : { lastModel: nextModel }),
      ...(cursorReplacement === undefined ? {} : { replacement: cursorReplacement }),
      ...(replacementTracked ? { replacementTracked: true } : {}),
      ...(cursor?.scannedEventCount === undefined ? {} : { scannedEventCount: cursor.scannedEventCount }),
      ...(cursor?.scannedSizeBytes === undefined ? {} : { scannedSizeBytes: cursor.scannedSizeBytes }),
      ...(seedFingerprint === undefined ? {} : { seedFingerprint }),
      ...(accountedEventFingerprints === undefined ? {} : { accountedEventFingerprints }),
      ...(cursor?.inheritedChecked === undefined ? {} : { inheritedChecked: cursor.inheritedChecked }),
      ...(isSeeded === undefined ? {} : { isSeeded }),
      updatedAt: now,
    }

    // Synchronous in-memory commit first: later events of this session see it.
    buckets.set(key, bucket)
    cursors.set(sessionId, nextCursor)

    const result: RecordEventResult = {
      recorded: true,
      bucketKey: key,
      bucket: cloneBucket(bucket),
      cursor: cloneCursor(nextCursor),
    }
    // Backfill scans accumulate absolute state in memory only; nothing is
    // durable until {@link commitWorkdirBackfill} succeeds.
    if (this.backfilling) {
      const previousLastSeq = this.backfillCursorSnapshot?.get(sessionId)
      if (previousLastSeq !== undefined && event.seq <= previousLastSeq) {
        this.addBackfillDeduction(hourEpochMs, provider, model, usage, now)
      }
      return Promise.resolve(result)
    }

    // A replacement may correct a bucket other than the one this event lands
    // in; persist that earlier bucket's adjusted absolute snapshot too.
    if (correctedKey !== undefined && correctedKey !== key) {
      const adjusted = buckets.get(correctedKey)
      if (adjusted !== undefined) this.dirtyBuckets.set(correctedKey, adjusted)
    }
    // Coalesce by bucket key / session id: only the latest snapshot is written.
    this.dirtyBuckets.set(key, bucket)
    this.dirtyCursors.set(sessionId, nextCursor)
    const drained = this.waitForDrain()
    this.requestPump()
    return drained.then(() => result)
  }

  /**
   * Close a session's replacement slot when DSH logs `llm/retry-started`.
   * Like token-meter v3, the already-recorded settlement stays in the totals
   * and the next attempt in the step is added instead of replacing it.
   *
   * Events at or behind the session's last accounted seq are ignored so a
   * history rescan cannot clear a newer slot. The retry event does not
   * advance `lastSeq` (only usage settlements do).
   * @param sessionId - session owning the retry event.
   * @param turn - retry turn coordinate.
   * @param step - retry step coordinate.
   * @param seq - retry event seq.
   * @param options - pass `isolatedPrefix` to close only the temporary prefix slot.
   */
  clearReplacementSlot(
    sessionId: string,
    turn: number,
    step: number,
    seq: number,
    options: { isolatedPrefix?: boolean } = {},
  ): Promise<void> {
    if (this.disposed) return Promise.reject(new Error('usage ledger is disposed'))
    const id = cleanLabel(sessionId)
    const coords = replacementCoords(turn, step)
    if (id === undefined || coords === undefined) return Promise.resolve()
    if (!Number.isFinite(seq) || seq < 0) return Promise.resolve()
    if (options.isolatedPrefix === true) {
      const state = this.ensurePrefixReplayState(id)
      const replacement = state.replacement
      if (replacement !== undefined
        && replacement.turn === coords.turn
        && replacement.step === coords.step) {
        state.replacement = undefined
      }
      return Promise.resolve()
    }
    const cursors = this.backfillCursors ?? this.cursors
    const existing = cursors.get(id)
    if (existing === undefined || seq <= existing.lastSeq) return Promise.resolve()
    const replacement = existing.replacement
    if (replacement === undefined
      || replacement.turn !== coords.turn
      || replacement.step !== coords.step) {
      return Promise.resolve()
    }
    const { replacement: _closed, ...rest } = existing
    const cursor: SessionCursor = { ...rest, updatedAt: this.clock() }
    cursors.set(id, cursor)
    if (this.backfilling) return Promise.resolve()
    this.dirtyCursors.set(id, cursor)
    const drained = this.waitForDrain()
    this.requestPump()
    return drained
  }

  /**
   * Upgrade a legacy cursor's replacement-slot state from its already
   * accounted history. The caller derives `replacement` by replaying events
   * at or before `lastSeq` without recording them, so no bucket contribution
   * is added or removed here: only the cursor gains the active slot and the
   * `replacementTracked` marker. The stored slot is marked `inferred`, so a
   * later deduction only applies after verifying the target bucket actually
   * holds that contribution.
   *
   * A cursor whose `lastSeq` no longer matches, that is already tracked, or
   * that belongs to a session whose history is being rebuilt is left alone.
   * @param sessionId - session whose legacy cursor is upgraded.
   * @param lastSeq - cursor `lastSeq` the derivation was based on.
   * @param replacement - active slot at `lastSeq`, if any.
   */
  adoptLegacyReplacementSlot(
    sessionId: string,
    lastSeq: number,
    replacement: ReplacementSlot | undefined,
  ): Promise<void> {
    if (this.disposed) return Promise.reject(new Error('usage ledger is disposed'))
    if (this.backfilling) return Promise.resolve()
    const id = cleanLabel(sessionId)
    if (id === undefined || !Number.isFinite(lastSeq) || lastSeq < 0) return Promise.resolve()
    const existing = this.cursors.get(id)
    if (
      existing === undefined
      || existing.lastSeq !== lastSeq
      || existing.replacementTracked === true
    ) {
      return Promise.resolve()
    }
    const { replacement: _previous, ...rest } = existing
    const cursor: SessionCursor = {
      ...rest,
      ...(replacement === undefined ? {} : { replacement: { ...replacement, inferred: true } }),
      replacementTracked: true,
      updatedAt: this.clock(),
    }
    this.cursors.set(id, cursor)
    this.dirtyCursors.set(id, cursor)
    const drained = this.waitForDrain()
    this.requestPump()
    return drained
  }

  /**
   * Learn a session's route without accounting usage (e.g. an
   * `assistant/message` whose adapter reported no usage).
   * @param sessionId - session whose cursor is updated.
   * @param provider - observed provider id.
   * @param model - observed model id.
   * @param seq - event sequence, when replaying history. A stale event
   *   (`seq <= cursor.lastSeq`) never overwrites an already observed route.
   * @param options - pass `isolatedPrefix` to update only the temporary prefix route.
   */
  observeRoute(
    sessionId: string,
    provider?: string,
    model?: string,
    seq?: number,
    options: { isolatedPrefix?: boolean } = {},
  ): Promise<void> {
    if (this.disposed) return Promise.reject(new Error('usage ledger is disposed'))
    const id = cleanLabel(sessionId)
    const nextProvider = cleanLabel(provider)
    const nextModel = cleanLabel(model)
    if (id === undefined || (nextProvider === undefined && nextModel === undefined)) {
      return Promise.resolve()
    }
    if (options.isolatedPrefix === true) {
      const state = this.ensurePrefixReplayState(id)
      if (nextProvider !== undefined) state.provider = nextProvider
      if (nextModel !== undefined) state.model = nextModel
      return Promise.resolve()
    }
    const cursors = this.backfillCursors ?? this.cursors
    const existing = cursors.get(id)
    if (
      seq !== undefined
      && existing !== undefined
      && Number.isFinite(seq)
      && seq <= existing.lastSeq
      && (existing.lastProvider !== undefined || existing.lastModel !== undefined)
    ) {
      return Promise.resolve()
    }
    const lastProvider = nextProvider ?? existing?.lastProvider
    const lastModel = nextModel ?? existing?.lastModel
    if (existing !== undefined && existing.lastProvider === lastProvider && existing.lastModel === lastModel) {
      return Promise.resolve()
    }
    const cursor: SessionCursor = {
      sessionId: id,
      lastSeq: existing?.lastSeq ?? -1,
      ...(lastProvider === undefined ? {} : { lastProvider }),
      ...(lastModel === undefined ? {} : { lastModel }),
      ...(existing?.replacement === undefined ? {} : { replacement: existing.replacement }),
      ...(existing?.replacementTracked === undefined ? {} : { replacementTracked: existing.replacementTracked }),
      ...(existing?.scannedEventCount === undefined ? {} : { scannedEventCount: existing.scannedEventCount }),
      ...(existing?.scannedSizeBytes === undefined ? {} : { scannedSizeBytes: existing.scannedSizeBytes }),
      ...(existing?.seedFingerprint === undefined ? {} : { seedFingerprint: existing.seedFingerprint }),
      ...(existing?.accountedEventFingerprints === undefined
        ? {}
        : { accountedEventFingerprints: [...existing.accountedEventFingerprints] }),
      ...(existing?.inheritedChecked === undefined ? {} : { inheritedChecked: existing.inheritedChecked }),
      ...(existing?.isSeeded === undefined ? {} : { isSeeded: existing.isSeeded }),
      updatedAt: this.clock(),
    }
    cursors.set(id, cursor)
    if (this.backfilling) return Promise.resolve()
    this.dirtyCursors.set(id, cursor)
    const drained = this.waitForDrain()
    this.requestPump()
    return drained
  }

  /**
   * Record the persisted-artifact watermark of a fully scanned session. The
   * cursor is created (with `lastSeq: -1`) when the session has no usage
   * events yet, so unchanged sessions can be skipped on the next startup, and
   * the watermark rides the same coalescing batch/WAL path as ledger writes.
   * @param sessionId - session whose cursor is updated.
   * @param watermark - persisted event count and/or byte size observed by the scan.
   */
  markSessionScanned(sessionId: string, watermark: SessionScanWatermark): Promise<void> {
    if (this.disposed) return Promise.reject(new Error('usage ledger is disposed'))
    const id = cleanLabel(sessionId)
    if (id === undefined) return Promise.resolve()
    const eventCount = scanWatermarkValue(watermark.eventCount)
    const sizeBytes = scanWatermarkValue(watermark.sizeBytes)
    if (eventCount === undefined && sizeBytes === undefined) return Promise.resolve()
    const cursors = this.backfillCursors ?? this.cursors
    const existing = cursors.get(id)
    const cursor: SessionCursor = {
      sessionId: id,
      lastSeq: existing?.lastSeq ?? -1,
      ...(existing?.lastProvider === undefined ? {} : { lastProvider: existing.lastProvider }),
      ...(existing?.lastModel === undefined ? {} : { lastModel: existing.lastModel }),
      ...(existing?.replacement === undefined ? {} : { replacement: existing.replacement }),
      ...(existing?.replacementTracked === undefined ? {} : { replacementTracked: existing.replacementTracked }),
      ...(eventCount === undefined ? {} : { scannedEventCount: eventCount }),
      ...(sizeBytes === undefined ? {} : { scannedSizeBytes: sizeBytes }),
      ...(existing?.seedFingerprint === undefined ? {} : { seedFingerprint: existing.seedFingerprint }),
      ...(existing?.accountedEventFingerprints === undefined
        ? {}
        : { accountedEventFingerprints: [...existing.accountedEventFingerprints] }),
      ...(existing?.inheritedChecked === undefined ? {} : { inheritedChecked: existing.inheritedChecked }),
      ...(existing?.isSeeded === undefined ? {} : { isSeeded: existing.isSeeded }),
      updatedAt: this.clock(),
    }
    if (
      existing !== undefined
      && existing.lastSeq === cursor.lastSeq
      && existing.lastProvider === cursor.lastProvider
      && existing.lastModel === cursor.lastModel
      && existing.scannedEventCount === cursor.scannedEventCount
      && existing.scannedSizeBytes === cursor.scannedSizeBytes
      && existing.seedFingerprint === cursor.seedFingerprint
      && sameStringArray(existing.accountedEventFingerprints, cursor.accountedEventFingerprints)
      && existing.inheritedChecked === cursor.inheritedChecked
      && existing.isSeeded === cursor.isSeeded
    ) {
      return Promise.resolve()
    }
    cursors.set(id, cursor)
    if (this.backfilling) return Promise.resolve()
    this.dirtyCursors.set(id, cursor)
    const drained = this.waitForDrain()
    this.requestPump()
    return drained
  }

  /**
   * Whether another session in the same fork tree has already accounted one
   * usage event. During a workdir backfill, old cursors for sessions absent
   * from the rebuild list (deleted sessions) remain authoritative; cursors of
   * sessions being rebuilt are ignored in favor of the staging state.
   * @param seedFingerprint - `seq=0` fingerprint of the shared fork tree.
   * @param eventFingerprint - event fingerprint to look up.
   * @param excludeSessionId - session whose own cursor must not count.
   * @param currentIsSeeded - whether the asking session is a fork child.
   */
  isUsageEventAccountedElsewhere(
    seedFingerprint: string,
    eventFingerprint: string,
    excludeSessionId: string,
    currentIsSeeded?: boolean,
  ): boolean {
    const active = this.backfillCursors ?? this.cursors
    for (const cursor of active.values()) {
      if (cursor.sessionId === excludeSessionId) continue
      if (cursor.seedFingerprint !== seedFingerprint) continue
      if (currentIsSeeded !== true && cursor.isSeeded !== true) continue
      if (cursor.accountedEventFingerprints?.includes(eventFingerprint) === true) return true
    }
    if (this.backfilling) {
      for (const cursor of this.cursors.values()) {
        if (cursor.sessionId === excludeSessionId) continue
        if (this.backfillListedSessions?.has(cursor.sessionId) === true) continue
        if (cursor.seedFingerprint !== seedFingerprint) continue
        if (currentIsSeeded !== true && cursor.isSeeded !== true) continue
        if (cursor.accountedEventFingerprints?.includes(eventFingerprint) === true) return true
      }
    }
    return false
  }

  /**
   * Cursor of a session excluded from the current workdir rebuild (for example
   * a deleted parent). Used for legacy implicit coverage when that old cursor
   * predates per-event fingerprints.
   * @param sessionId - old session id to look up.
   * @returns the retained old cursor, or `undefined` during a rebuild of that session.
   */
  backfillRetainedCursor(sessionId: string): SessionCursor | undefined {
    if (!this.backfilling) return undefined
    const id = cleanLabel(sessionId)
    if (id === undefined) return undefined
    if (this.backfillListedSessions?.has(id) === true) return undefined
    const cursor = this.cursors.get(id)
    return cursor === undefined ? undefined : cloneCursor(cursor)
  }

  /**
   * Record fork-identity metadata after a complete history scan: the `seq=0`
   * tree fingerprint, fingerprints accounted by this session, and the
   * inherited-prefix check marker. Only an existing active cursor is updated,
   * preserving the pre-fork behavior of not materializing empty sessions.
   * @param sessionId - scanned session whose cursor is updated.
   * @param metadata - identity fields observed by the scan.
   */
  noteSessionIdentity(sessionId: string, metadata: SessionIdentityMetadata): Promise<void> {
    if (this.disposed) return Promise.reject(new Error('usage ledger is disposed'))
    const id = cleanLabel(sessionId)
    if (id === undefined) return Promise.resolve()
    const cursors = this.backfillCursors ?? this.cursors
    const existing = cursors.get(id)
    if (existing === undefined) return Promise.resolve()
    const seedFingerprint = metadata.seedFingerprint ?? existing.seedFingerprint
    const accountedEventFingerprints = mergeFingerprints(
      existing.accountedEventFingerprints,
      metadata.accountedEventFingerprints,
    )
    const inheritedChecked = metadata.inheritedChecked ?? existing.inheritedChecked
    const isSeeded = metadata.isSeeded ?? existing.isSeeded
    if (
      existing.seedFingerprint === seedFingerprint
      && sameStringArray(existing.accountedEventFingerprints, accountedEventFingerprints)
      && existing.inheritedChecked === inheritedChecked
      && existing.isSeeded === isSeeded
    ) {
      return Promise.resolve()
    }
    const cursor: SessionCursor = {
      ...existing,
      ...(seedFingerprint === undefined ? {} : { seedFingerprint }),
      ...(accountedEventFingerprints === undefined ? {} : { accountedEventFingerprints }),
      ...(inheritedChecked === undefined ? {} : { inheritedChecked }),
      ...(isSeeded === undefined ? {} : { isSeeded }),
      updatedAt: this.clock(),
    }
    cursors.set(id, cursor)
    if (this.backfilling) return Promise.resolve()
    this.dirtyCursors.set(id, cursor)
    const drained = this.waitForDrain()
    this.requestPump()
    return drained
  }

  /**
   * Accumulate one already-accounted event's contribution for the backfill
   * deduction (keyed without workdir, matching the legacy baseline layout).
   */
  private addBackfillDeduction(
    hourEpochMs: number,
    provider: string,
    model: string,
    usage: RawTokenUsage,
    now: number,
  ): void {
    if (this.backfillDeducted === undefined) this.backfillDeducted = new Map()
    const baseKey = hourBucketKey(hourEpochMs, provider, model)
    const existing = this.backfillDeducted.get(baseKey)
    this.backfillDeducted.set(baseKey, {
      hourEpochMs,
      provider,
      model,
      inputTokens: (existing?.inputTokens ?? 0) + nonNegative(usage.inputTokens),
      outputTokens: (existing?.outputTokens ?? 0) + nonNegative(usage.outputTokens),
      cacheReadTokens: (existing?.cacheReadTokens ?? 0) + nonNegative(usage.cacheReadTokens),
      cacheWriteTokens: (existing?.cacheWriteTokens ?? 0) + nonNegative(usage.cacheWriteTokens),
      reasoningTokens: (existing?.reasoningTokens ?? 0) + nonNegative(usage.reasoningTokens),
      requests: (existing?.requests ?? 0) + 1,
      updatedAt: now,
    })
  }

  /**
   * Begin the one-time workdir backfill: snapshot the current aggregated
   * buckets as the historical baseline, then start a fresh staging ledger for
   * the full session rescan to rebuild with workdir attribution. The formal
   * in-memory buckets and cursors stay readable while the scan runs, and no
   * durable write happens until {@link commitWorkdirBackfill} succeeds, so an
   * aborted or crashed backfill leaves the old ledger untouched.
   * @param listedSessionIds - ids present in the rebuild scan. Old cursors of
   *   sessions outside this set (e.g. deleted parents) remain authoritative for
   *   event deduplication; cursors of listed sessions are replaced by staging.
   */
  async startWorkdirBackfill(listedSessionIds?: ReadonlySet<string>): Promise<void> {
    if (this.backfilling) return
    await this.drainToEmpty()
    // A previous interrupted commit leaves a complete final-state batch log;
    // apply it first so the baseline below is the consistent final ledger.
    if (this.supportsBatchLog()) {
      const recovered = await recoverPendingBatch(this.store)
      if (recovered) await this.load()
    }
    const baseline = new Map<string, HourBucket>()
    for (const bucket of this.buckets.values()) {
      const key = hourBucketKey(bucket.hourEpochMs, bucket.provider, bucket.model)
      const current = baseline.get(key)
      if (current === undefined) {
        baseline.set(key, {
          hourEpochMs: bucket.hourEpochMs,
          provider: bucket.provider,
          model: bucket.model,
          inputTokens: bucket.inputTokens,
          outputTokens: bucket.outputTokens,
          cacheReadTokens: bucket.cacheReadTokens,
          cacheWriteTokens: bucket.cacheWriteTokens,
          reasoningTokens: bucket.reasoningTokens,
          requests: bucket.requests,
          updatedAt: bucket.updatedAt,
        })
        continue
      }
      current.inputTokens += bucket.inputTokens
      current.outputTokens += bucket.outputTokens
      current.cacheReadTokens += bucket.cacheReadTokens
      current.cacheWriteTokens += bucket.cacheWriteTokens
      current.reasoningTokens += bucket.reasoningTokens
      current.requests += bucket.requests
      if (bucket.updatedAt > current.updatedAt) current.updatedAt = bucket.updatedAt
    }
    this.previousBucketKeys = new Set(this.buckets.keys())
    this.backfillBaseline = baseline
    // Snapshot the pre-upgrade cursors so only events the old ledger had
    // already accounted for are deducted from the baseline. A session without
    // an old cursor had nothing accounted yet, so none of its events deduct.
    const cursorSnapshot = new Map<string, number>()
    for (const cursor of this.cursors.values()) cursorSnapshot.set(cursor.sessionId, cursor.lastSeq)
    this.backfillCursorSnapshot = cursorSnapshot
    this.backfillDeducted = new Map()
    this.backfillListedSessions = listedSessionIds === undefined
      ? undefined
      : new Set(listedSessionIds)
    this.backfillBuckets = new Map()
    this.backfillCursors = new Map()
    this.dirtyBuckets.clear()
    this.dirtyCursors.clear()
    this.backfilling = true
  }

  /**
   * Discard an incomplete backfill staging ledger. The formal in-memory
   * buckets/cursors were never replaced, so reads keep returning the old
   * ledger; a durable pending batch left by a failed commit is recovered at
   * the start of the next backfill attempt.
   */
  async abortWorkdirBackfill(): Promise<void> {
    if (!this.backfilling) return
    this.backfilling = false
    this.backfillBuckets = undefined
    this.backfillCursors = undefined
    this.backfillBaseline = undefined
    this.backfillCursorSnapshot = undefined
    this.backfillDeducted = undefined
    this.backfillListedSessions = undefined
    this.previousBucketKeys.clear()
  }

  /**
   * Finish a backfill: historical usage not covered by any existing session is
   * preserved as the uncategorized (`''`) residual, then every rebuilt bucket
   * and cursor is persisted, stale workdir rows are removed, and the ledger
   * layout marker is written last. The commit is idempotent: a crash before
   * the marker is stamped is detected on restart and recomputed from whatever
   * rows reached storage.
   */
  async commitWorkdirBackfill(): Promise<void> {
    if (!this.backfilling) throw new Error('no workdir backfill in progress')
    const baseline = this.backfillBaseline ?? new Map<string, HourBucket>()
    // Only events covered by the old cursors were part of the baseline. Events
    // added while the upgrade was running belong to the rebuilt buckets alone.
    const deducted = this.backfillDeducted ?? new Map<string, HourBucket>()
    // Work on copies so a failed commit can be retried without re-merging the
    // residual, and so the formal maps stay untouched until success.
    const rebuiltBuckets = new Map(this.backfillBuckets ?? [])
    const rebuiltCursors = new Map(this.backfillCursors ?? [])

    for (const [baseKey, old] of baseline) {
      const accounted = deducted.get(baseKey)
      const residual: HourBucket = {
        hourEpochMs: old.hourEpochMs,
        provider: old.provider,
        model: old.model,
        inputTokens: Math.max(0, old.inputTokens - (accounted?.inputTokens ?? 0)),
        outputTokens: Math.max(0, old.outputTokens - (accounted?.outputTokens ?? 0)),
        cacheReadTokens: Math.max(0, old.cacheReadTokens - (accounted?.cacheReadTokens ?? 0)),
        cacheWriteTokens: Math.max(0, old.cacheWriteTokens - (accounted?.cacheWriteTokens ?? 0)),
        reasoningTokens: Math.max(0, old.reasoningTokens - (accounted?.reasoningTokens ?? 0)),
        requests: Math.max(0, old.requests - (accounted?.requests ?? 0)),
        updatedAt: old.updatedAt,
      }
      if (
        residual.inputTokens === 0
        && residual.outputTokens === 0
        && residual.cacheReadTokens === 0
        && residual.cacheWriteTokens === 0
        && residual.reasoningTokens === 0
        && residual.requests === 0
      ) {
        continue
      }
      const uncategorizedKey = hourBucketKey(old.hourEpochMs, old.provider, old.model)
      const existing = rebuiltBuckets.get(uncategorizedKey)
      const merged: HourBucket = existing === undefined
        ? residual
        : {
            hourEpochMs: old.hourEpochMs,
            provider: old.provider,
            model: old.model,
            inputTokens: existing.inputTokens + residual.inputTokens,
            outputTokens: existing.outputTokens + residual.outputTokens,
            cacheReadTokens: existing.cacheReadTokens + residual.cacheReadTokens,
            cacheWriteTokens: existing.cacheWriteTokens + residual.cacheWriteTokens,
            reasoningTokens: existing.reasoningTokens + residual.reasoningTokens,
            requests: existing.requests + residual.requests,
            updatedAt: Math.max(existing.updatedAt, residual.updatedAt),
          }
      rebuiltBuckets.set(uncategorizedKey, merged)
    }

    const finalBuckets = [...rebuiltBuckets.entries()]
    const finalCursors = [...rebuiltCursors.entries()]
    const finalKeys = new Set(finalBuckets.map(([key]) => key))
    const staleKeys = [...this.previousBucketKeys].filter(key => !finalKeys.has(key))
    if (this.supportsBatchLog()) {
      await this.store.putPendingBatch?.({
        buckets: finalBuckets.map(([, bucket]) => cloneBucket(bucket)),
        cursors: finalCursors.map(([, cursor]) => cloneCursor(cursor)),
        ...(staleKeys.length === 0 ? {} : { deletedBucketKeys: staleKeys }),
      })
    }
    for (const [, bucket] of finalBuckets) await this.store.putBucket(cloneBucket(bucket))
    for (const [, cursor] of finalCursors) await this.store.putCursor(cloneCursor(cursor))
    if (typeof this.store.deleteBucket === 'function') {
      for (const key of staleKeys) await this.store.deleteBucket(key)
    }
    if (this.supportsBatchLog()) {
      await this.store.clearPendingBatch?.()
    }
    if (typeof this.store.setSchemaVersion === 'function') {
      await this.store.setSchemaVersion(LEDGER_SCHEMA_VERSION)
    }
    // Atomic swap after every durable write succeeded: readers see either the
    // complete old ledger or the complete rebuilt one.
    this.buckets = rebuiltBuckets
    this.cursors = rebuiltCursors
    this.backfilling = false
    this.backfillBuckets = undefined
    this.backfillCursors = undefined
    this.backfillBaseline = undefined
    this.backfillCursorSnapshot = undefined
    this.backfillDeducted = undefined
    this.backfillListedSessions = undefined
    this.previousBucketKeys.clear()
    this.workdirBackfillPending = false
    this.lastErrorMessage = undefined
  }

  /**
   * Force an immediate drain of every pending and in-flight write.
   * @returns resolution once all tail batches are durable; rejects if a write
   *   fails (the failed and unwritten dirty keys stay queued for retry).
   */
  async flush(): Promise<void> {
    await this.drainToEmpty()
  }

  /**
   * Stop background retries and drain the tail batch before storage closes.
   * Idempotent; rejects if the final drain fails (dirty state stays in memory).
   */
  async dispose(): Promise<void> {
    this.disposed = true
    this.prefixReplays.clear()
    this.scheduled = false
    if (this.retryTimer !== undefined) {
      clearTimeout(this.retryTimer)
      this.retryTimer = undefined
    }
    await this.drainToEmpty()
  }

  private waitForDrain(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.waiters.push({ resolve, reject })
    })
  }

  private resolveWaiters(): void {
    if (this.waiters.length === 0) return
    const waiters = this.waiters
    this.waiters = []
    for (const waiter of waiters) waiter.resolve()
  }

  private rejectWaiters(error: unknown): void {
    if (this.waiters.length === 0) return
    const waiters = this.waiters
    this.waiters = []
    for (const waiter of waiters) waiter.reject(error)
  }

  /** Schedule the background drain in a microtask (no debounce timer). */
  private requestPump(): void {
    if (this.disposed || this.activeDrain !== undefined || this.scheduled || this.retryTimer !== undefined) return
    this.scheduled = true
    queueMicrotask(() => {
      if (!this.scheduled) return
      this.scheduled = false
      if (this.disposed || this.activeDrain !== undefined || this.retryTimer !== undefined) return
      if (!this.hasWork()) return
      void this.drainNow().catch(() => undefined)
    })
  }

  private armRetry(): void {
    if (this.disposed || this.retryTimer !== undefined) return
    this.retryTimer = setTimeout(() => {
      this.retryTimer = undefined
      if (this.disposed || this.activeDrain !== undefined || this.scheduled) return
      if (!this.hasWork()) return
      void this.drainNow().catch(() => undefined)
    }, this.retryDelayMs)
    this.retryTimer.unref?.()
  }

  private drainNow(): Promise<void> {
    if (this.activeDrain !== undefined) return this.activeDrain
    const run = this.pumpLoop().then(
      () => {
        this.lastErrorMessage = undefined
      },
      (error: unknown) => {
        this.lastErrorMessage = error instanceof Error ? error.message : String(error)
        this.onError?.(error)
        this.rejectWaiters(error)
        if (!this.disposed) this.armRetry()
        throw error
      },
    ).finally(() => {
      this.activeDrain = undefined
      if (!this.disposed && this.retryTimer === undefined && this.hasWork()) {
        this.requestPump()
      }
    })
    this.activeDrain = run
    return run
  }

  private hasWork(): boolean {
    return this.activeBatch !== undefined || this.dirtyBuckets.size > 0 || this.dirtyCursors.size > 0
  }

  private supportsBatchLog(): boolean {
    return typeof this.store.readPendingBatch === 'function'
      && typeof this.store.putPendingBatch === 'function'
      && typeof this.store.clearPendingBatch === 'function'
  }

  private async pumpLoop(): Promise<void> {
    while (this.hasWork()) {
      if (this.activeBatch !== undefined) {
        await this.completeActiveBatch()
        continue
      }

      const buckets = [...this.dirtyBuckets.entries()]
      const cursors = [...this.dirtyCursors.entries()]
      this.dirtyBuckets.clear()
      this.dirtyCursors.clear()
      const batch: PendingLedgerBatch = {
        buckets: buckets.map(([, bucket]) => bucket),
        cursors: cursors.map(([, cursor]) => cursor),
      }

      // Persist the batch's absolute row snapshot before any row write, so a
      // crash or failure mid-batch can be completed idempotently on restart.
      if (this.supportsBatchLog() && this.store.putPendingBatch !== undefined) {
        try {
          await this.store.putPendingBatch(batch)
        } catch (error) {
          // No durable log exists: put the rows back in the dirty queue (newer
          // dirty snapshots for the same keys win) and retry as a fresh batch.
          for (const [key, bucket] of buckets) {
            if (!this.dirtyBuckets.has(key)) this.dirtyBuckets.set(key, bucket)
          }
          for (const [key, cursor] of cursors) {
            if (!this.dirtyCursors.has(key)) this.dirtyCursors.set(key, cursor)
          }
          throw error
        }
      }
      this.activeBatch = { batch, bucketIndex: 0, cursorIndex: 0 }
    }
    this.resolveWaiters()
  }

  /**
   * Finish the active batch without touching its durable log: resume at the
   * failed row, buckets before cursors, then clear the log. New dirty events
   * stay queued until this completes, so a retry never overwrites the log.
   */
  private async completeActiveBatch(): Promise<void> {
    const active = this.activeBatch
    if (active === undefined) return
    const { batch } = active
    while (active.bucketIndex < batch.buckets.length) {
      const bucket = batch.buckets[active.bucketIndex] as HourBucket
      await this.store.putBucket(bucket)
      active.bucketIndex += 1
    }
    while (active.cursorIndex < batch.cursors.length) {
      const cursor = batch.cursors[active.cursorIndex] as SessionCursor
      await this.store.putCursor(cursor)
      active.cursorIndex += 1
    }
    if (this.supportsBatchLog() && this.store.clearPendingBatch !== undefined) {
      await this.store.clearPendingBatch()
    }
    this.activeBatch = undefined
  }

  private async drainToEmpty(): Promise<void> {
    if (this.retryTimer !== undefined) {
      clearTimeout(this.retryTimer)
      this.retryTimer = undefined
    }
    for (;;) {
      if (this.activeDrain !== undefined) {
        await this.activeDrain
        continue
      }
      if (!this.hasWork()) {
        this.resolveWaiters()
        return
      }
      await this.drainNow()
    }
  }
}

/** Total token count of one bucket (prompt pieces + output; reasoning is a subset). */
export function bucketTokenTotal(bucket: Pick<HourBucket, 'inputTokens' | 'outputTokens' | 'cacheReadTokens' | 'cacheWriteTokens'>): number {
  return tokenTotal(bucket)
}
