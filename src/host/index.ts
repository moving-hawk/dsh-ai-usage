/**
 * Host entry for `@moving-hawk/dsh-ai-usage`.
 *
 * Owns the durable ledger (`ctx.storageDomain`), the pricing catalog and
 * matcher, the session indexer (`ctx.sessionQuery` + `session/event`), and the
 * authenticated RPC channel used by the Web Client (`ctx.connection.rpc`).
 */

import type { Context } from '@deepseek-ai/cordis'
import type { Domain } from '@deepseek-ai/dsh-storage-domain'
import type {} from '@deepseek-ai/dsh-session-query'
import type {} from '@deepseek-ai/dsh-session'
import type { ConnectionRpcHandler, ConnectionRpcHandlerResult } from '@deepseek-ai/dsh-client-connection'
import {
  RPC_CHANNEL,
  RPC_METHODS,
  type IndexerStatus,
  type PricingListParams,
  type PricingListResult,
  type PricingRefreshResult,
  type UsageQueryInput,
  type UsageQueryResult,
  type UsageRangePreset,
} from '../shared/types.ts'
import {
  aiUsageDomain,
  aiUsagePricingDomain,
  LegacyGlobalPort,
  hasPricingCacheData,
  migrateLegacyPricing,
  pricingFieldsOf,
} from './domain.ts'
import { StorageDomainLedgerStore, UsageLedger, recoverPendingBatch } from './ledger.ts'
import { UsageIndexer, type SessionPersistenceSource } from './indexer.ts'
import { ModelMatcher } from './matcher.ts'
import {
  PricingCatalog,
  queryPricingList,
  type PricingStorage,
  type PricingUsedModel,
} from './pricing.ts'
import { queryUsage } from './query.ts'
import { WORKDIR_FILTER_UNCATEGORIZED, normalizeWorkdir } from '../shared/workdir.ts'

/** Plugin identity used in diagnostics. */
export const name = 'ai-usage'

/**
 * Required Host services: durable storage and the session query corpus.
 * `sessionPersistence` is optional and read with `ctx.get` at scan time:
 * Cordis 4.2.1 `inject` has no optional-entry form (its object form maps a
 * service name to intercept config), so declaring it there would make it a
 * hard dependency.
 */
export const inject = ['storageDomain', 'sessionQuery']

/** No configuration keys are defined yet; `config: {}` is the only accepted value. */
export type Config = Record<string, never>

interface StandardIssue {
  message: string
  path: string[]
}

/**
 * Standard-schema config validator (no runtime dependency). Rejects unknown
 * keys so a mistyped `config` entry in `cordis.patch.yml` fails loudly.
 */
export const Config = {
  '~standard': {
    version: 1 as const,
    vendor: 'moving-hawk',
    validate(value: unknown): { value: Config } | { issues: StandardIssue[] } {
      if (value === undefined) return { value: {} }
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        return { issues: [{ message: 'ai-usage config must be an object', path: [] }] }
      }
      const keys = Object.keys(value)
      if (keys.length > 0) {
        return { issues: keys.map((key) => ({ message: `unknown ai-usage config key "${key}"`, path: [key] })) }
      }
      return { value: {} }
    },
  },
}

/** Default initial delay before retrying an incomplete cold history scan. */
export const DEFAULT_SCAN_RETRY_INITIAL_DELAY_MS = 2_000
/** Default upper bound for cold-scan retry backoff. */
export const DEFAULT_SCAN_RETRY_MAX_DELAY_MS = 60_000

export interface ScanRetrySchedulerOptions {
  initialDelayMs?: number
  maxDelayMs?: number
}

export interface ScanRetryScheduler {
  /** Schedule the next attempt if none is pending; the delay doubles each time. */
  schedule(): void
  /** Cancel a pending attempt without resetting the backoff. */
  cancel(): void
  /** Cancel a pending attempt and restore the initial backoff delay. */
  reset(): void
}

function readRetryDelay(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return fallback
  return Math.floor(value)
}

/**
 * Create a cancellable exponential-backoff timer used to retry an incomplete
 * cold history scan. Kept as a small pure helper so tests can exercise custom
 * delays without changing production defaults.
 */
export function createScanRetryScheduler(
  task: () => void,
  options: ScanRetrySchedulerOptions = {},
): ScanRetryScheduler {
  const initialDelayMs = readRetryDelay(options.initialDelayMs, DEFAULT_SCAN_RETRY_INITIAL_DELAY_MS)
  const maxDelayMs = Math.max(initialDelayMs, readRetryDelay(options.maxDelayMs, DEFAULT_SCAN_RETRY_MAX_DELAY_MS))
  let delayMs = initialDelayMs
  let timer: ReturnType<typeof setTimeout> | undefined
  return {
    schedule() {
      if (timer !== undefined) return
      const waitMs = delayMs
      delayMs = Math.min(delayMs * 2, maxDelayMs)
      timer = setTimeout(() => {
        timer = undefined
        task()
      }, waitMs)
      timer.unref?.()
    },
    cancel() {
      if (timer === undefined) return
      clearTimeout(timer)
      timer = undefined
    },
    reset() {
      if (timer !== undefined) {
        clearTimeout(timer)
        timer = undefined
      }
      delayMs = initialDelayMs
    },
  }
}

export interface HostScanRetryOptions extends ScanRetrySchedulerOptions {
  /** Override the live watermark-sync debounce delay; defaults to the indexer default. */
  watermarkSyncDelayMs?: number
}

/**
 * Build the Host plugin with custom cold-scan retry backoff. Exported for
 * tests and diagnostics; `apply` uses the production defaults.
 */
export function createHostPlugin(options: HostScanRetryOptions = {}) {
  return {
    name,
    inject,
    Config,
    apply: (ctx: Context, config: Config = {}) => applyWithRetry(ctx, config, options),
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const CORDIS_ORIGINAL = Symbol.for('cordis.original')

/**
 * Unwrap Cordis traceable service proxies to the original service object so
 * identity comparisons stay stable across separate reads. The proxy is still
 * used for `list` / `stat` calls.
 */
function persistenceIdentity(value: SessionPersistenceSource | undefined): unknown {
  if (value === undefined) return undefined
  let current: unknown = value
  for (let depth = 0; depth < 8; depth += 1) {
    if (current === null || (typeof current !== 'object' && typeof current !== 'function')) return current
    let next: unknown
    try {
      next = (current as unknown as Record<PropertyKey, unknown>)[CORDIS_ORIGINAL]
    } catch {
      return current
    }
    if (next === undefined || next === current) return current
    current = next
  }
  return current
}

const USAGE_QUERY_RANGES: readonly string[] = ['24h', '7d', '30d', 'custom', 'all']

/**
 * Validate and normalize one `usage.query` RPC payload.
 * Exported for host unit tests.
 */
export function parseUsageQueryParams(payload: unknown): UsageQueryInput {
  if (!isRecord(payload)) throw new Error('usage.query expects an object payload')
  const { startMs, endMs, granularity, tzOffsetMinutes, provider, model, workdir, range } = payload
  if (range !== undefined && (typeof range !== 'string' || !USAGE_QUERY_RANGES.includes(range))) {
    throw new Error("usage.query range must be '24h', '7d', '30d', 'custom', or 'all'")
  }
  if (typeof tzOffsetMinutes !== 'number' || !Number.isFinite(tzOffsetMinutes)) {
    throw new Error('usage.query tzOffsetMinutes must be a finite number')
  }
  if (provider !== undefined && typeof provider !== 'string') throw new Error('usage.query provider must be a string')
  if (model !== undefined && typeof model !== 'string') throw new Error('usage.query model must be a string')
  if (workdir !== undefined && typeof workdir !== 'string') throw new Error('usage.query workdir must be a string')
  const filterFields = {
    ...(provider === undefined || provider === '' ? {} : { provider }),
    ...(model === undefined || model === '' ? {} : { model }),
    // Unlike provider/model, an explicit empty workdir selects uncategorized
    // usage; `undefined` keeps the all-workdirs default.
    ...(workdir === undefined
      ? {}
      : { workdir: workdir === WORKDIR_FILTER_UNCATEGORIZED ? '' : normalizeWorkdir(workdir) }),
  }

  if (range === 'all') {
    // The Host resolves "all history" from the ledger; bounds are optional
    // (and ignored) and granularity defaults to 'day' when omitted.
    if (startMs !== undefined && (typeof startMs !== 'number' || !Number.isFinite(startMs))) {
      throw new Error('usage.query startMs must be a finite number')
    }
    if (endMs !== undefined && (typeof endMs !== 'number' || !Number.isFinite(endMs))) {
      throw new Error('usage.query endMs must be a finite number')
    }
    if (granularity !== undefined && granularity !== 'hour' && granularity !== 'day') {
      throw new Error("usage.query granularity must be 'hour' or 'day'")
    }
    return {
      range: 'all',
      ...(startMs === undefined ? {} : { startMs: startMs as number }),
      ...(endMs === undefined ? {} : { endMs: endMs as number }),
      ...(granularity === undefined ? {} : { granularity }),
      tzOffsetMinutes,
      ...filterFields,
    }
  }

  if (typeof startMs !== 'number' || !Number.isFinite(startMs)) throw new Error('usage.query startMs must be a finite number')
  if (typeof endMs !== 'number' || !Number.isFinite(endMs)) throw new Error('usage.query endMs must be a finite number')
  if (granularity !== 'hour' && granularity !== 'day') throw new Error("usage.query granularity must be 'hour' or 'day'")
  return {
    startMs,
    endMs,
    granularity,
    tzOffsetMinutes,
    ...(range === undefined ? {} : { range: range as UsageRangePreset }),
    ...filterFields,
  }
}

/**
 * Validate and normalize one `pricing.list` RPC payload.
 * Exported for host unit tests.
 */
export function parsePricingListParams(payload: unknown): PricingListParams {
  if (payload === undefined || payload === null) return {}
  if (!isRecord(payload)) throw new Error('pricing.list expects an object payload')
  const { query, limit } = payload
  if (query !== undefined && typeof query !== 'string') {
    throw new Error('pricing.list query must be a string')
  }
  if (limit !== undefined && (typeof limit !== 'number' || !Number.isFinite(limit))) {
    throw new Error('pricing.list limit must be a finite number')
  }
  return {
    ...(query === undefined ? {} : { query }),
    ...(limit === undefined ? {} : { limit }),
  }
}

/** Distinct `(provider, model)` pairs recorded in the ledger, preserving order. */
function collectUsedModels(buckets: readonly { provider: string; model: string }[]): PricingUsedModel[] {
  const seen = new Set<string>()
  const used: PricingUsedModel[] = []
  for (const bucket of buckets) {
    const key = `${bucket.provider}\u0000${bucket.model}`
    if (seen.has(key)) continue
    seen.add(key)
    used.push({ provider: bucket.provider, model: bucket.model })
  }
  return used
}

function failure(code: string, message: string): ConnectionRpcHandlerResult {
  return { ok: false, error: { code, message, details: {} } }
}

/** Upper bound on waiting for an aborted pricing refresh while shutting down. */
const SHUTDOWN_REFRESH_WAIT_MS = 250

/**
 * Wait for a promise to settle, but never longer than `timeoutMs`. Rejections
 * are observed so an abandoned refresh cannot become an unhandled rejection.
 */
async function settleWithin(promise: Promise<unknown>, timeoutMs: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      promise.then(() => undefined, () => undefined),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, timeoutMs)
      }),
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

/**
 * Mount the AI usage Host plugin.
 * @param ctx - plugin context.
 * @param config - validated empty configuration.
 */
export async function apply(ctx: Context, config: Config = {}): Promise<void> {
  return applyWithRetry(ctx, config, {})
}

async function applyWithRetry(ctx: Context, _config: Config, retryOptions: HostScanRetryOptions): Promise<void> {
  const legacyDomain = await ctx.storageDomain.open(aiUsageDomain)
  let pricingDomain: Domain<typeof aiUsagePricingDomain>
  try {
    pricingDomain = await ctx.storageDomain.open(aiUsagePricingDomain)
  } catch (error) {
    await legacyDomain.close().catch(() => undefined)
    throw error
  }

  let ledger: UsageLedger | undefined
  let indexer: UsageIndexer | undefined
  let timer: ReturnType<typeof setInterval> | undefined
  let scan: Promise<void> | undefined
  let scanRetry: ScanRetryScheduler | undefined
  let currentPersistence: SessionPersistenceSource | undefined
  let currentPersistenceId: unknown
  let scannedPersistenceId: unknown
  let scanInFlight = false
  let scanHasRun = false
  let pendingRescan = false
  let bindingCounter = 0
  let activeBindingToken = 0
  let migrationPending = true
  let migrationAttempt: Promise<void> | undefined
  let closing = false
  const refreshAbort = new AbortController()
  let refreshInFlight: Promise<PricingRefreshResult> | undefined

  // One cleanup effect owns every long-lived resource and the domain handle.
  ctx.effect(() => async () => {
    closing = true
    pendingRescan = false
    refreshAbort.abort()
    scanRetry?.cancel()
    indexer?.stop()
    if (timer !== undefined) clearInterval(timer)
    if (scan !== undefined) {
      try {
        await scan
      } catch (error) {
        ctx.logger.warn(`ai-usage: history scan ended with an error: ${String(error)}`)
      }
    }
    if (refreshInFlight !== undefined) {
      await settleWithin(refreshInFlight, SHUTDOWN_REFRESH_WAIT_MS)
    }
    if (migrationAttempt !== undefined) {
      try {
        await migrationAttempt
      } catch (error) {
        ctx.logger.warn(`ai-usage: settling the pricing migration before close failed: ${String(error)}`)
      }
    }
    try {
      await ledger?.dispose()
    } finally {
      try {
        await legacyDomain.close()
      } finally {
        await pricingDomain.close()
      }
    }
  }, 'ai-usage: storage')

  const reportError = (error: unknown): void => {
    ctx.logger.warn(`ai-usage: ${error instanceof Error ? error.message : String(error)}`)
  }

  const legacyGlobal = new LegacyGlobalPort(legacyDomain.global)
  const ledgerStore = new StorageDomainLedgerStore({
    buckets: legacyDomain.table('buckets'),
    cursors: legacyDomain.table('cursors'),
    global: legacyGlobal,
  })

  // Recover an unfinished batch before pricing migration or ledger load. A
  // recovery failure rejects activation so no new events are processed until
  // the durable log can be completed.
  await recoverPendingBatch(ledgerStore)

  // Move the legacy pricing cache into its own domain before touching the
  // catalog. A failed attempt leaves the legacy cache intact for retry.
  const attemptLegacyMigration = (): Promise<void> => {
    if (migrationAttempt !== undefined) return migrationAttempt
    migrationAttempt = (async () => {
      try {
        const result = await migrateLegacyPricing(legacyGlobal, pricingDomain.global)
        migrationPending = result.pending
        if (result.error !== undefined) reportError(result.error)
      } catch (error) {
        migrationPending = true
        reportError(error)
      }
    })().finally(() => {
      migrationAttempt = undefined
    })
    return migrationAttempt
  }
  await attemptLegacyMigration()

  ledger = await UsageLedger.create(ledgerStore, {
    onError: reportError,
    recoverPendingBatch: false,
  })
  const activeLedger = ledger

  const pricingStorage: PricingStorage = {
    load() {
      const current = pricingDomain.global.get()
      if (hasPricingCacheData(current)) return pricingFieldsOf(current)
      if (migrationPending) {
        const legacy = legacyGlobal.get()
        // Never expose the pending batch log to the pricing catalog/domain.
        if (hasPricingCacheData(legacy)) return pricingFieldsOf(legacy)
      }
      return undefined
    },
    async save(cache) {
      if (closing) throw new Error('ai-usage: pricing storage is closed')
      await pricingDomain.global.set(cache)
      if (migrationPending && !closing) await attemptLegacyMigration()
    },
  }
  const catalog = new PricingCatalog({ storage: pricingStorage, onError: reportError })
  await catalog.loadCache()
  let matcher = new ModelMatcher(catalog.getEntries())
  const rebuildMatcher = (): void => {
    matcher = new ModelMatcher(catalog.getEntries())
  }
  const refreshCatalog = async (force: boolean): Promise<PricingRefreshResult> => {
    if (closing) throw new Error('ai-usage is shutting down')
    if (migrationPending) await attemptLegacyMigration()
    if (closing) throw new Error('ai-usage is shutting down')
    const run = catalog.refresh(force, refreshAbort.signal)
    refreshInFlight = run
    try {
      const result = await run
      if (result.ok && !closing) rebuildMatcher()
      return result
    } finally {
      if (refreshInFlight === run) refreshInFlight = undefined
    }
  }

  indexer = new UsageIndexer({
    ledger: activeLedger,
    onError: reportError,
    ...(retryOptions.watermarkSyncDelayMs === undefined
      ? {}
      : { watermarkSyncDelayMs: retryOptions.watermarkSyncDelayMs }),
  })
  const activeIndexer = indexer

  // Live increments; events arriving during the cold scan are buffered by the
  // indexer and processed once the scan completes.
  ctx.on('session/event', (session, event) => {
    activeIndexer.onSessionEvent(session, event)
  })

  const handler: ConnectionRpcHandler = async (method, payload, signal, peer) => {
    if (peer.principal.kind !== 'owner') {
      return failure('ai-usage/forbidden', 'AI usage requests require owner access.')
    }
    try {
      signal.throwIfAborted()
      switch (method) {
        case RPC_METHODS.usageQuery: {
          const params = parseUsageQueryParams(payload)
          const result: UsageQueryResult = queryUsage(
            activeLedger.listBuckets(),
            matcher,
            catalog.getMeta(),
            params,
          )
          return { ok: true, value: result }
        }
        case RPC_METHODS.pricingRefresh: {
          const force = isRecord(payload) && payload.force === true
          const result = await refreshCatalog(force)
          return { ok: true, value: result }
        }
        case RPC_METHODS.pricingList: {
          const params = parsePricingListParams(payload)
          const meta = catalog.getMeta()
          const usedModels = collectUsedModels(activeLedger.listBuckets())
          const result: PricingListResult = queryPricingList(catalog.getEntries(), meta.fetchedAt, params, { usedModels })
          return { ok: true, value: result }
        }
        case RPC_METHODS.indexerStatus: {
          const result: IndexerStatus = activeIndexer.status
          return { ok: true, value: result }
        }
        default:
          return failure('ai-usage/unknown-method', `Unknown AI usage method: ${method}`)
      }
    } catch (error) {
      if (signal.aborted) throw error
      return failure('ai-usage/request-failed', error instanceof Error ? error.message : String(error))
    }
  }

  ctx.inject(['connection'], (scope) => {
    scope.effect(() => scope.connection.rpc.handle(RPC_CHANNEL, handler), 'ai-usage: rpc')
  })

  // `sessionPersistence` is optional: read it through `ctx.get` for the first
  // scan and bind reactively so a late/replaced service triggers a rescan.
  const readPersistence = (from: Context = ctx): SessionPersistenceSource | undefined => {
    try {
      const get = (from as unknown as { get?: (name: string) => unknown }).get
      if (typeof get !== 'function') return undefined
      return get.call(from, 'sessionPersistence') as SessionPersistenceSource | undefined
    } catch {
      return undefined
    }
  }
  const updatePersistence = (next: SessionPersistenceSource | undefined): void => {
    currentPersistence = next
    currentPersistenceId = persistenceIdentity(next)
    activeIndexer.setPersistence(next)
  }
  const requestRescan = (): void => {
    if (closing) return
    if (scanInFlight) {
      pendingRescan = true
      return
    }
    void runScan(true)
  }
  const bindPersistence = (service: SessionPersistenceSource | undefined): void => {
    if (service === undefined) return
    const serviceId = persistenceIdentity(service)
    const changed = serviceId !== currentPersistenceId
    if (changed) updatePersistence(service)
    if (!changed || closing || !scanHasRun || scannedPersistenceId === serviceId) return
    if (scanInFlight) pendingRescan = true
    else requestRescan()
  }
  updatePersistence(readPersistence())
  if (typeof (ctx as unknown as { inject?: unknown }).inject === 'function') {
    ctx.inject(['sessionPersistence'], (scope) => {
      const token = ++bindingCounter
      activeBindingToken = token
      const service = (scope as unknown as { sessionPersistence?: SessionPersistenceSource }).sessionPersistence
        ?? readPersistence(scope)
      bindPersistence(service)
      scope.effect(() => () => {
        if (activeBindingToken !== token) return
        activeBindingToken = 0
        updatePersistence(undefined)
      }, 'ai-usage: session-persistence')
    })
  }

  // Cold history scan runs in the background; live events buffer meanwhile.
  const runScan = (forceRescan = false): Promise<void> => {
    if (closing) return Promise.resolve()
    if (scanInFlight) {
      if (forceRescan) pendingRescan = true
      return scan ?? Promise.resolve()
    }
    if (currentPersistence === undefined) {
      const late = readPersistence()
      if (late !== undefined) updatePersistence(late)
    }
    scanRetry?.cancel()
    scanHasRun = true
    scanInFlight = true
    scannedPersistenceId = persistenceIdentity(currentPersistence)
    const tracked = activeIndexer
      .scanHistory(ctx.sessionQuery, currentPersistence, { forceRescan })
      .then(
        () => undefined,
        (error: unknown) => {
          reportError(error)
        },
      )
      .finally(() => {
        scanInFlight = false
        if (closing) {
          pendingRescan = false
          return
        }
        if (pendingRescan) {
          pendingRescan = false
          void runScan(true)
          return
        }
        if (activeIndexer.getStatus().ready) scanRetry?.reset()
        else scanRetry?.schedule()
      })
    scan = tracked
    return tracked
  }
  scanRetry = createScanRetryScheduler(() => {
    void runScan()
  }, retryOptions)
  void runScan(false)

  // Refresh a stale/absent catalog, then check hourly while the plugin lives.
  if (!catalog.isFresh()) {
    void refreshCatalog(false).catch(reportError)
  }
  timer = setInterval(() => {
    if (closing) return
    if (migrationPending) void attemptLegacyMigration()
    if (!catalog.isFresh()) void refreshCatalog(false).catch(reportError)
  }, 60 * 60 * 1000)
  timer.unref?.()
}
