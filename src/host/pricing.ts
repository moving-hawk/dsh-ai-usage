/**
 * models.dev pricing catalog: payload trimming, ETag-revalidated refresh, and
 * durable cache persistence through a caller-supplied store.
 */

import type { ModelCost, PricingCatalogCache, PricingModelEntry, PricingRefreshResult, UsagePricingMeta } from '../shared/types.ts'

export const MODELS_DEV_API_URL = 'https://models.dev/api.json'
/** Default cache freshness window (24 hours). */
export const DEFAULT_PRICING_TTL_MS = 24 * 60 * 60 * 1000
/** Default network timeout for one catalog fetch. */
export const DEFAULT_FETCH_TIMEOUT_MS = 30_000

/** Persistence seam for the trimmed catalog (wired to `domain.global`). */
export interface PricingStorage {
  load(): Promise<PricingCatalogCache | undefined> | PricingCatalogCache | undefined
  save(cache: PricingCatalogCache): Promise<void> | void
}

export interface PricingCatalogOptions {
  /** Durable cache storage; omitted keeps the catalog in memory only. */
  storage?: PricingStorage
  /** Fetch implementation; defaults to globalThis.fetch. */
  fetch?: typeof fetch
  /** Clock; defaults to Date.now. */
  now?: () => number
  /** Freshness window in milliseconds; defaults to 24 hours. */
  ttlMs?: number
  /** Catalog URL; defaults to {@link MODELS_DEV_API_URL}. */
  apiUrl?: string
  /** Network timeout in milliseconds. */
  timeoutMs?: number
  /** Optional sink for background persistence / fetch errors. */
  onError?: (error: unknown) => void
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function finiteNonNegative(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined
}

/**
 * Parse a `cost` object, preserving explicit zero prices.
 * @param raw - raw `model.cost`.
 * @returns normalized cost, or `undefined` when the price is unknown/incomplete.
 */
function parseCost(raw: unknown): ModelCost | undefined {
  if (!isRecord(raw)) return undefined
  const input = finiteNonNegative(raw.input)
  const output = finiteNonNegative(raw.output)
  if (input === undefined || output === undefined) return undefined
  const cost: ModelCost = { input, output }
  const cacheRead = finiteNonNegative(raw.cache_read)
  if (cacheRead !== undefined) cost.cacheRead = cacheRead
  const cacheWrite = finiteNonNegative(raw.cache_write)
  if (cacheWrite !== undefined) cost.cacheWrite = cacheWrite
  const reasoning = finiteNonNegative(raw.reasoning)
  if (reasoning !== undefined) cost.reasoning = reasoning
  return cost
}

/**
 * Trim the raw `models.dev/api.json` payload to pricing entries.
 *
 * Every provider/model pair becomes one entry. An absent or incomplete `cost`
 * remains `undefined` (unknown price), distinct from an explicit zero price.
 * @param raw - decoded JSON payload `{ [providerId]: { name, models } }`.
 * @returns trimmed entries in payload order.
 * @throws TypeError when the payload root is not an object.
 */
export function parseModelsDevPayload(raw: unknown): PricingModelEntry[] {
  if (!isRecord(raw)) {
    throw new TypeError('models.dev payload must be a JSON object keyed by provider id')
  }
  const entries: PricingModelEntry[] = []
  for (const [providerId, providerRaw] of Object.entries(raw)) {
    if (!isRecord(providerRaw)) continue
    const models = providerRaw.models
    if (!isRecord(models)) continue
    const providerName = optionalString(providerRaw.name) ?? providerId
    for (const [modelId, modelRaw] of Object.entries(models)) {
      if (!isRecord(modelRaw)) continue
      const entry: PricingModelEntry = {
        providerId,
        providerName,
        modelId,
        name: optionalString(modelRaw.name) ?? modelId,
      }
      const family = optionalString(modelRaw.family)
      if (family !== undefined) entry.family = family
      const canonicalModelId = optionalString(modelRaw.canonical_model_id)
      if (canonicalModelId !== undefined) entry.canonicalModelId = canonicalModelId
      const cost = parseCost(modelRaw.cost)
      if (cost !== undefined) entry.cost = cost
      entries.push(entry)
    }
  }
  return entries
}

function isValidCache(value: unknown): value is PricingCatalogCache {
  return isRecord(value)
    && typeof value.fetchedAt === 'number'
    && Number.isFinite(value.fetchedAt)
    && Array.isArray(value.models)
    && (value.etag === undefined || typeof value.etag === 'string')
}

/**
 * In-memory + persisted models.dev catalog with conditional ETag refresh.
 *
 * A failed refresh (network error, non-2xx, malformed payload) never clears the
 * previous cache; callers keep matching against the last known prices.
 */
export class PricingCatalog {
  private readonly storage: PricingStorage | undefined
  private readonly fetchImpl: typeof fetch
  private readonly clock: () => number
  private readonly ttlMs: number
  private readonly apiUrl: string
  private readonly timeoutMs: number
  private readonly onError: ((error: unknown) => void) | undefined
  private cache: PricingCatalogCache | undefined
  private refreshing: Promise<PricingRefreshResult> | undefined
  private lastErrorMessage: string | undefined

  constructor(options: PricingCatalogOptions = {}) {
    this.storage = options.storage
    this.fetchImpl = options.fetch ?? ((input, init) => globalThis.fetch(input, init))
    this.clock = options.now ?? (() => Date.now())
    this.ttlMs = options.ttlMs ?? DEFAULT_PRICING_TTL_MS
    this.apiUrl = options.apiUrl ?? MODELS_DEV_API_URL
    this.timeoutMs = options.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS
    this.onError = options.onError
  }

  /** Last refresh error message, cleared on success. */
  get lastError(): string | undefined {
    return this.lastErrorMessage
  }

  /**
   * Load the persisted cache into memory.
   * @returns the loaded cache, or `undefined` when absent/invalid.
   */
  async loadCache(): Promise<PricingCatalogCache | undefined> {
    if (this.storage === undefined) return this.cache
    try {
      const loaded = await this.storage.load()
      if (isValidCache(loaded)) {
        this.cache = loaded
      }
    } catch (error) {
      this.recordError(error)
    }
    return this.cache
  }

  /**
   * Persist one cache value and make it current in memory.
   * @param cache - catalog snapshot to save.
   */
  async saveCache(cache: PricingCatalogCache): Promise<void> {
    this.cache = cache
    if (this.storage !== undefined) {
      await this.storage.save(cache)
    }
  }

  /** Current in-memory cache snapshot, if any. */
  getCache(): PricingCatalogCache | undefined {
    return this.cache
  }

  /** Entries of the current cache (empty before the first successful load/fetch). */
  getEntries(): readonly PricingModelEntry[] {
    return this.cache?.models ?? []
  }

  /** Catalog freshness metadata for query results. */
  getMeta(): UsagePricingMeta {
    if (this.cache === undefined) return { fetchedAt: null, modelCount: 0 }
    return { fetchedAt: this.cache.fetchedAt, modelCount: this.cache.models.length }
  }

  /** Whether the cache exists, is non-empty, and is within its TTL. */
  isFresh(): boolean {
    if (this.cache === undefined || this.cache.models.length === 0) return false
    return this.clock() - this.cache.fetchedAt < this.ttlMs
  }

  /**
   * Refresh the catalog when stale (or when `force` is true).
   *
   * Conditional refresh sends `If-None-Match` when an ETag is cached; a `304`
   * only bumps `fetchedAt`. Failures keep the previous cache and report
   * `ok: false` with the previous catalog's counts.
   * @param force - ignore TTL freshness (still uses conditional ETag).
   * @param signal - optional cancellation; an already-aborted signal skips
   *   the fetch, and an abort during fetch/json skips cache persistence.
   * @returns refresh outcomes for the RPC layer.
   */
  refresh(force = false, signal?: AbortSignal): Promise<PricingRefreshResult> {
    if (signal?.aborted) {
      return Promise.resolve({
        ok: false,
        modelCount: this.cache?.models.length ?? 0,
        fetchedAt: this.cache?.fetchedAt ?? 0,
        fromCache: this.cache !== undefined,
      })
    }
    if (!force && this.isFresh()) {
      const cache = this.cache as PricingCatalogCache
      return Promise.resolve({
        ok: true,
        modelCount: cache.models.length,
        fetchedAt: cache.fetchedAt,
        fromCache: true,
      })
    }
    if (this.refreshing !== undefined) return this.refreshing
    let run: Promise<PricingRefreshResult>
    run = this.doRefresh(signal).finally(() => {
      if (this.refreshing === run) this.refreshing = undefined
    })
    this.refreshing = run
    return run
  }

  private async doRefresh(signal?: AbortSignal): Promise<PricingRefreshResult> {
    const previous = this.cache
    const headers: Record<string, string> = { accept: 'application/json' }
    if (previous?.etag !== undefined) headers['if-none-match'] = previous.etag
    try {
      const timeoutSignal = AbortSignal.timeout(this.timeoutMs)
      const requestSignal = signal === undefined ? timeoutSignal : AbortSignal.any([signal, timeoutSignal])
      const response = await this.fetchImpl(this.apiUrl, {
        method: 'GET',
        headers,
        signal: requestSignal,
      })
      if (signal?.aborted) throw abortError()

      if (response.status === 304) {
        if (previous === undefined || previous.models.length === 0) {
          throw new Error('models.dev returned 304 without a cached catalog')
        }
        if (signal?.aborted) throw abortError()
        const fetchedAt = this.clock()
        const updated: PricingCatalogCache = { ...previous, fetchedAt }
        this.cache = updated
        this.lastErrorMessage = undefined
        await this.persist(updated)
        if (signal?.aborted) throw abortError()
        return { ok: true, modelCount: updated.models.length, fetchedAt, fromCache: true }
      }

      if (!response.ok) {
        throw new Error(`models.dev request failed with HTTP ${response.status}`)
      }

      const payload: unknown = await response.json()
      if (signal?.aborted) throw abortError()
      const models = parseModelsDevPayload(payload)
      if (models.length === 0) {
        throw new Error('models.dev payload contained no models')
      }
      const fetchedAt = this.clock()
      const etag = typeof response.headers?.get === 'function' ? response.headers.get('etag') : null
      const next: PricingCatalogCache = {
        ...(etag === null || etag === undefined || etag === '' ? {} : { etag }),
        fetchedAt,
        models,
      }
      this.cache = next
      this.lastErrorMessage = undefined
      await this.persist(next)
      if (signal?.aborted) throw abortError()
      return { ok: true, modelCount: models.length, fetchedAt, fromCache: false }
    } catch (error) {
      if (signal?.aborted) {
        // Shutdown cancellation is expected: report failure without logging it.
        return {
          ok: false,
          modelCount: previous?.models.length ?? 0,
          fetchedAt: previous?.fetchedAt ?? 0,
          fromCache: previous !== undefined,
        }
      }
      this.recordError(error)
      return {
        ok: false,
        modelCount: previous?.models.length ?? 0,
        fetchedAt: previous?.fetchedAt ?? 0,
        fromCache: previous !== undefined,
      }
    }
  }

  private async persist(cache: PricingCatalogCache): Promise<void> {
    if (this.storage === undefined) return
    try {
      await this.storage.save(cache)
    } catch (error) {
      // The fetch succeeded; keep the in-memory catalog and report the save failure.
      this.recordError(error)
    }
  }

  private recordError(error: unknown): void {
    this.lastErrorMessage = error instanceof Error ? error.message : String(error)
    this.onError?.(error)
  }
}

function abortError(): Error {
  const error = new Error('pricing refresh aborted')
  error.name = 'AbortError'
  return error
}
