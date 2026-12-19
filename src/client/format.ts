/**
 * Pure display formatters shared by the AI usage dashboard. Kept free of React
 * and DOM APIs so they can be unit tested directly.
 */

function trimZeroFraction(value: string): string {
  return value.includes('.') ? value.replace(/\.?0+$/, '') : value
}

/**
 * Format a token count for compact display: comma-grouped below 10,000 and
 * abbreviated with K/M/B suffixes above.
 * @param n - non-negative count (fractions are rounded).
 * @returns formatted token string.
 */
export function formatTokens(n: number): string {
  if (!Number.isFinite(n)) return '0'
  const abs = Math.abs(n)
  const sign = n < 0 ? '-' : ''
  if (abs < 10_000) return `${sign}${Math.round(abs).toLocaleString('en-US')}`
  if (abs < 1_000_000) {
    const kilo = Number((abs / 1_000).toFixed(1))
    if (kilo < 1_000) return `${sign}${trimZeroFraction(kilo.toFixed(1))}K`
  }
  if (abs < 1_000_000_000) {
    const mega = Number((abs / 1_000_000).toFixed(2))
    if (mega < 1_000) return `${sign}${trimZeroFraction(mega.toFixed(2))}M`
  }
  return `${sign}${trimZeroFraction((abs / 1_000_000_000).toFixed(2))}B`
}

/**
 * Format an exact integer count such as requests with grouping separators.
 * @param n - count to format.
 * @returns comma-grouped integer string.
 */
export function formatInteger(n: number): string {
  if (!Number.isFinite(n)) return '0'
  return Math.round(n).toLocaleString('en-US')
}

/**
 * Format a count for compact display: below 1000 as a plain integer, and from
 * 1000 upward with K/M/B suffixes (for example `28,884` -> `28.9K`,
 * `1,660` -> `1.66K`). Used for request counts in pills, popovers, and rows.
 * @param n - non-negative count (fractions are rounded).
 * @returns compact count string.
 */
export function formatCompactCount(n: number): string {
  if (!Number.isFinite(n)) return '0'
  const abs = Math.abs(n)
  const sign = n < 0 ? '-' : ''
  if (abs < 1_000) return `${sign}${Math.round(abs)}`
  const kilo = abs / 1_000
  if (abs < 1_000_000 && kilo < 1_000) {
    const decimals = kilo < 10 ? 2 : 1
    const rounded = Number(kilo.toFixed(decimals))
    if (rounded < 1_000) return `${sign}${trimZeroFraction(rounded.toFixed(decimals))}K`
  }
  const mega = Number((abs / 1_000_000).toFixed(2))
  if (abs < 1_000_000_000 && mega < 1_000) {
    return `${sign}${trimZeroFraction(mega.toFixed(2))}M`
  }
  return `${sign}${trimZeroFraction((abs / 1_000_000_000).toFixed(2))}B`
}

/**
 * Format a USD estimate, retaining extra precision for sub-cent amounts while
 * avoiding a misleading `$0.00` for non-zero costs.
 * @param n - amount in USD.
 * @returns formatted USD string.
 */
export function formatUsd(n: number): string {
  if (!Number.isFinite(n) || n === 0) return '$0.00'
  const abs = Math.abs(n)
  const sign = n < 0 ? '-' : ''
  if (abs >= 0.01) return `${sign}$${abs.toFixed(2)}`
  if (abs >= 0.0001) return `${sign}$${abs.toFixed(4)}`
  return `${sign}<$0.0001`
}

/**
 * Format a 0..1 ratio as a percentage with one decimal place.
 * @param rate - ratio such as 0.642.
 * @returns formatted percentage.
 */
export function formatPercent(rate: number): string {
  if (!Number.isFinite(rate)) return '0.0%'
  return `${(rate * 100).toFixed(1)}%`
}

/**
 * Format one standard API unit price (USD per 1M tokens) with a leading `$`
 * and without trailing zeros, e.g. `$2.5`, `$10`, `$0.25`.
 * @param rate - USD per 1M tokens.
 * @returns compact unit-price string.
 */
export function formatUnitPrice(rate: number): string {
  if (!Number.isFinite(rate) || rate <= 0) return '$0'
  const rounded = Number(rate.toFixed(6))
  return `$${String(rounded)}`
}

/** Catalog standard unit prices in USD per 1M tokens. */
export interface UnitPricingLike {
  input: number
  output: number
  cacheRead?: number
  cacheWrite?: number
}

/**
 * Format standard API unit prices as `input / output / cacheRead`, appending
 * an independent `cacheWrite` price only when it differs from the input price.
 * A missing cache-read quote falls back to the input price, matching billing.
 * @param pricing - catalog unit prices from a breakdown row.
 * @returns compact `$a / $b / $c` string.
 */
export function formatUnitPricing(pricing: UnitPricingLike): string {
  const parts = [
    formatUnitPrice(pricing.input),
    formatUnitPrice(pricing.output),
    formatUnitPrice(pricing.cacheRead ?? pricing.input),
  ]
  if (pricing.cacheWrite !== undefined && pricing.cacheWrite !== pricing.input) {
    parts.push(formatUnitPrice(pricing.cacheWrite))
  }
  return parts.join(' / ')
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

/**
 * Format an epoch millisecond value in the browser's local timezone as
 * `YYYY-MM-DD HH:mm`.
 * @param ms - epoch milliseconds.
 * @returns local date-time label.
 */
export function formatDateTimeLocal(ms: number): string {
  if (!Number.isFinite(ms)) return '—'
  const date = new Date(ms)
  if (Number.isNaN(date.getTime())) return '—'
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

/**
 * Format an epoch millisecond value in the browser's local timezone as
 * `MM-DD HH:mm`, for compact pricing-update hints.
 * @param ms - epoch milliseconds.
 * @returns local month-day and time label.
 */
export function formatShortDateTimeLocal(ms: number): string {
  if (!Number.isFinite(ms)) return '—'
  const date = new Date(ms)
  if (Number.isNaN(date.getTime())) return '—'
  return `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}
