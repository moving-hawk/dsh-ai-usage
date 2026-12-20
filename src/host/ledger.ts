/**
 * Append-only usage ledger: UTC-hour buckets plus per-session cursors.
 *
 * The ledger is the Host's independent record of token consumption. It never
 * removes or decrements rows when a session disappears; `(sessionId, seq)`
 * idempotency lives in the persisted cursor (`lastSeq`).
 */

import type { HourBucket, RawTokenUsage, SessionCursor } from '../shared/types.ts'
import type {
  LegacyGlobalLike,
  LegacyUsageGlobal,
  PendingLedgerBatch,
} from './domain.ts'

export type { PendingLedgerBatch } from './domain.ts'

export const HOUR_MS = 3_600_000
/** Provider/model placeholder used when neither the event nor the cursor knows the route. */
export const UNKNOWN_PROVIDER = 'unknown'
export const UNKNOWN_MODEL = 'unknown'

/** Deterministic bucket key: `${hourEpochMs}|${provider}|${model}`. */
export function hourBucketKey(hourEpochMs: number, provider: string, model: string): string {
  return `${hourEpochMs}|${provider}|${model}`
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
  return { ...cursor }
}

function clonePendingBatch(batch: PendingLedgerBatch): PendingLedgerBatch {
  return {
    buckets: batch.buckets.map(cloneBucket),
    cursors: batch.cursors.map(cloneCursor),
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

  async load(): Promise<LedgerSnapshot> {
    return {
      buckets: [...this.buckets.values()].map(cloneBucket),
      cursors: [...this.cursors.values()].map(cloneCursor),
    }
  }

  async putBucket(bucket: HourBucket): Promise<void> {
    this.buckets.set(hourBucketKey(bucket.hourEpochMs, bucket.provider, bucket.model), cloneBucket(bucket))
  }

  async putCursor(cursor: SessionCursor): Promise<void> {
    this.cursors.set(cursor.sessionId, cloneCursor(cursor))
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
      cursors.push({ ...value })
    }
    return { buckets, cursors }
  }

  async putBucket(bucket: HourBucket): Promise<void> {
    await this.tables.buckets.put(hourBucketKey(bucket.hourEpochMs, bucket.provider, bucket.model), bucket)
  }

  async putCursor(cursor: SessionCursor): Promise<void> {
    await this.tables.cursors.put(cursor.sessionId, cursor)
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
      const next: LegacyUsageGlobal = {
        ...(current.etag === undefined ? {} : { etag: current.etag }),
        fetchedAt: current.fetchedAt,
        models: current.models,
      }
      return next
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
  usage: RawTokenUsage
}

/** Persisted-artifact watermark observed by one complete session scan. */
export interface SessionScanWatermark {
  eventCount?: number
  sizeBytes?: number
}

export interface RecordEventResult {
  /** False when the event was already accounted (or invalid) and nothing changed. */
  recorded: boolean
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

function scanWatermarkValue(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return undefined
  return Math.floor(value)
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
  private readonly buckets = new Map<string, HourBucket>()
  private readonly cursors = new Map<string, SessionCursor>()
  private readonly dirtyBuckets = new Map<string, HourBucket>()
  private readonly dirtyCursors = new Map<string, SessionCursor>()
  private readonly clock: () => number
  private readonly onError: ((error: unknown) => void) | undefined
  private readonly retryDelayMs: number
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
    return ledger
  }

  /** Load/reload buckets and cursors from the store, replacing memory. */
  async load(): Promise<void> {
    const snapshot = await this.store.load()
    this.buckets.clear()
    this.cursors.clear()
    for (const bucket of snapshot.buckets) {
      this.buckets.set(hourBucketKey(bucket.hourEpochMs, bucket.provider, bucket.model), cloneBucket(bucket))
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

  /** Defensive copy of all buckets (used by query and tests). */
  listBuckets(): HourBucket[] {
    return [...this.buckets.values()].map(cloneBucket)
  }

  /** Copy of one session cursor, if known. */
  getCursor(sessionId: string): SessionCursor | undefined {
    const cursor = this.cursors.get(sessionId)
    return cursor === undefined ? undefined : cloneCursor(cursor)
  }

  /** Copy of one bucket by key, if present. */
  getBucket(hourEpochMs: number, provider: string, model: string): HourBucket | undefined {
    const bucket = this.buckets.get(hourBucketKey(hourEpochMs, provider, model))
    return bucket === undefined ? undefined : cloneBucket(bucket)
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
   * `lastModel`, then to `unknown`. The bucket count only ever grows.
   * @param event - usage event with session id, seq, time, and route.
   * @returns whether the event was newly recorded, plus the updated rows.
   */
  recordEvent(event: UsageLedgerEvent): Promise<RecordEventResult> {
    if (this.disposed) return Promise.reject(new Error('usage ledger is disposed'))
    const sessionId = cleanLabel(event.sessionId)
    if (sessionId === undefined) return Promise.resolve({ recorded: false })
    if (!Number.isFinite(event.seq) || event.seq < 0) return Promise.resolve({ recorded: false })

    const cursor = this.cursors.get(sessionId)
    if (cursor !== undefined && event.seq <= cursor.lastSeq) {
      return Promise.resolve({ recorded: false })
    }

    const provider = cleanLabel(event.provider) ?? cursor?.lastProvider ?? UNKNOWN_PROVIDER
    const model = cleanLabel(event.model) ?? cursor?.lastModel ?? UNKNOWN_MODEL
    const now = this.clock()
    const time = Number.isFinite(event.time) ? event.time : now
    const hourEpochMs = Math.floor(time / HOUR_MS) * HOUR_MS
    const key = hourBucketKey(hourEpochMs, provider, model)
    const existing = this.buckets.get(key)
    const usage = event.usage ?? {}

    const bucket: HourBucket = {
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
    }
    const nextCursor: SessionCursor = {
      sessionId,
      lastSeq: event.seq,
      lastProvider: provider,
      lastModel: model,
      ...(cursor?.scannedEventCount === undefined ? {} : { scannedEventCount: cursor.scannedEventCount }),
      ...(cursor?.scannedSizeBytes === undefined ? {} : { scannedSizeBytes: cursor.scannedSizeBytes }),
      updatedAt: now,
    }

    // Synchronous in-memory commit first: later events of this session see it.
    this.buckets.set(key, bucket)
    this.cursors.set(sessionId, nextCursor)
    // Coalesce by bucket key / session id: only the latest snapshot is written.
    this.dirtyBuckets.set(key, bucket)
    this.dirtyCursors.set(sessionId, nextCursor)

    const result: RecordEventResult = {
      recorded: true,
      bucketKey: key,
      bucket: cloneBucket(bucket),
      cursor: cloneCursor(nextCursor),
    }
    const drained = this.waitForDrain()
    this.requestPump()
    return drained.then(() => result)
  }

  /**
   * Learn a session's route without accounting usage (e.g. an
   * `assistant/message` whose adapter reported no usage).
   * @param sessionId - session whose cursor is updated.
   * @param provider - observed provider id.
   * @param model - observed model id.
   * @param seq - event sequence, when replaying history. A stale event
   *   (`seq <= cursor.lastSeq`) never overwrites an already observed route.
   */
  observeRoute(sessionId: string, provider?: string, model?: string, seq?: number): Promise<void> {
    if (this.disposed) return Promise.reject(new Error('usage ledger is disposed'))
    const id = cleanLabel(sessionId)
    const nextProvider = cleanLabel(provider)
    const nextModel = cleanLabel(model)
    if (id === undefined || (nextProvider === undefined && nextModel === undefined)) {
      return Promise.resolve()
    }
    const existing = this.cursors.get(id)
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
      ...(existing?.scannedEventCount === undefined ? {} : { scannedEventCount: existing.scannedEventCount }),
      ...(existing?.scannedSizeBytes === undefined ? {} : { scannedSizeBytes: existing.scannedSizeBytes }),
      updatedAt: this.clock(),
    }
    this.cursors.set(id, cursor)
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
    const existing = this.cursors.get(id)
    const cursor: SessionCursor = {
      sessionId: id,
      lastSeq: existing?.lastSeq ?? -1,
      ...(existing?.lastProvider === undefined ? {} : { lastProvider: existing.lastProvider }),
      ...(existing?.lastModel === undefined ? {} : { lastModel: existing.lastModel }),
      ...(eventCount === undefined ? {} : { scannedEventCount: eventCount }),
      ...(sizeBytes === undefined ? {} : { scannedSizeBytes: sizeBytes }),
      updatedAt: this.clock(),
    }
    if (
      existing !== undefined
      && existing.lastSeq === cursor.lastSeq
      && existing.lastProvider === cursor.lastProvider
      && existing.lastModel === cursor.lastModel
      && existing.scannedEventCount === cursor.scannedEventCount
      && existing.scannedSizeBytes === cursor.scannedSizeBytes
    ) {
      return Promise.resolve()
    }
    this.cursors.set(id, cursor)
    this.dirtyCursors.set(id, cursor)
    const drained = this.waitForDrain()
    this.requestPump()
    return drained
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
