/**
 * Host entry for `@moving-hawk/dsh-ai-usage`.
 *
 * Owns the durable ledger (`ctx.storageDomain`), the pricing catalog and
 * matcher, the session indexer (`ctx.sessionQuery` + `session/event`), and the
 * authenticated RPC channel used by the Web Client (`ctx.connection.rpc`).
 */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-storage-domain'
import type {} from '@deepseek-ai/dsh-session-query'
import type {} from '@deepseek-ai/dsh-session'
import type { ConnectionRpcHandler, ConnectionRpcHandlerResult } from '@deepseek-ai/dsh-client-connection'
import {
  RPC_CHANNEL,
  RPC_METHODS,
  type IndexerStatus,
  type PricingRefreshResult,
  type UsageQueryParams,
  type UsageQueryResult,
} from '../shared/types.ts'
import { aiUsageDomain } from './domain.ts'
import { StorageDomainLedgerStore, UsageLedger } from './ledger.ts'
import { UsageIndexer } from './indexer.ts'
import { ModelMatcher } from './matcher.ts'
import { PricingCatalog, type PricingStorage } from './pricing.ts'
import { queryUsage } from './query.ts'

/** Plugin identity used in diagnostics. */
export const name = 'ai-usage'

/** Required Host services: durable storage and the session query corpus. */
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseUsageQueryParams(payload: unknown): UsageQueryParams {
  if (!isRecord(payload)) throw new Error('usage.query expects an object payload')
  const { startMs, endMs, granularity, tzOffsetMinutes, provider, model } = payload
  if (typeof startMs !== 'number' || !Number.isFinite(startMs)) throw new Error('usage.query startMs must be a finite number')
  if (typeof endMs !== 'number' || !Number.isFinite(endMs)) throw new Error('usage.query endMs must be a finite number')
  if (granularity !== 'hour' && granularity !== 'day') throw new Error("usage.query granularity must be 'hour' or 'day'")
  if (typeof tzOffsetMinutes !== 'number' || !Number.isFinite(tzOffsetMinutes)) {
    throw new Error('usage.query tzOffsetMinutes must be a finite number')
  }
  if (provider !== undefined && typeof provider !== 'string') throw new Error('usage.query provider must be a string')
  if (model !== undefined && typeof model !== 'string') throw new Error('usage.query model must be a string')
  return {
    startMs,
    endMs,
    granularity,
    tzOffsetMinutes,
    ...(provider === undefined || provider === '' ? {} : { provider }),
    ...(model === undefined || model === '' ? {} : { model }),
  }
}

function failure(code: string, message: string): ConnectionRpcHandlerResult {
  return { ok: false, error: { code, message, details: {} } }
}

/**
 * Mount the AI usage Host plugin.
 * @param ctx - plugin context.
 * @param _config - validated empty configuration.
 */
export async function apply(ctx: Context, _config: Config = {}): Promise<void> {
  const domain = await ctx.storageDomain.open(aiUsageDomain)

  let ledger: UsageLedger | undefined
  let indexer: UsageIndexer | undefined
  let timer: ReturnType<typeof setInterval> | undefined
  let scan: Promise<void> | undefined

  // One cleanup effect owns every long-lived resource and the domain handle.
  ctx.effect(() => async () => {
    indexer?.stop()
    if (timer !== undefined) clearInterval(timer)
    if (scan !== undefined) {
      try {
        await scan
      } catch (error) {
        ctx.logger.warn(`ai-usage: history scan ended with an error: ${String(error)}`)
      }
    }
    try {
      await ledger?.flush()
    } finally {
      await domain.close()
    }
  }, 'ai-usage: storage')

  const reportError = (error: unknown): void => {
    ctx.logger.warn(`ai-usage: ${error instanceof Error ? error.message : String(error)}`)
  }

  const ledgerStore = new StorageDomainLedgerStore({
    buckets: domain.table('buckets'),
    cursors: domain.table('cursors'),
  })
  ledger = await UsageLedger.create(ledgerStore, { onError: reportError })
  const activeLedger = ledger

  const pricingStorage: PricingStorage = {
    load() {
      const current = domain.global.get()
      if (current.fetchedAt === 0 && current.models.length === 0) return undefined
      return current
    },
    async save(cache) {
      await domain.global.set(cache)
    },
  }
  const catalog = new PricingCatalog({ storage: pricingStorage, onError: reportError })
  await catalog.loadCache()
  let matcher = new ModelMatcher(catalog.getEntries())
  const rebuildMatcher = (): void => {
    matcher = new ModelMatcher(catalog.getEntries())
  }
  const refreshCatalog = async (force: boolean): Promise<PricingRefreshResult> => {
    const result = await catalog.refresh(force)
    if (result.ok) rebuildMatcher()
    return result
  }

  indexer = new UsageIndexer({
    ledger: activeLedger,
    onError: reportError,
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

  // Cold history scan runs in the background; live events buffer meanwhile.
  scan = activeIndexer.scanHistory(ctx.sessionQuery)

  // Refresh a stale/absent catalog, then check hourly while the plugin lives.
  if (!catalog.isFresh()) {
    void refreshCatalog(false).catch(reportError)
  }
  timer = setInterval(() => {
    if (!catalog.isFresh()) void refreshCatalog(false).catch(reportError)
  }, 60 * 60 * 1000)
  timer.unref?.()
}
