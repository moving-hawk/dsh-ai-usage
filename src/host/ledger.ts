/**
 * Append-only usage ledger: UTC-hour buckets plus per-session cursors.
 *
 * The ledger is the Host's independent record of token consumption. It never
 * removes or decrements rows when a session disappears; `(sessionId, seq)`
 * idempotency lives in the persisted cursor (`lastSeq`).
 */

import type { HourBucket, RawTokenUsage, SessionCursor } from '../shared/types.ts'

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
}

function cloneBucket(bucket: HourBucket): HourBucket {
  return { ...bucket }
}

function cloneCursor(cursor: SessionCursor): SessionCursor {
  return { ...cursor }
}

/** In-memory store used by tests and as a safe default. */
export class MemoryLedgerStore implements LedgerStore {
  private readonly buckets = new Map<string, HourBucket>()
  private readonly cursors = new Map<string, SessionCursor>()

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
}

/** Structural view of one `ctx.storageDomain` table used by the ledger. */
export interface LedgerTable<V> {
  entries(): IterableIterator<[string, V]>
  put(key: string, value: V): Promise<void>
}

export interface LedgerDomainTables {
  buckets: LedgerTable<HourBucket>
  cursors: LedgerTable<SessionCursor>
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
}

function cleanLabel(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed === '' ? undefined : trimmed
}

function nonNegative(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0
  return value
}

function tokenTotal(bucket: Pick<HourBucket, 'inputTokens' | 'outputTokens' | 'cacheReadTokens' | 'cacheWriteTokens'>): number {
  return bucket.inputTokens + bucket.outputTokens + bucket.cacheReadTokens + bucket.cacheWriteTokens
}

/**
 * In-memory authoritative ledger with a serialized durable write chain.
 *
 * Memory is updated synchronously inside {@link recordEvent} so back-to-back
 * calls for one session observe each other's cursors; the returned promise
 * settles after the corresponding bucket and cursor writes are durable.
 */
export class UsageLedger {
  private readonly store: LedgerStore
  private readonly buckets = new Map<string, HourBucket>()
  private readonly cursors = new Map<string, SessionCursor>()
  private readonly clock: () => number
  private readonly onError: ((error: unknown) => void) | undefined
  private writeChain: Promise<void> = Promise.resolve()
  private lastErrorMessage: string | undefined

  constructor(
    store: LedgerStore,
    options: UsageLedgerOptions = {},
  ) {
    this.store = store
    this.clock = options.now ?? (() => Date.now())
    this.onError = options.onError
  }

  /**
   * Create a ledger and load its persisted buckets and cursors.
   * @param store - persistence backend.
   * @param options - clock and error sink.
   * @returns a ready ledger.
   */
  static async create(store: LedgerStore, options: UsageLedgerOptions = {}): Promise<UsageLedger> {
    const ledger = new UsageLedger(store, options)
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
      updatedAt: now,
    }

    // Synchronous in-memory commit first: later events of this session see it.
    this.buckets.set(key, bucket)
    this.cursors.set(sessionId, nextCursor)

    const result: RecordEventResult = {
      recorded: true,
      bucketKey: key,
      bucket: cloneBucket(bucket),
      cursor: cloneCursor(nextCursor),
    }
    return this.enqueue(async () => {
      await this.store.putBucket(bucket)
      await this.store.putCursor(nextCursor)
    }).then(() => result)
  }

  /**
   * Learn a session's route without accounting usage (e.g. an
   * `assistant/message` whose adapter reported no usage).
   * @param sessionId - session whose cursor is updated.
   * @param provider - observed provider id.
   * @param model - observed model id.
   */
  observeRoute(sessionId: string, provider?: string, model?: string): Promise<void> {
    const id = cleanLabel(sessionId)
    const nextProvider = cleanLabel(provider)
    const nextModel = cleanLabel(model)
    if (id === undefined || (nextProvider === undefined && nextModel === undefined)) {
      return Promise.resolve()
    }
    const existing = this.cursors.get(id)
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
      updatedAt: this.clock(),
    }
    this.cursors.set(id, cursor)
    return this.enqueue(async () => {
      await this.store.putCursor(cursor)
    })
  }

  /** Wait for every queued persistence write to settle. */
  async flush(): Promise<void> {
    await this.writeChain
  }

  private enqueue(task: () => Promise<void>): Promise<void> {
    const run = this.writeChain.then(task, task)
    this.writeChain = run.then(undefined, (error: unknown) => {
      this.lastErrorMessage = error instanceof Error ? error.message : String(error)
      this.onError?.(error)
    })
    return run
  }
}

/** Total token count of one bucket (prompt pieces + output; reasoning is a subset). */
export function bucketTokenTotal(bucket: Pick<HourBucket, 'inputTokens' | 'outputTokens' | 'cacheReadTokens' | 'cacheWriteTokens'>): number {
  return tokenTotal(bucket)
}
