/**
 * Four-level `(provider, model)` -> models.dev pricing entry matcher.
 *
 * L1 exact -> L2 alias + normalized -> L3 cross-provider canonical/keyword
 * (reference price) -> L4 unmatched. The matcher is pure and synchronous so it
 * can be rebuilt whenever the pricing catalog changes.
 */

import type { MatchResult, PricingModelEntry } from '../shared/types.ts'

/** DSH/aggregator provider ids mapped to models.dev provider ids. */
export const PROVIDER_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  gemini: 'google',
  bedrock: 'amazon-bedrock',
  vertex: 'google-vertex',
  zhipu: 'zhipuai',
  moonshot: 'moonshotai',
  qwen: 'alibaba',
  dashscope: 'alibaba',
  together: 'togetherai',
})

const REGION_PREFIXES: readonly string[] = ['us.', 'eu.', 'in.', 'global.']

const VENDOR_DOT_PREFIXES: readonly string[] = [
  'anthropic.',
  'meta.',
  'amazon.',
  'google.',
  'cohere.',
  'mistral.',
  'ai21.',
  'stability.',
  'deepseek.',
  'openai.',
  'qwen.',
]

const SUFFIX_PATTERNS: readonly RegExp[] = [
  /@default$/,
  /@\d{8}$/,
  /:\d+$/,
  /:latest$/,
  /-latest$/,
  /-\d{4}-\d{2}-\d{2}$/,
  /-\d{8}$/,
]

/** Providers whose first-party list price is preferred for reference matches. */
const OFFICIAL_PROVIDER_PRIORITY: readonly string[] = [
  'openai',
  'anthropic',
  'google',
  'deepseek',
  'amazon-bedrock',
  'google-vertex',
  'alibaba',
  'moonshotai',
  'zhipuai',
  'xai',
  'mistral',
]

const MIN_COVERAGE = 0.75
const MIN_DICE = 0.6

/**
 * Normalize a provider id through the alias table.
 * @param raw - provider id observed in a session or catalog.
 * @returns lower-case canonical provider id.
 */
export function normalizeProviderId(raw: string): string {
  const provider = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
  if (provider === '') return ''
  return PROVIDER_ALIASES[provider] ?? provider
}

/**
 * Normalize a model id for L2/L3 matching.
 *
 * Strips, repeatedly: vendor `/` prefix, region prefixes (`us.`, `eu.`, `in.`,
 * `global.`), vendor dot prefixes (`anthropic.`, `meta.`, `amazon.`, ...), and
 * trailing variant markers (`@default`, `@YYYYMMDD`, `:0`, `:latest`,
 * `-latest`, `-YYYY-MM-DD`, `-YYYYMMDD`).
 * @param raw - model id observed in a session or catalog.
 * @returns lower-case normalized model id.
 */
export function normalizeModelId(raw: string): string {
  let model = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
  if (model === '') return ''

  const slash = model.lastIndexOf('/')
  if (slash >= 0 && slash < model.length - 1) {
    model = model.slice(slash + 1)
  }

  let changed = true
  while (changed) {
    changed = false
    for (const prefix of REGION_PREFIXES) {
      if (model.length > prefix.length && model.startsWith(prefix)) {
        model = model.slice(prefix.length)
        changed = true
      }
    }
  }

  changed = true
  while (changed) {
    changed = false
    for (const prefix of VENDOR_DOT_PREFIXES) {
      if (model.length > prefix.length && model.startsWith(prefix)) {
        model = model.slice(prefix.length)
        changed = true
      }
    }
  }

  changed = true
  while (changed) {
    changed = false
    for (const pattern of SUFFIX_PATTERNS) {
      const next = model.replace(pattern, '')
      if (next !== model && next.length > 0) {
        model = next
        changed = true
      }
    }
  }

  return model
}

/**
 * Clean standard model name of a catalog entry, for aligning the same public
 * model across providers: the entry's `canonicalModelId` when supplied
 * (otherwise its `modelId`), reduced to the segment after the last `/`.
 * @param entry - matched catalog entry, or `undefined` when unmatched.
 * @returns clean model name, or `undefined` when none is available.
 */
export function canonicalModelNameOf(entry: PricingModelEntry | undefined): string | undefined {
  if (entry === undefined) return undefined
  const source = entry.canonicalModelId ?? entry.modelId
  if (typeof source !== 'string') return undefined
  const trimmed = source.trim()
  if (trimmed === '') return undefined
  const slash = trimmed.lastIndexOf('/')
  const name = (slash >= 0 ? trimmed.slice(slash + 1) : trimmed).trim()
  return name === '' ? undefined : name
}

interface TokenAnalysis {
  tokens: Set<string>
  /** Sorted version-bearing tokens (digits / `4o` / `o1`); `vN` revision markers are not versions. */
  versions: string
}

/**
 * Split a normalized model id into matching tokens, dropping pure date-like
 * numbers (`20250514`, `0324`, ...).
 */
function analyzeTokens(normalized: string): TokenAnalysis {
  const tokens = new Set<string>()
  for (const token of normalized.split(/[^a-z0-9]+/u)) {
    if (token === '') continue
    if (/^\d{4,}$/u.test(token)) continue
    tokens.add(token)
  }
  const versions = [...tokens]
    .filter((token) => /^\d+$/u.test(token) || /^\d+[a-z]+$/u.test(token) || /^[a-z]+\d+$/u.test(token))
    .filter((token) => !/^v\d+$/u.test(token))
    .sort()
  return { tokens, versions: versions.join(',') }
}

interface IndexedEntry {
  entry: PricingModelEntry
  providerIdLower: string
  modelIdLower: string
  providerNorm: string
  modelNorm: string
  tokens: Set<string>
  versions: string
  tokenCount: number
  officialRank: number
}

function pushTo<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const existing = map.get(key)
  if (existing === undefined) map.set(key, [value])
  else existing.push(value)
}

function officialRankOf(providerId: string): number {
  const index = OFFICIAL_PROVIDER_PRIORITY.indexOf(normalizeProviderId(providerId))
  return index < 0 ? OFFICIAL_PROVIDER_PRIORITY.length : index
}

/**
 * Stateful index over one pricing catalog. Callers rebuild it when the catalog
 * changes; instances are immutable afterwards.
 */
export class ModelMatcher {
  private readonly entries: readonly IndexedEntry[]
  private readonly exactIndex = new Map<string, IndexedEntry[]>()
  private readonly normalizedIndex = new Map<string, IndexedEntry[]>()
  private readonly canonicalIndex = new Map<string, IndexedEntry[]>()

  /**
   * @param models - trimmed catalog entries from the active pricing cache.
   */
  constructor(models: readonly PricingModelEntry[]) {
    const indexed: IndexedEntry[] = []
    for (const entry of models) {
      const modelNorm = normalizeModelId(entry.modelId)
      const canonicalNorm = entry.canonicalModelId === undefined ? undefined : normalizeModelId(entry.canonicalModelId)
      const tokenSource = canonicalNorm === undefined || canonicalNorm === modelNorm
        ? modelNorm
        : `${modelNorm} ${canonicalNorm}`
      const analysis = analyzeTokens(tokenSource)
      const item: IndexedEntry = {
        entry,
        providerIdLower: entry.providerId.toLowerCase(),
        modelIdLower: entry.modelId.toLowerCase(),
        providerNorm: normalizeProviderId(entry.providerId),
        modelNorm,
        tokens: analysis.tokens,
        versions: analysis.versions,
        tokenCount: analysis.tokens.size,
        officialRank: officialRankOf(entry.providerId),
      }
      indexed.push(item)
      pushTo(this.exactIndex, `${item.providerIdLower}\u0000${item.modelIdLower}`, item)
      pushTo(this.normalizedIndex, `${item.providerNorm}\u0000${modelNorm}`, item)
      pushTo(this.canonicalIndex, modelNorm, item)
      if (canonicalNorm !== undefined && canonicalNorm !== modelNorm) {
        pushTo(this.canonicalIndex, canonicalNorm, item)
      }
    }
    this.entries = indexed
  }

  /** Number of catalog entries indexed. */
  get size(): number {
    return this.entries.length
  }

  /**
   * Match one `(provider, model)` pair.
   * @param provider - provider id as recorded by DSH.
   * @param model - model id as recorded by DSH.
   * @returns the match level, matched entry, and whether it is a reference price.
   */
  match(provider: string, model: string): MatchResult {
    const providerRaw = typeof provider === 'string' ? provider.trim() : ''
    const modelRaw = typeof model === 'string' ? model.trim() : ''
    if (providerRaw === '' || modelRaw === '') {
      return { matchType: 'unmatched', isReferencePrice: false }
    }

    const providerNorm = normalizeProviderId(providerRaw)
    const modelNorm = normalizeModelId(modelRaw)
    if (modelNorm === '') {
      return { matchType: 'unmatched', isReferencePrice: false }
    }

    // L1 exact match, case-insensitive.
    const exact = this.pickBest(
      this.exactIndex.get(`${providerRaw.toLowerCase()}\u0000${modelRaw.toLowerCase()}`),
      providerNorm,
    )
    if (exact !== undefined) {
      return { matchType: 'exact', entry: exact.entry, isReferencePrice: false }
    }

    // L2 alias + normalized match.
    const normalized = this.pickBest(
      this.normalizedIndex.get(`${providerNorm}\u0000${modelNorm}`),
      providerNorm,
    )
    if (normalized !== undefined) {
      return { matchType: 'normalized', entry: normalized.entry, isReferencePrice: false }
    }

    // L3a canonical cross-provider match.
    const canonical = this.pickBest(this.canonicalIndex.get(modelNorm), providerNorm)
    if (canonical !== undefined) {
      return { matchType: 'canonical', entry: canonical.entry, isReferencePrice: true }
    }

    // L3b keyword scoring across providers.
    const scored = this.matchByKeywords(providerNorm, modelNorm)
    if (scored !== undefined) {
      return { matchType: 'keyword', entry: scored.entry, isReferencePrice: true }
    }

    // L4 unmatched.
    return { matchType: 'unmatched', isReferencePrice: false }
  }

  /**
   * Pick the best entry from one same-key bucket: same provider first, then
   * official-provider priority, priced entries, then stable catalog order.
   */
  private pickBest(candidates: readonly IndexedEntry[] | undefined, providerNorm: string): IndexedEntry | undefined {
    if (candidates === undefined || candidates.length === 0) return undefined
    let best = candidates[0] as IndexedEntry
    for (let i = 1; i < candidates.length; i += 1) {
      const candidate = candidates[i] as IndexedEntry
      if (this.compareCandidates(candidate, best, providerNorm) < 0) best = candidate
    }
    return best
  }

  private compareCandidates(left: IndexedEntry, right: IndexedEntry, providerNorm: string): number {
    const leftSame = left.providerNorm === providerNorm ? 0 : 1
    const rightSame = right.providerNorm === providerNorm ? 0 : 1
    if (leftSame !== rightSame) return leftSame - rightSame
    if (left.officialRank !== right.officialRank) return left.officialRank - right.officialRank
    const leftPriced = left.entry.cost === undefined ? 1 : 0
    const rightPriced = right.entry.cost === undefined ? 1 : 0
    if (leftPriced !== rightPriced) return leftPriced - rightPriced
    const leftProvider = left.entry.providerId
    const rightProvider = right.entry.providerId
    if (leftProvider !== rightProvider) return leftProvider < rightProvider ? -1 : 1
    const leftModel = left.entry.modelId
    const rightModel = right.entry.modelId
    if (leftModel !== rightModel) return leftModel < rightModel ? -1 : 1
    return 0
  }

  private matchByKeywords(providerNorm: string, modelNorm: string): IndexedEntry | undefined {
    const query = analyzeTokens(modelNorm)
    if (query.tokens.size === 0) return undefined
    let best: IndexedEntry | undefined
    let bestScore = -Infinity

    for (const candidate of this.entries) {
      if (candidate.versions !== query.versions) continue
      let shared = 0
      let sharedFamily = false
      for (const token of query.tokens) {
        if (!candidate.tokens.has(token)) continue
        shared += 1
        if (/[a-z]/u.test(token) && token.length >= 2) sharedFamily = true
      }
      if (!sharedFamily || shared === 0) continue
      const coverage = shared / query.tokens.size
      if (coverage < MIN_COVERAGE) continue
      const dice = (2 * shared) / (query.tokens.size + candidate.tokenCount)
      if (dice < MIN_DICE) continue
      const sameProvider = candidate.providerNorm === providerNorm ? 0.05 : 0
      const score = dice * 0.7 + coverage * 0.3 + sameProvider
      if (
        best === undefined
        || score > bestScore + 1e-12
        || (
          Math.abs(score - bestScore) <= 1e-12
          && this.isBetterTieBreak(candidate, best, providerNorm)
        )
      ) {
        best = candidate
        bestScore = score
      }
    }
    return best
  }

  private isBetterTieBreak(candidate: IndexedEntry, current: IndexedEntry, providerNorm: string): boolean {
    const candidateSame = candidate.providerNorm === providerNorm ? 0 : 1
    const currentSame = current.providerNorm === providerNorm ? 0 : 1
    if (candidateSame !== currentSame) return candidateSame < currentSame
    if (candidate.officialRank !== current.officialRank) return candidate.officialRank < current.officialRank
    const candidatePriced = candidate.entry.cost === undefined ? 1 : 0
    const currentPriced = current.entry.cost === undefined ? 1 : 0
    if (candidatePriced !== currentPriced) return candidatePriced < currentPriced
    if (candidate.tokenCount !== current.tokenCount) return candidate.tokenCount < current.tokenCount
    if (candidate.entry.providerId !== current.entry.providerId) {
      return candidate.entry.providerId < current.entry.providerId
    }
    return candidate.entry.modelId < current.entry.modelId
  }
}
