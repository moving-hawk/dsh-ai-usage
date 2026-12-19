/**
 * Session usage extraction and indexing: cold history scan plus live
 * `session/event` increments feeding the independent ledger.
 */

import type { SessionQueryEngine } from '@deepseek-ai/dsh-session-query'
import type { IndexerStatus, RawTokenUsage } from '../shared/types.ts'
import type { UsageLedger } from './ledger.ts'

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
}

interface BufferedEvent {
  sessionId: string
  event: SessionEventLike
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
  private readonly abortController = new AbortController()
  private readonly buffer: BufferedEvent[] = []
  private scanning = false
  private scanCompleted = false
  private scannedSessions = 0
  private lastEventAtValue: number | null = null
  private stopped = false

  constructor(options: UsageIndexerOptions) {
    this.ledger = options.ledger
    this.onError = options.onError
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

  /** Stop accepting new work and abort the in-flight history scan. */
  stop(): void {
    this.stopped = true
    this.abortController.abort()
  }

  /**
   * Handle one live `session/event`.
   * @param session - owning session.
   * @param event - appended session event.
   */
  onSessionEvent(session: SessionLike, event: SessionEventLike): void {
    if (this.stopped) return
    if (this.scanning) {
      this.buffer.push({ sessionId: session.id, event })
      return
    }
    this.dispatch(session.id, event)
  }

  /**
   * Cold-scan every persisted/live session once, skipping events already
   * accounted for via ledger cursors.
   * @param source - session query service (`listSessions` / `readSession`).
   */
  async scanHistory(source: HistorySource): Promise<void> {
    if (this.scanning || this.scanCompleted || this.stopped) return
    this.scanning = true
    try {
      let records: Awaited<ReturnType<HistorySource['listSessions']>> = []
      try {
        records = await source.listSessions(this.abortController.signal)
      } catch (error) {
        if (!this.abortController.signal.aborted) this.onError?.(error)
      }
      for (const record of records) {
        if (this.abortController.signal.aborted) break
        const sessionId = record.header.id
        this.scannedSessions += 1
        try {
          const snapshot = await source.readSession(sessionId)
          if (this.abortController.signal.aborted) break
          const events = [...snapshot.events].sort((left, right) => left.seq - right.seq)
          for (const event of events) {
            if (this.abortController.signal.aborted) break
            this.dispatch(sessionId, event)
          }
        } catch (error) {
          if (!this.abortController.signal.aborted) this.onError?.(error)
        }
      }
    } finally {
      // Drain events buffered while the scan ran; new events keep buffering
      // until the drain completes so ordering stays deterministic.
      while (this.buffer.length > 0 && !this.stopped) {
        const next = this.buffer.shift() as BufferedEvent
        this.dispatch(next.sessionId, next.event)
      }
      this.buffer.length = 0
      this.scanning = false
      this.scanCompleted = !this.abortController.signal.aborted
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
      void this.ledger.recordEvent({
        sessionId,
        seq: event.seq,
        time: event.time,
        ...(extracted.provider === undefined ? {} : { provider: extracted.provider }),
        ...(extracted.model === undefined ? {} : { model: extracted.model }),
        usage: extracted.usage,
      }).catch((error: unknown) => this.onError?.(error))
      return
    }

    if (extracted.provider !== undefined || extracted.model !== undefined) {
      void this.ledger.observeRoute(sessionId, extracted.provider, extracted.model)
        .catch((error: unknown) => this.onError?.(error))
    }
  }
}
