/**
 * Session usage extraction and indexing: cold history scan plus live
 * `session/event` increments feeding the independent ledger.
 */

import type { SessionQueryEngine } from '@deepseek-ai/dsh-session-query'
import type { IndexerStatus, RawTokenUsage } from '../shared/types.ts'
import type { UsageLedger } from './ledger.ts'
import { resolveWorkdir as defaultResolveWorkdir } from './workdir.ts'

/** Minimal structural view of a persisted session event. */
export interface SessionEventLike {
  type: string
  seq: number
  time: number
  data: unknown
}

/** Minimal structural view of a session that owns a delivered event. */
export interface SessionLike {
  id: string
  /** Session creation metadata; `header.cwd` supplies the workdir. */
  header?: { cwd?: string }
}

/** Minimal structural view of one `sessionPersistence.list` snapshot. */
export interface PersistedSessionMetaLike {
  header: { id: string; cwd?: string }
  eventCount?: number
  sizeBytes?: number
}

/** Optional session-persistence subset used to skip unchanged cold scans. */
export interface SessionPersistenceSource {
  list(options?: { signal?: AbortSignal }): Promise<readonly PersistedSessionMetaLike[]>
  /**
   * Lightweight metadata lookup for one persisted session (DSH
   * `dsh-session-persistence` `stat(id, { signal })`).
   */
  stat?(
    id: string,
    options?: { signal?: AbortSignal },
  ): Promise<{ eventCount?: number; sizeBytes?: number } | undefined | null>
}

/** Persisted-artifact watermark keyed by session id. */
export interface SessionScanMeta {
  eventCount?: number
  sizeBytes?: number
}

/** Usage and route extracted from one session event. */
export interface ExtractedUsage {
  kind: 'message' | 'attempt'
  usage?: RawTokenUsage
  provider?: string
  model?: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readFiniteNonNegative(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : undefined
}

function readUsage(raw: unknown): RawTokenUsage | undefined {
  if (!isRecord(raw)) return undefined
  const usage: RawTokenUsage = {}
  let any = false
  const fields: ReadonlyArray<readonly [keyof RawTokenUsage, string]> = [
    ['inputTokens', 'inputTokens'],
    ['outputTokens', 'outputTokens'],
    ['cacheReadTokens', 'cacheReadTokens'],
    ['cacheWriteTokens', 'cacheWriteTokens'],
    ['reasoningTokens', 'reasoningTokens'],
  ]
  for (const [target, source] of fields) {
    const value = readFiniteNonNegative(raw[source])
    if (value !== undefined) {
      usage[target] = value
      any = true
    }
  }
  return any ? usage : undefined
}

function readScanNumber(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return undefined
  return Math.floor(value)
}

function cursorMatchesMeta(
  cursor: ReturnType<UsageLedger['getCursor']>,
  meta: SessionScanMeta | undefined,
): boolean {
  if (cursor === undefined || meta === undefined) return false
  if (meta.eventCount !== undefined) return cursor.scannedEventCount === meta.eventCount
  if (meta.sizeBytes !== undefined) return cursor.scannedSizeBytes === meta.sizeBytes
  return false
}

/**
 * Find the last `{ type: 'usage' }` stream chunk's usage.
 * @param stream - `event.data.stream` (compact `AssistantStreamRecord[]`).
 * @returns the last reported usage, if any.
 */
export function lastStreamUsage(stream: unknown): RawTokenUsage | undefined {
  if (!Array.isArray(stream)) return undefined
  for (let index = stream.length - 1; index >= 0; index -= 1) {
    const record: unknown = stream[index]
    if (!isRecord(record) || record.type !== 'chunk') continue
    const chunk = record.chunk
    if (!isRecord(chunk) || chunk.type !== 'usage') continue
    const usage = readUsage(chunk.usage)
    if (usage !== undefined) return usage
  }
  return undefined
}

/**
 * Extract usage and provider/model from an `assistant/message` or
 * `assistant/attempt` event.
 *
 * - `assistant/message`: usage prefers `data.usage`, else the last usage chunk
 *   in `data.stream`; route comes from `data.message.source.{provider,model}`.
 * - `assistant/attempt`: usage comes from the last usage chunk in
 *   `data.stream`; route is left to the session cursor.
 * @param event - session event to inspect.
 * @returns extracted usage/route, or `undefined` for unrelated events.
 */
export function extractUsageFromSessionEvent(event: SessionEventLike): ExtractedUsage | undefined {
  if (event === null || typeof event !== 'object') return undefined
  if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') return undefined
  const data = isRecord(event.data) ? event.data : {}

  if (event.type === 'assistant/message') {
    const usage = readUsage(data.usage) ?? lastStreamUsage(data.stream)
    const message = isRecord(data.message) ? data.message : undefined
    const source = message !== undefined && isRecord(message.source) ? message.source : undefined
    const providerRaw = source !== undefined && typeof source.provider === 'string' ? source.provider.trim() : ''
    const modelRaw = source !== undefined && typeof source.model === 'string' ? source.model.trim() : ''
    const extracted: ExtractedUsage = { kind: 'message' }
    if (usage !== undefined) extracted.usage = usage
    if (providerRaw !== '') extracted.provider = providerRaw
    if (modelRaw !== '') extracted.model = modelRaw
    return extracted
  }

  const usage = lastStreamUsage(data.stream)
  if (usage === undefined) return undefined
  return { kind: 'attempt', usage }
}

export interface UsageIndexerOptions {
  ledger: UsageLedger
  /** Receives per-session read failures and ledger write errors. */
  onError?: (error: unknown) => void
  /**
   * Maximum number of live events kept while history scanning is unavailable.
   * Oldest events are dropped past the cap; a later successful rescan re-reads
   * persisted history. Defaults to {@link DEFAULT_MAX_BUFFERED_EVENTS}.
   */
  maxBufferedEvents?: number
  /**
   * Debounce delay before refreshing a session's persisted watermark through
   * `sessionPersistence.stat`, in milliseconds. Defaults to
   * {@link DEFAULT_WATERMARK_SYNC_DELAY_MS}.
   */
  watermarkSyncDelayMs?: number
  /** Optional initial session-persistence source for live watermark refreshes. */
  persistence?: SessionPersistenceSource
  /**
   * Resolve a raw session cwd to a normalized main-repository workdir.
   * Defaults to the Host filesystem resolver (which also handles `.git`
   * worktree files); tests may inject a pure stub.
   */
  resolveWorkdir?: (raw?: string) => string
}

interface BufferedEvent {
  sessionId: string
  event: SessionEventLike
}

/** Default bound on live events buffered while the cold scan is incomplete. */
export const DEFAULT_MAX_BUFFERED_EVENTS = 10_000

/** Default debounce before syncing a live session's watermark via `stat`. */
export const DEFAULT_WATERMARK_SYNC_DELAY_MS = 2_000

/** Options for {@link UsageIndexer.scanHistory}. */
export interface ScanHistoryOptions {
  /**
   * Re-run a cooling-down history scan even when a previous scan completed
   * (used when `sessionPersistence` becomes available late or is replaced).
   */
  forceRescan?: boolean
}

/** Session-query subset needed for the cold scan (eases tests and stubs). */
export type HistorySource = Pick<SessionQueryEngine, 'listSessions' | 'readSession'>

/**
 * Feeds the ledger from session history and live `session/event` deliveries.
 *
 * Events delivered while the cold scan is running are buffered and processed
 * after the scan, so a live event with a higher seq can never advance the
 * cursor past unread history.
 */
export class UsageIndexer {
  private readonly ledger: UsageLedger
  private readonly onError: ((error: unknown) => void) | undefined
  private readonly maxBufferedEvents: number
  private readonly watermarkSyncDelayMs: number
  private readonly abortController = new AbortController()
  private readonly buffer: BufferedEvent[] = []
  private readonly failedSessionIds = new Set<string>()
  private readonly watermarkTimers = new Map<string, ReturnType<typeof setTimeout>>()
  private readonly latestWatermarkRequest = new Map<string, number>()
  private readonly sessionWorkdirs = new Map<string, string>()
  private readonly resolveWorkdir: (raw?: string) => string
  private persistence: SessionPersistenceSource | undefined
  private watermarkEpoch = 0
  private watermarkRequestSeq = 0
  private listFailed = false
  private scanning = false
  private scanCompleted = false
  private scannedSessions = 0
  private lastEventAtValue: number | null = null
  private stopped = false

  constructor(options: UsageIndexerOptions) {
    this.ledger = options.ledger
    this.onError = options.onError
    const configured = options.maxBufferedEvents
    this.maxBufferedEvents = typeof configured === 'number' && Number.isFinite(configured) && configured >= 0
      ? Math.floor(configured)
      : DEFAULT_MAX_BUFFERED_EVENTS
    const configuredDelay = options.watermarkSyncDelayMs
    this.watermarkSyncDelayMs =
      typeof configuredDelay === 'number' && Number.isFinite(configuredDelay) && configuredDelay >= 0
        ? Math.floor(configuredDelay)
        : DEFAULT_WATERMARK_SYNC_DELAY_MS
    this.persistence = options.persistence
    this.resolveWorkdir = options.resolveWorkdir ?? defaultResolveWorkdir
  }

  /** Update the optional session-persistence source used for live `stat` syncs. */
  setPersistence(persistence: SessionPersistenceSource | undefined): void {
    this.persistence = persistence
    this.invalidateWatermarks()
  }

  /** Current indexer status for the `indexer.status` RPC. */
  get status(): IndexerStatus {
    return {
      ready: this.scanCompleted && !this.stopped,
      scannedSessions: this.scannedSessions,
      bucketCount: this.ledger.bucketCount,
      lastEventAt: this.lastEventAtValue,
    }
  }

  /** Current indexer status; alias of {@link status} for callers. */
  getStatus(): IndexerStatus {
    return this.status
  }

  /** Stop accepting new work and abort the in-flight history scan. */
  stop(): void {
    this.stopped = true
    this.abortController.abort()
    this.invalidateWatermarks()
    for (const timer of this.watermarkTimers.values()) clearTimeout(timer)
    this.watermarkTimers.clear()
  }

  /**
   * Handle one live `session/event`.
   * @param session - owning session.
   * @param event - appended session event.
   */
  onSessionEvent(session: SessionLike, event: SessionEventLike): void {
    if (this.stopped) return
    this.rememberSessionWorkdir(session)
    if (this.scanning || this.listFailed || this.failedSessionIds.has(session.id)) {
      this.bufferEvent(session.id, event)
      return
    }
    this.dispatch(session.id, event)
    if (this.scanCompleted) this.scheduleWatermarkSync(session.id)
  }

  private bufferEvent(sessionId: string, event: SessionEventLike): void {
    if (this.maxBufferedEvents <= 0) return
    while (this.buffer.length >= this.maxBufferedEvents) {
      this.buffer.shift()
    }
    this.buffer.push({ sessionId, event })
  }

  /**
   * Cold-scan every persisted/live session once, skipping events already
   * accounted for via ledger cursors.
   * @param source - session query service (`listSessions` / `readSession`).
   * @param persistence - optional session-persistence service; when available,
   *   unchanged non-live sessions are skipped using their persisted watermark.
   * @param options - pass `forceRescan: true` to re-run after a completed scan.
   */
  async scanHistory(
    source: HistorySource,
    persistence?: SessionPersistenceSource,
    options: ScanHistoryOptions = {},
  ): Promise<void> {
    if (persistence !== undefined) this.setPersistence(persistence)
    if (this.scanning || this.stopped) return
    if (this.scanCompleted && options.forceRescan !== true) return
    if (options.forceRescan === true) this.scanCompleted = false
    this.scanning = true
    this.invalidateWatermarks()
    const activePersistence = persistence ?? this.persistence
    const pendingWatermarks: Promise<void>[] = []
    const workdirBackfill = this.ledger.needsWorkdirBackfill
    let backfillStarted = false
    let backfillFailed = false
    try {
      let records: Awaited<ReturnType<HistorySource['listSessions']>> = []
      try {
        records = await source.listSessions(this.abortController.signal)
        this.listFailed = false
      } catch (error) {
        if (!this.abortController.signal.aborted) {
          this.listFailed = true
          this.onError?.(error)
        }
      }
      if (!this.listFailed && !this.abortController.signal.aborted) {
        if (workdirBackfill) {
          try {
            await this.ledger.startWorkdirBackfill()
            backfillStarted = true
          } catch (error) {
            backfillFailed = true
            this.onError?.(error)
          }
        }
        if (!backfillFailed) {
          const persistedMeta = await this.listPersistedMeta(activePersistence)
          const listedSessionIds = new Set<string>()
          for (const record of records) {
            if (this.abortController.signal.aborted) break
            const sessionId = record.header.id
            listedSessionIds.add(sessionId)
            this.scannedSessions += 1
            const meta = persistedMeta.get(sessionId)
            const cursor = this.ledger.getCursor(sessionId)
            const headerCwd = this.cwdFromHeader(record.header)
            this.sessionWorkdirs.set(sessionId, this.resolveWorkdir(headerCwd))
            if (
              !workdirBackfill
              && !this.failedSessionIds.has(sessionId)
              && !record.live
              && record.persisted !== false
              && cursorMatchesMeta(cursor, meta)
            ) {
              continue
            }
            try {
              const snapshot = await source.readSession(sessionId)
              if (this.abortController.signal.aborted) break
              if (headerCwd === undefined) {
                const snapshotCwd = this.cwdFromHeader((snapshot as { session?: unknown }).session)
                if (snapshotCwd !== undefined) {
                  this.sessionWorkdirs.set(sessionId, this.resolveWorkdir(snapshotCwd))
                }
              }
              const events = [...snapshot.events].sort((left, right) => left.seq - right.seq)
              for (const event of events) {
                if (this.abortController.signal.aborted) break
                this.dispatch(sessionId, event)
              }
              if (this.abortController.signal.aborted) break
              this.failedSessionIds.delete(sessionId)
              if (meta !== undefined) {
                pendingWatermarks.push(
                  this.ledger.markSessionScanned(sessionId, meta).catch((error: unknown) => {
                    if (!this.abortController.signal.aborted) this.onError?.(error)
                  }),
                )
              }
            } catch (error) {
              if (!this.abortController.signal.aborted) {
                this.failedSessionIds.add(sessionId)
                this.onError?.(error)
              }
            }
          }
          // A session deleted since its failed read is no longer listed: drop its
          // failure mark so any buffered live events for it can drain.
          if (!this.abortController.signal.aborted) {
            for (const failedId of [...this.failedSessionIds]) {
              if (!listedSessionIds.has(failedId)) this.failedSessionIds.delete(failedId)
            }
          }
          await Promise.all(pendingWatermarks)
          if (
            backfillStarted
            && !this.abortController.signal.aborted
            && !this.listFailed
            && this.failedSessionIds.size === 0
          ) {
            try {
              await this.ledger.commitWorkdirBackfill()
            } catch (error) {
              backfillFailed = true
              this.onError?.(error)
            }
          }
        }
      }
    } finally {
      if (backfillStarted && this.ledger.isBackfilling) {
        try {
          await this.ledger.abortWorkdirBackfill()
        } catch (error) {
          if (!this.abortController.signal.aborted) this.onError?.(error)
        }
      }
      // Only drain buffered live events when the listing succeeded; sessions
      // whose history could not be read keep their events buffered so their
      // cursors never advance past unread history.
      if (!this.abortController.signal.aborted && !this.listFailed && !backfillFailed) {
        this.drainBuffer()
      }
      this.scanning = false
      this.invalidateWatermarks()
      this.scanCompleted = !this.abortController.signal.aborted
        && !this.listFailed
        && !backfillFailed
        && this.failedSessionIds.size === 0
    }
  }

  private drainBuffer(): void {
    if (this.stopped) return
    const batch = this.buffer.splice(0, this.buffer.length)
    const preserved: BufferedEvent[] = []
    for (let index = 0; index < batch.length; index += 1) {
      const item = batch[index] as BufferedEvent
      if (this.stopped) {
        preserved.push(...batch.slice(index))
        break
      }
      if (this.failedSessionIds.has(item.sessionId)) {
        preserved.push(item)
        continue
      }
      this.dispatch(item.sessionId, item.event)
    }
    // Preserved events came from older buffered batches; keep them ahead of
    // anything appended while draining.
    if (preserved.length > 0) this.buffer.unshift(...preserved)
  }

  private cwdFromHeader(header: unknown): string | undefined {
    if (typeof header !== 'object' || header === null) return undefined
    const cwd = (header as { cwd?: unknown }).cwd
    return typeof cwd === 'string' ? cwd : undefined
  }

  private rememberSessionWorkdir(session: SessionLike): void {
    const cwd = this.cwdFromHeader(session.header)
    if (cwd === undefined) return
    this.sessionWorkdirs.set(session.id, this.resolveWorkdir(cwd))
  }

  private async listPersistedMeta(persistence?: SessionPersistenceSource): Promise<Map<string, SessionScanMeta>> {
    const metas = new Map<string, SessionScanMeta>()
    if (persistence === undefined || typeof persistence.list !== 'function') return metas
    try {
      const snapshots = await persistence.list({ signal: this.abortController.signal })
      for (const snapshot of snapshots ?? []) {
        const id = snapshot?.header?.id
        if (typeof id !== 'string' || id === '') continue
        const eventCount = readScanNumber(snapshot.eventCount)
        const sizeBytes = readScanNumber(snapshot.sizeBytes)
        metas.set(id, {
          ...(eventCount === undefined ? {} : { eventCount }),
          ...(sizeBytes === undefined ? {} : { sizeBytes }),
        })
      }
    } catch (error) {
      // Optional metadata is an optimization only: fail open to a full scan.
      if (!this.abortController.signal.aborted) this.onError?.(error)
      return new Map()
    }
    return metas
  }

  private scheduleWatermarkSync(sessionId: string): void {
    const existing = this.watermarkTimers.get(sessionId)
    if (existing !== undefined) clearTimeout(existing)
    const timer = setTimeout(() => {
      this.watermarkTimers.delete(sessionId)
      void this.syncWatermark(sessionId).catch(() => undefined)
    }, this.watermarkSyncDelayMs)
    timer.unref?.()
    this.watermarkTimers.set(sessionId, timer)
  }

  private invalidateWatermarks(): void {
    this.watermarkEpoch += 1
    this.latestWatermarkRequest.clear()
  }

  private canSyncWatermark(sessionId: string): boolean {
    return !this.stopped && !this.scanning && !this.listFailed && !this.failedSessionIds.has(sessionId)
  }

  private async syncWatermark(sessionId: string): Promise<void> {
    if (!this.canSyncWatermark(sessionId)) return
    const persistence = this.persistence
    if (persistence === undefined || typeof persistence.stat !== 'function') return
    const epoch = this.watermarkEpoch
    const requestId = ++this.watermarkRequestSeq
    this.latestWatermarkRequest.set(sessionId, requestId)
    const isLatest = (): boolean => this.latestWatermarkRequest.get(sessionId) === requestId
    let snapshot: { eventCount?: number; sizeBytes?: number } | undefined | null
    try {
      snapshot = await persistence.stat(sessionId, { signal: this.abortController.signal })
    } catch {
      // Watermark sync is a best-effort optimization; stat failures are silent.
      if (isLatest()) this.latestWatermarkRequest.delete(sessionId)
      return
    }
    if (!isLatest()) return
    if (epoch !== this.watermarkEpoch || !this.canSyncWatermark(sessionId)) {
      this.latestWatermarkRequest.delete(sessionId)
      return
    }
    this.latestWatermarkRequest.delete(sessionId)
    if (snapshot === undefined || snapshot === null) return
    const eventCount = readScanNumber(snapshot.eventCount)
    const sizeBytes = readScanNumber(snapshot.sizeBytes)
    if (eventCount === undefined && sizeBytes === undefined) return
    try {
      await this.ledger.markSessionScanned(sessionId, {
        ...(eventCount === undefined ? {} : { eventCount }),
        ...(sizeBytes === undefined ? {} : { sizeBytes }),
      })
    } catch (error) {
      if (!this.stopped && !this.abortController.signal.aborted) this.onError?.(error)
    }
  }

  private dispatch(sessionId: string, event: SessionEventLike): void {
    if (this.stopped) return
    const extracted = extractUsageFromSessionEvent(event)
    if (extracted === undefined) return

    if (extracted.usage !== undefined) {
      if (Number.isFinite(event.time) && (this.lastEventAtValue === null || event.time > this.lastEventAtValue)) {
        this.lastEventAtValue = event.time
      }
      const workdir = this.sessionWorkdirs.get(sessionId) ?? ''
      void this.ledger.recordEvent({
        sessionId,
        seq: event.seq,
        time: event.time,
        ...(extracted.provider === undefined ? {} : { provider: extracted.provider }),
        ...(extracted.model === undefined ? {} : { model: extracted.model }),
        ...(workdir === '' ? {} : { workdir }),
        usage: extracted.usage,
      }).catch((error: unknown) => this.onError?.(error))
      return
    }

    if (extracted.provider !== undefined || extracted.model !== undefined) {
      void this.ledger.observeRoute(sessionId, extracted.provider, extracted.model, event.seq)
        .catch((error: unknown) => this.onError?.(error))
    }
  }
}
