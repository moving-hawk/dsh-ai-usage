/**
 * Typed wrappers around the Host `/ai-usage` RPC channel.
 *
 * The Host registers the channel through `ctx.connection.rpc.handle`; the
 * browser calls it through `ctx.connection.rpc.call`. Transport calls return a
 * result envelope instead of rejecting on business failures, so each wrapper
 * converts `{ ok: false }` into a typed error for the UI.
 */
import {
  RPC_CHANNEL,
  RPC_METHODS,
  type IndexerStatus,
  type PricingRefreshResult,
  type UsageQueryParams,
  type UsageQueryResult,
} from '../shared/types.ts'

export interface RpcError {
  readonly code: string
  readonly message: string
}

export type RpcOutcome =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly error: RpcError }

export interface RpcTransport {
  call(channel: string, endpoint: string, payload: unknown, signal?: AbortSignal): Promise<RpcOutcome>
}

export interface RpcConnection {
  readonly rpc: RpcTransport
}

export interface RpcContext {
  readonly connection: RpcConnection
}

export class UsageRpcError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'UsageRpcError'
    this.code = code
  }
}

async function invoke<T>(
  ctx: RpcContext,
  method: string,
  payload: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const result = await ctx.connection.rpc.call(RPC_CHANNEL, method, payload, signal)
  if (!result.ok) throw new UsageRpcError(result.error.code, result.error.message)
  return result.value as T
}

/**
 * Query aggregated usage, series, breakdown, filters, and pricing metadata.
 * @param ctx - client context carrying its connection service.
 * @param params - range, granularity, timezone offset, and filters.
 * @param signal - optional cancellation for superseded UI requests.
 * @returns the Host query result.
 */
export function queryUsage(ctx: RpcContext, params: UsageQueryParams, signal?: AbortSignal): Promise<UsageQueryResult> {
  return invoke<UsageQueryResult>(ctx, RPC_METHODS.usageQuery, params, signal)
}

/**
 * Refresh the models.dev pricing catalog.
 * @param ctx - client context carrying its connection service.
 * @param force - bypass freshness checks and force a network revalidation.
 * @returns the refresh outcome and catalog metadata.
 */
export function refreshPricing(ctx: RpcContext, force = false, signal?: AbortSignal): Promise<PricingRefreshResult> {
  return invoke<PricingRefreshResult>(ctx, RPC_METHODS.pricingRefresh, { force }, signal)
}

/**
 * Read the Host indexer/ledger status.
 * @param ctx - client context carrying its connection service.
 * @returns indexer readiness and ledger counts.
 */
export function getIndexerStatus(ctx: RpcContext, signal?: AbortSignal): Promise<IndexerStatus> {
  return invoke<IndexerStatus>(ctx, RPC_METHODS.indexerStatus, {}, signal)
}
