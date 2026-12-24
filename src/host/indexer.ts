/**
 * Session usage extraction and indexing: cold history scan plus live
 * `session/event` increments feeding the independent ledger.
 */

import { createHash } from 'node:crypto'
import type { SessionQueryEngine } from '@deepseek-ai/dsh-session-query'
import type { IndexerStatus, RawTokenUsage, ReplacementSlot, SessionCursor } from '../shared/types.ts'
import {
  HOUR_MS,
  UNKNOWN_MODEL,
  UNKNOWN_PROVIDER,
  usageEventFingerprint,
  type UsageLedger,
} from './ledger.ts'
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
  header?: { cwd?: string; isSeeded?: boolean }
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
  kind: 'message' | 'attempt' | 'retry'
  usage?: RawTokenUsage
  provider?: string
  model?: string
  /** Turn/step coordinates of an Assistant settlement or retry event. */
  turn?: number
  step?: number
  /**
   * True for an `assistant/attempt` whose stream reached a `finish` chunk,
   * which closes the token-meter replacement slot (DSH 0.4.0-alpha.1).
   */
  closesReplacement?: boolean
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

interface SessionHeaderView {
  cwd?: string
  isSeeded?: boolean
  parentSession?: string
}

/** Read the header fields the indexer uses without trusting the caller's type shape. */
function readSessionHeaderView(header: unknown): SessionHeaderView {
  if (!isRecord(header)) return {}
  const view: SessionHeaderView = {}
  if (typeof header.cwd === 'string') view.cwd = header.cwd
  if (typeof header.isSeeded === 'boolean') view.isSeeded = header.isSeeded
  if (typeof header.parentSession === 'string' && header.parentSession.trim() !== '') {
    view.parentSession = header.parentSession
  }
  return view
}

/** Deterministic JSON for fingerprinting event payloads (object keys sorted). */
function canonicalJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(item => canonicalJson(item) ?? null)
  if (!isRecord(value)) {
    if (typeof value === 'number' && !Number.isFinite(value)) return String(value)
    if (typeof value === 'bigint') return value.toString()
    return value
  }
  const result: Record<string, unknown> = {}
  for (const key of Object.keys(value).sort()) {
    const item = value[key]
    if (item === undefined) continue
    result[key] = canonicalJson(item)
  }
  return result
}

/**
 * Stable short fingerprint of a session's `seq=0` event.
 * Fork children inherit the same prefix slice, so equal fingerprints identify
 * sessions in one fork tree even when `parentSession` is absent (ordinary forks).
 * @param events - session events; only the `seq=0` event participates.
 * @returns the first 16 hex characters of the SHA-256 digest, or `undefined`
 *   when the session has no `seq=0` event or that event is not serializable.
 */
export function seedFingerprintFromEvents(events: readonly SessionEventLike[]): string | undefined {
  const first = events.find(event => event.seq === 0)
  if (first === undefined) return undefined
  let content: string
  try {
    content = JSON.stringify(canonicalJson(first.data)) ?? 'null'
  } catch {
    return undefined
  }
  const payload = `${first.time}\n${first.type}\n${content}`
  return createHash('sha256').update(payload).digest('hex').slice(0, 16)
}

/**
 * Event-identity fingerprint for one usage-bearing session event, matching the
 * identity `UsageLedger.recordEvent` computes from the same fields.
 * @param event - session event to identify.
 * @returns the fingerprint, or `undefined` for non-usage events.
 */
function eventUsageFingerprint(event: SessionEventLike): string | undefined {
  if (!Number.isFinite(event.seq)) return undefined
  const extracted = extractUsageFromSessionEvent(event)
  if (extracted === undefined || extracted.kind === 'retry' || extracted.usage === undefined) return undefined
  return usageEventFingerprint({
    seq: event.seq,
    time: event.time,
    type: event.type,
    ...(extracted.turn === undefined ? {} : { turn: extracted.turn }),
    ...(extracted.step === undefined ? {} : { step: extracted.step }),
    usage: extracted.usage,
    finish: extracted.closesReplacement === true,
    ...(extracted.provider === undefined ? {} : { provider: extracted.provider }),
    ...(extracted.model === undefined ? {} : { model: extracted.model }),
  })
}

function readFiniteNonNegative(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : undefined
}

function readCoordinate(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : undefined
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

function isSessionNotFoundError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  return (error as { code?: unknown }).code === 'SESSION_QUERY_SESSION_NOT_FOUND'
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
 * Whether an embedded Assistant stream reached a `finish` chunk.
 * @param stream - `event.data.stream` (compact `AssistantStreamRecord[]`).
 * @returns true when any `finish` chunk is present.
 */
export function streamHasFinish(stream: unknown): boolean {
  if (!Array.isArray(stream)) return false
  for (let index = stream.length - 1; index >= 0; index -= 1) {
    const record: unknown = stream[index]
    if (!isRecord(record) || record.type !== 'chunk') continue
    const chunk = record.chunk
    if (isRecord(chunk) && chunk.type === 'finish') return true
  }
  return false
}

function readTurnStep(data: Record<string, unknown>): { turn?: number; step?: number } {
  const turn = readCoordinate(data.turn)
  const step = readCoordinate(data.step)
  return {
    ...(turn === undefined ? {} : { turn }),
    ...(step === undefined ? {} : { step }),
  }
}

/**
 * Extract usage and provider/model from an `assistant/message` or
 * `assistant/attempt` event, or retry coordinates from `llm/retry-started`.
 *
 * - `assistant/message`: usage prefers `data.usage`, else the last usage chunk
 *   in `data.stream`; route comes from `data.message.source.{provider,model}`.
 * - `assistant/attempt`: usage comes from the last usage chunk in
 *   `data.stream`; route is left to the session cursor. An attempt whose
 *   stream contains a `finish` chunk reports `closesReplacement: true`.
 * - `llm/retry-started`: `{ kind: 'retry', turn, step }` with no usage.
 * @param event - session event to inspect.
 * @returns extracted usage/route, or `undefined` for unrelated events.
 */
export function extractUsageFromSessionEvent(event: SessionEventLike): ExtractedUsage | undefined {
  if (event === null || typeof event !== 'object') return undefined
  if (event.type === 'llm/retry-started') {
    const data = isRecord(event.data) ? event.data : {}
    const coords = readTurnStep(data)
    if (coords.turn === undefined || coords.step === undefined) return undefined
    return { kind: 'retry', turn: coords.turn, step: coords.step }
  }
  if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') return undefined
  const data = isRecord(event.data) ? event.data : {}
  const coords = readTurnStep(data)

  if (event.type === 'assistant/message') {
    const usage = readUsage(data.usage) ?? lastStreamUsage(data.stream)
    const message = isRecord(data.message) ? data.message : undefined
    const source = message !== undefined && isRecord(message.source) ? message.source : undefined
    const providerRaw = source !== undefined && typeof source.provider === 'string' ? source.provider.trim() : ''
    const modelRaw = source !== undefined && typeof source.model === 'string' ? source.model.trim() : ''
    const extracted: ExtractedUsage = { kind: 'message', ...coords }
    if (usage !== undefined) extracted.usage = usage
    if (providerRaw !== '') extracted.provider = providerRaw
    if (modelRaw !== '') extracted.model = modelRaw
    return extracted
  }

  const usage = lastStreamUsage(data.stream)
  if (usage === undefined) return undefined
  return {
    kind: 'attempt',
    usage,
    ...coords,
    ...(streamHasFinish(data.stream) ? { closesReplacement: true } : {}),
  }
}

function fullUsage(usage: RawTokenUsage): Required<RawTokenUsage> {
  return {
    inputTokens: usage.inputTokens ?? 0,
    outputTokens: usage.outputTokens ?? 0,
    cacheReadTokens: usage.cacheReadTokens ?? 0,
    cacheWriteTokens: usage.cacheWriteTokens ?? 0,
    reasoningTokens: usage.reasoningTokens ?? 0,
  }
}

/**
 * Rebuild only the active replacement slot at `lastSeq` for a legacy cursor
 * by replaying its already-accounted events. Nothing is recorded into a
 * bucket, so events at or before `lastSeq` are never counted a second time.
 * @param events - session history sorted by `seq`.
 * @param lastSeq - highest accounted seq on the legacy cursor.
 * @param workdir - normalized session workdir recorded on the slot.
 * @param skippedInheritedSeqs - inherited events already accounted by another
 *   session; they provide route context but never enter this session's slot.
 * @returns the active slot at `lastSeq`, or `undefined` when closed/absent.
 */
function deriveLegacyReplacementSlot(
  events: readonly SessionEventLike[],
  lastSeq: number,
  workdir: string,
  skippedInheritedSeqs?: ReadonlySet<number>,
): ReplacementSlot | undefined {
  let provider: string | undefined
  let model: string | undefined
  let replacement: ReplacementSlot | undefined
  for (const event of events) {
    if (!Number.isFinite(event.seq) || event.seq > lastSeq) continue
    const extracted = extractUsageFromSessionEvent(event)
    if (extracted === undefined) continue
    const skipSlot = skippedInheritedSeqs?.has(event.seq) === true
    if (extracted.kind === 'retry') {
      if (
        !skipSlot
        && replacement !== undefined
        && extracted.turn === replacement.turn
        && extracted.step === replacement.step
      ) {
        replacement = undefined
      }
      continue
    }
    if (extracted.provider !== undefined) provider = extracted.provider
    if (extracted.model !== undefined) model = extracted.model
    // A covered inherited event still supplies route context, but it must not
    // update or replace this session's own replacement slot.
    if (skipSlot) continue
    if (extracted.usage === undefined) continue
    if (extracted.turn === undefined || extracted.step === undefined) continue
    if (extracted.closesReplacement === true) {
      replacement = undefined
      continue
    }
    if (!Number.isFinite(event.time)) continue
    replacement = {
      turn: extracted.turn,
      step: extracted.step,
      usage: fullUsage(extracted.usage),
      hourEpochMs: Math.floor(event.time / HOUR_MS) * HOUR_MS,
      provider: extracted.provider ?? provider ?? UNKNOWN_PROVIDER,
      model: extracted.model ?? model ?? UNKNOWN_MODEL,
      ...(workdir === '' ? {} : { workdir }),
    }
  }
  return replacement
}

function needsLegacyReplacementRebuild(cursor: SessionCursor | undefined): boolean {
  return cursor !== undefined && cursor.lastSeq >= 0 && cursor.replacementTracked !== true
}

export interface UsageIndexerOptions {
  ledger: UsageLedger
  /** Receives per-session read failures and ledger write errors. */
  onError?: (error: unknown) => void
  /**
   * Maximum number of live events kept while history scanning is unavailable.
   * Oldest events are dropped past the cap, marking their session as
   * overflowed so its complete persisted history is re-read after the scan.
   * Defaults to {@link DEFAULT_MAX_BUFFERED_EVENTS}.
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

/** Maximum full-history rereads attempted for overflowed sessions per scan. */
const MAX_OVERFLOW_RESCAN_PASSES = 3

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
  /**
   * Sessions whose buffered live events were dropped, mapped to the highest
   * dropped event `seq`. Live accounting stays paused until a reread covers it.
   */
  private readonly overflowedSessions = new Map<string, number>()
  /** Monotonic drop counter per overflowed session, used to detect drops during a reread. */
  private readonly overflowGenerations = new Map<string, number>()
  private readonly watermarkTimers = new Map<string, ReturnType<typeof setTimeout>>()
  private readonly latestWatermarkRequest = new Map<string, number>()
  private readonly sessionWorkdirs = new Map<string, string>()
  /** `seq=0` tree fingerprint per session, learned from scans or live seq 0. */
  private readonly sessionSeedFingerprints = new Map<string, string>()
  /** Session header's fork-lineage flag, learned from scans or live events. */
  private readonly sessionSeededFlags = new Map<string, boolean>()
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
    if (event.seq === 0) {
      const seedFingerprint = seedFingerprintFromEvents([event])
      if (seedFingerprint !== undefined) {
        this.sessionSeedFingerprints.set(session.id, seedFingerprint)
      }
    }
    if (typeof session.header?.isSeeded === 'boolean') {
      this.sessionSeededFlags.set(session.id, session.header.isSeeded)
    }
    if (
      this.scanning
      || this.listFailed
      || this.failedSessionIds.has(session.id)
      || this.overflowedSessions.has(session.id)
      // A legacy ledger waiting for its workdir backfill must not let live
      // events advance the old cursors; they drain only after the commit.
      || this.ledger.needsWorkdirBackfill
    ) {
      this.bufferEvent(session.id, event)
      return
    }
    this.dispatch(session.id, event)
    if (this.scanCompleted) this.scheduleWatermarkSync(session.id)
  }

  private bufferEvent(sessionId: string, event: SessionEventLike): void {
    if (this.maxBufferedEvents <= 0) {
      this.markSessionOverflow(sessionId, event.seq)
      return
    }
    while (this.buffer.length >= this.maxBufferedEvents) {
      const dropped = this.buffer.shift()
      if (dropped !== undefined) this.markSessionOverflow(dropped.sessionId, dropped.event.seq)
    }
    this.buffer.push({ sessionId, event })
  }

  private markSessionOverflow(sessionId: string, droppedSeq: number): void {
    const prev = this.overflowedSessions.get(sessionId)
    const nextMax = Number.isFinite(droppedSeq)
      ? (prev === undefined ? droppedSeq : Math.max(prev, droppedSeq))
      : (prev ?? -Infinity)
    this.overflowedSessions.set(sessionId, nextMax)
    this.overflowGenerations.set(sessionId, (this.overflowGenerations.get(sessionId) ?? 0) + 1)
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
    let backfillCommitted = false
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
            await this.ledger.startWorkdirBackfill(new Set(records.map(record => record.header.id)))
            backfillStarted = true
          } catch (error) {
            backfillFailed = true
            this.onError?.(error)
          }
        }
        if (!backfillFailed) {
          const persistedMeta = await this.listPersistedMeta(activePersistence)
          const listedSessionIds = new Set<string>()
          const hasSeededRecords = records.some(
            record => readSessionHeaderView(record.header).isSeeded === true,
          )
          // Scan non-seeded ancestors before seeded forks so a present parent
          // accounts the shared prefix (and records its `seq=0` fingerprint)
          // before any child decides whether that prefix still needs backfill.
          const orderedRecords = [...records].sort(
            (left, right) =>
              Number(readSessionHeaderView(left.header).isSeeded === true)
              - Number(readSessionHeaderView(right.header).isSeeded === true),
          )
          for (const record of orderedRecords) {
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
              && !needsLegacyReplacementRebuild(cursor)
              // A cursor written before fork deduplication lacks the per-event
              // fingerprint marker (and usually the `seq=0` fingerprint). Once
              // any seeded session is present, reread it once so existing
              // ancestors can deduplicate shared events; with no forks in the
              // corpus the old skip behavior stays.
              && (!hasSeededRecords || cursor?.accountedEventFingerprints !== undefined)
              // A seeded session must have checked its inherited prefix even
              // when live events already advanced `lastSeq`.
              && (readSessionHeaderView(record.header).isSeeded !== true || cursor?.inheritedChecked === true)
            ) {
              continue
            }
            try {
              await this.readAndRecordHistory(source, sessionId, headerCwd, record.header)
              if (this.abortController.signal.aborted) break
              this.failedSessionIds.delete(sessionId)
              if (meta !== undefined && !this.overflowedSessions.has(sessionId)) {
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
          // Overflowed sessions dropped live events that now exist in persisted
          // history: reread their full log and account every event in order
          // before resuming live accounting.
          if (!this.abortController.signal.aborted) {
            await this.rescanOverflowedSessions(source)
          }
          // A session deleted since its failed read is no longer listed: drop its
          // failure mark so any buffered live events for it can drain.
          if (!this.abortController.signal.aborted) {
            this.pruneMissingSessions(listedSessionIds)
          }
          await Promise.all(pendingWatermarks)
          if (
            backfillStarted
            && !this.abortController.signal.aborted
            && !this.listFailed
            && this.failedSessionIds.size === 0
            && this.overflowedSessions.size === 0
          ) {
            try {
              await this.ledger.commitWorkdirBackfill()
              backfillCommitted = true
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
      // Never drain live events into the old ledger while a workdir backfill
      // is uncommitted: doing so advances old cursors and makes the next retry
      // deduct events that belong to the rebuilt ledger. After a successful
      // commit (or when no backfill is pending), buffered events drain; events
      // of failed or still-overflowed sessions stay buffered so their cursors
      // never advance past unread history.
      const backfillHold = backfillStarted
        ? !backfillCommitted
        : this.ledger.needsWorkdirBackfill
      if (!this.abortController.signal.aborted && !this.listFailed && !backfillFailed && !backfillHold) {
        this.drainBuffer()
      }
      this.scanning = false
      this.invalidateWatermarks()
      this.scanCompleted = !this.abortController.signal.aborted
        && !this.listFailed
        && !backfillFailed
        && this.failedSessionIds.size === 0
        && this.overflowedSessions.size === 0
        && !this.ledger.needsWorkdirBackfill
    }
  }

  private async readAndRecordHistory(
    source: HistorySource,
    sessionId: string,
    headerCwd: string | undefined,
    listedHeader?: unknown,
  ): Promise<number | undefined> {
    // Live-buffered ids are plain strings; the history source brands its ids.
    const snapshot = await source.readSession(sessionId as Parameters<HistorySource['readSession']>[0])
    if (this.abortController.signal.aborted) return undefined
    const snapshotHeader = readSessionHeaderView((snapshot as { session?: unknown }).session)
    if (headerCwd === undefined) {
      if (snapshotHeader.cwd !== undefined) {
        this.sessionWorkdirs.set(sessionId, this.resolveWorkdir(snapshotHeader.cwd))
      }
    }
    const listedView = readSessionHeaderView(listedHeader)
    const parentSession = snapshotHeader.parentSession ?? listedView.parentSession
    const events = [...snapshot.events].sort((left, right) => left.seq - right.seq)
    const seedFingerprint = seedFingerprintFromEvents(events)
    if (seedFingerprint !== undefined) this.sessionSeedFingerprints.set(sessionId, seedFingerprint)
    const inheritedEventCount = readScanNumber((snapshot as { inheritedEventCount?: unknown }).inheritedEventCount) ?? 0
    const isSeeded = snapshotHeader.isSeeded ?? listedView.isSeeded ?? inheritedEventCount > 0
    this.sessionSeededFlags.set(sessionId, isSeeded)
    const recordedCursor = this.ledger.getCursor(sessionId)
    const inheritedCheckNeeded = inheritedEventCount > 0 && recordedCursor?.inheritedChecked !== true
    const isolatedPrefixLimit = inheritedCheckNeeded && recordedCursor !== undefined
      ? Math.min(inheritedEventCount, Math.max(0, recordedCursor.lastSeq))
      : 0

    // Legacy parent cursors predating per-event fingerprints can still vouch
    // for the inherited prefix through `lastSeq`, but only when that parent is
    // not being rebuilt in this pass (an in-list parent will be rescanned).
    let legacyCoveredThrough = 0
    if (inheritedEventCount > 0 && parentSession !== undefined && parentSession !== sessionId) {
      const parentCursor = this.ledger.isBackfilling
        ? this.ledger.backfillRetainedCursor(parentSession)
        : this.ledger.getCursor(parentSession)
      if (parentCursor !== undefined && parentCursor.accountedEventFingerprints === undefined) {
        legacyCoveredThrough = Math.min(inheritedEventCount, parentCursor.lastSeq + 1)
      }
    }

    // Inherited events already covered by another session's fingerprints (or
    // by a retained legacy ancestor cursor) supply route context but must not
    // enter this session's replacement slot.
    const coveredInheritedSeqs = new Set<number>()
    if (inheritedEventCount > 0) {
      for (const event of events) {
        if (!Number.isFinite(event.seq) || event.seq >= inheritedEventCount) continue
        if (event.seq < legacyCoveredThrough) {
          coveredInheritedSeqs.add(event.seq)
          continue
        }
        if (seedFingerprint === undefined) continue
        const eventFingerprint = eventUsageFingerprint(event)
        if (
          eventFingerprint !== undefined
          && this.ledger.isUsageEventAccountedElsewhere(seedFingerprint, eventFingerprint, sessionId, isSeeded)
        ) {
          coveredInheritedSeqs.add(event.seq)
        }
      }
    }

    // A legacy cursor has already accounted every usage event through its
    // `lastSeq`; materialize those event fingerprints once so new forks can
    // deduplicate against it. Applied after the scan loop so inherited events
    // are still checked for route context first.
    let legacyEventFingerprints: string[] | undefined
    if (
      recordedCursor !== undefined
      && recordedCursor.accountedEventFingerprints === undefined
      && recordedCursor.lastSeq >= 0
      && !this.ledger.isBackfilling
      && !this.ledger.needsWorkdirBackfill
    ) {
      legacyEventFingerprints = []
      for (const event of events) {
        if (!Number.isFinite(event.seq) || event.seq > recordedCursor.lastSeq) continue
        const eventFingerprint = eventUsageFingerprint(event)
        if (eventFingerprint !== undefined && !legacyEventFingerprints.includes(eventFingerprint)) {
          legacyEventFingerprints.push(eventFingerprint)
        }
      }
    }
    if (legacyEventFingerprints !== undefined) {
      // Publish the old cursor's accounted event identities before replaying
      // the log so the inherited-prefix check cannot count them a second time.
      void this.ledger
        .noteSessionIdentity(sessionId, {
          ...(seedFingerprint === undefined ? {} : { seedFingerprint }),
          accountedEventFingerprints: legacyEventFingerprints,
        })
        .catch((error: unknown) => {
          if (!this.abortController.signal.aborted) this.onError?.(error)
        })
    }
    if (
      recordedCursor !== undefined
      && needsLegacyReplacementRebuild(recordedCursor)
      && !this.ledger.isBackfilling
      && !this.ledger.needsWorkdirBackfill
    ) {
      // A pre-slot cursor only needs its active slot reconstructed; events at
      // or before `lastSeq` stay skipped by `recordEvent`, so replaying history
      // cannot double count (or deduct the bucket of a deleted session).
      const workdir = this.sessionWorkdirs.get(sessionId) ?? ''
      const replacement = deriveLegacyReplacementSlot(
        events,
        recordedCursor.lastSeq,
        workdir,
        coveredInheritedSeqs,
      )
      void this.ledger
        .adoptLegacyReplacementSlot(sessionId, recordedCursor.lastSeq, replacement)
        .catch((error: unknown) => {
          if (!this.abortController.signal.aborted) this.onError?.(error)
        })
    }
    let maxReadSeq: number | undefined
    const hasIsolatedPrefix = isolatedPrefixLimit > 0
    if (hasIsolatedPrefix) this.ledger.beginIsolatedPrefixReplay(sessionId)
    try {
      for (const event of events) {
        if (this.abortController.signal.aborted) break
        if (Number.isFinite(event.seq)) {
          maxReadSeq = maxReadSeq === undefined ? event.seq : Math.max(maxReadSeq, event.seq)
        }
        const isolatedPrefix = Number.isFinite(event.seq) && event.seq < isolatedPrefixLimit
        if (Number.isFinite(event.seq) && event.seq < legacyCoveredThrough) {
          // A retained legacy ancestor cursor vouches for this inherited event:
          // advance the cursor/route only, without adding usage.
          this.dispatch(sessionId, event, {
            skipAccounting: true,
            ...(isolatedPrefix ? { isolatedPrefix: true } : {}),
          })
          continue
        }
        if (inheritedCheckNeeded && Number.isFinite(event.seq) && event.seq < inheritedEventCount) {
          // The inherited prefix was never checked for this session (e.g. live
          // events advanced lastSeq first); allow events below lastSeq so missing
          // prefix usage is accounted exactly once.
          this.dispatch(sessionId, event, {
            allowBelowLastSeq: true,
            ...(isolatedPrefix ? { isolatedPrefix: true } : {}),
          })
          continue
        }
        this.dispatch(sessionId, event)
      }
    } finally {
      if (hasIsolatedPrefix) this.ledger.endIsolatedPrefixReplay(sessionId)
    }
    if (!this.abortController.signal.aborted) {
      void this.ledger
        .noteSessionIdentity(sessionId, {
          ...(seedFingerprint === undefined ? {} : { seedFingerprint }),
          accountedEventFingerprints: legacyEventFingerprints ?? [],
          inheritedChecked: true,
          isSeeded,
        })
        .catch((error: unknown) => {
          if (!this.abortController.signal.aborted) this.onError?.(error)
        })
    }
    return maxReadSeq
  }

  /**
   * Reread and account the full persisted history of every overflowed session.
   * A session leaves the overflow map only after a complete reread that both
   * covers its highest dropped `seq` and saw no newer drop, or when the history
   * source explicitly confirms the session no longer exists.
   */
  private async rescanOverflowedSessions(source: HistorySource): Promise<void> {
    for (let pass = 0; pass < MAX_OVERFLOW_RESCAN_PASSES; pass += 1) {
      if (this.overflowedSessions.size === 0 || this.abortController.signal.aborted) return
      for (const sessionId of [...this.overflowedSessions.keys()]) {
        if (this.abortController.signal.aborted) return
        if (this.failedSessionIds.has(sessionId)) continue
        // Read both watermark and generation right before awaiting this session,
        // so drops recorded while rereading an earlier session cannot pair a
        // stale droppedMaxSeq with the newer generation.
        const droppedMaxSeq = this.overflowedSessions.get(sessionId)
        if (droppedMaxSeq === undefined) continue
        const generation = this.overflowGenerations.get(sessionId) ?? 0
        try {
          const maxReadSeq = await this.readAndRecordHistory(source, sessionId, undefined)
          if (this.abortController.signal.aborted) return
          const unchanged = (this.overflowGenerations.get(sessionId) ?? 0) === generation
          const covered = maxReadSeq !== undefined
            ? maxReadSeq >= droppedMaxSeq
            : droppedMaxSeq === -Infinity
          if (unchanged && covered) {
            this.overflowedSessions.delete(sessionId)
            this.overflowGenerations.delete(sessionId)
            this.failedSessionIds.delete(sessionId)
          }
        } catch (error) {
          if (!this.abortController.signal.aborted) {
            if (isSessionNotFoundError(error) && (this.overflowGenerations.get(sessionId) ?? 0) === generation) {
              this.overflowedSessions.delete(sessionId)
              this.overflowGenerations.delete(sessionId)
              this.failedSessionIds.delete(sessionId)
            } else {
              this.failedSessionIds.add(sessionId)
              this.onError?.(error)
            }
          }
        }
      }
      const retryable = [...this.overflowedSessions.keys()].some(sessionId => !this.failedSessionIds.has(sessionId))
      if (!retryable) return
    }
  }

  private pruneMissingSessions(listedSessionIds: Set<string>): void {
    for (const failedId of [...this.failedSessionIds]) {
      if (!listedSessionIds.has(failedId)) this.failedSessionIds.delete(failedId)
    }
    // Do not prune `overflowedSessions` from the scan-start `listSessions()`
    // snapshot: a brand-new session created mid-scan may overflow while absent
    // from that stale list. Overflow marks are cleared only after a reread
    // covers `droppedMaxSeq` or confirms `SESSION_QUERY_SESSION_NOT_FOUND`.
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
      if (this.failedSessionIds.has(item.sessionId) || this.overflowedSessions.has(item.sessionId)) {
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
    return (
      !this.stopped
      && !this.scanning
      && !this.listFailed
      && !this.failedSessionIds.has(sessionId)
      && !this.overflowedSessions.has(sessionId)
    )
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

  private dispatch(
    sessionId: string,
    event: SessionEventLike,
    options: { allowBelowLastSeq?: boolean; skipAccounting?: boolean; isolatedPrefix?: boolean } = {},
  ): void {
    if (this.stopped) return
    const extracted = extractUsageFromSessionEvent(event)
    if (extracted === undefined) return

    if (extracted.kind === 'retry') {
      if (options.skipAccounting === true) return
      if (extracted.turn !== undefined && extracted.step !== undefined) {
        void this.ledger.clearReplacementSlot(
          sessionId,
          extracted.turn,
          extracted.step,
          event.seq,
          options.isolatedPrefix === true ? { isolatedPrefix: true } : {},
        )
          .catch((error: unknown) => this.onError?.(error))
      }
      return
    }

    if (extracted.usage !== undefined) {
      if (Number.isFinite(event.time) && (this.lastEventAtValue === null || event.time > this.lastEventAtValue)) {
        this.lastEventAtValue = event.time
      }
      const workdir = this.sessionWorkdirs.get(sessionId) ?? ''
      const seedFingerprint = this.sessionSeedFingerprints.get(sessionId)
      const isSeeded = this.sessionSeededFlags.get(sessionId)
      void this.ledger.recordEvent({
        sessionId,
        seq: event.seq,
        time: event.time,
        ...(extracted.provider === undefined ? {} : { provider: extracted.provider }),
        ...(extracted.model === undefined ? {} : { model: extracted.model }),
        ...(extracted.turn === undefined ? {} : { turn: extracted.turn }),
        ...(extracted.step === undefined ? {} : { step: extracted.step }),
        ...(extracted.closesReplacement === true ? { closesReplacement: true } : {}),
        ...(workdir === '' ? {} : { workdir }),
        eventType: event.type,
        ...(seedFingerprint === undefined ? {} : { seedFingerprint }),
        ...(isSeeded === undefined ? {} : { isSeeded }),
        ...(options.allowBelowLastSeq === true ? { allowBelowLastSeq: true } : {}),
        ...(options.skipAccounting === true ? { skipAccounting: true } : {}),
        ...(options.isolatedPrefix === true ? { isolatedPrefix: true } : {}),
        usage: extracted.usage,
      }).catch((error: unknown) => this.onError?.(error))
      return
    }

    if (extracted.provider !== undefined || extracted.model !== undefined) {
      void this.ledger.observeRoute(
        sessionId,
        extracted.provider,
        extracted.model,
        event.seq,
        options.isolatedPrefix === true ? { isolatedPrefix: true } : {},
      )
        .catch((error: unknown) => this.onError?.(error))
    }
  }
}
