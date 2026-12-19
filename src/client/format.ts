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
