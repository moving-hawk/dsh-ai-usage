/**
 * Locale dictionaries for the AI usage dashboard.
 *
 * The `locale/en.json` and `locale/zh.json` files are the single source of
 * truth: nested objects are flattened to dot-separated keys (`page.title`,
 * `filter.range.24h`, ...) so the same files also serve the package metadata.
 */
import enJson from '../../locale/en.json' with { type: 'json' }
import zhJson from '../../locale/zh.json' with { type: 'json' }

/** Locale namespace owned by this plugin. */
export const NS = 'aiUsage'

/** Translate function shape bound by the Host locale service. */
export type Translate = (key: string, params?: Record<string, unknown>) => string

/** Flat dictionary registered with `ctx.locale.register`. */
export type FlatDictionary = Record<string, string>

function flatten(value: unknown, prefix: string, out: FlatDictionary): FlatDictionary {
  if (typeof value === 'string') {
    if (prefix !== '') out[prefix] = value
    return out
  }
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) {
      flatten(child, prefix === '' ? key : `${prefix}.${key}`, out)
    }
  }
  return out
}

/** Flat dictionaries keyed by built-in locale id. */
export const dictionaries: Record<'en' | 'zh', FlatDictionary> = {
  en: flatten(enJson, '', {}),
  zh: flatten(zhJson, '', {}),
}
