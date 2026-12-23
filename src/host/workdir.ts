/**
 * Host-side workdir resolution.
 *
 * Applies the pure {@link normalizeWorkdir} rules first, then resolves Git
 * worktree checkouts whose `.git` is a file (`gitdir: .../.git/worktrees/...`)
 * to the main repository root. Only pointers ending in the linked-worktree
 * layout `.git/worktrees/<name>` are folded; submodule pointers such as
 * `.git/modules/<name>` keep the original workdir. Positive results are cached
 * in memory, negative results expire after a short TTL, and every filesystem
 * failure falls back to the path-based normalized value.
 */

import fs from 'node:fs'
import path from 'node:path'
import { normalizeWorkdir } from '../shared/workdir.ts'

export type WorkdirEntryKind = 'file' | 'directory' | 'missing'

/** How long a non-worktree/read-failure result is cached before re-probing. */
export const DEFAULT_NEGATIVE_CACHE_TTL_MS = 60_000

/** Filesystem seam used by {@link createWorkdirResolver} (defaults to Node fs/path). */
export interface WorkdirResolverDeps {
  cache?: Map<string, string>
  stat?: (target: string) => WorkdirEntryKind
  readFile?: (target: string) => string | undefined
  joinPath?: (base: string, child: string) => string
  resolvePath?: (base: string, target: string) => string
  /** Clock override for negative-cache expiry (tests). */
  now?: () => number
  /** TTL for negative cache entries; defaults to {@link DEFAULT_NEGATIVE_CACHE_TTL_MS}. */
  negativeCacheTtlMs?: number
}

function defaultStat(target: string): WorkdirEntryKind {
  try {
    const stats = fs.statSync(target)
    if (stats.isFile()) return 'file'
    if (stats.isDirectory()) return 'directory'
    return 'missing'
  } catch {
    return 'missing'
  }
}

function defaultReadFile(target: string): string | undefined {
  try {
    return fs.readFileSync(target, 'utf8')
  } catch {
    return undefined
  }
}

/**
 * Parse the `.git` file of a linked worktree.
 * @param content - file text, e.g. `gitdir: /repo/.git/worktrees/feat`.
 * @returns the raw gitdir target, or undefined when the content is not a pointer.
 */
export function parseGitdirPointer(content: string): string | undefined {
  const line = content.split(/\r?\n/u).map(value => value.trim()).find(value => value !== '')
  if (line === undefined || !line.startsWith('gitdir:')) return undefined
  const target = line.slice('gitdir:'.length).trim()
  return target === '' ? undefined : target
}

/**
 * Extract the main repository root from a linked-worktree gitdir path.
 *
 * A `.git` file pointer is trusted only when the resolved target ends with
 * the linked-worktree layout `.git/worktrees/<name>` (either separator). A
 * Git submodule pointer like `/repo/.git/modules/lib` returns `undefined`.
 * @param gitdir - resolved gitdir path from a `.git` file.
 * @returns the main repository root prefix, or undefined when not a linked worktree.
 */
export function worktreeMainRootFromGitdir(gitdir: string): string | undefined {
  const trimmed = gitdir.replace(/[\\/]+$/u, '')
  if (trimmed === '') return undefined
  // Keep the separator before `.git` so POSIX (`/`) and Windows (`C:\`) roots stay valid.
  const match = /^(.*[\\/])\.git[\\/]worktrees[\\/][^\\/]+$/u.exec(trimmed)
  if (match === null) return undefined
  const root = normalizeWorkdir(match[1])
  return root === '' ? undefined : root
}

/**
 * Create a cached workdir resolver. The returned function accepts a raw cwd
 * and always returns a normalized string (never throws).
 * @param deps - optional filesystem/cache seams for tests.
 * @returns resolver function.
 */
export function createWorkdirResolver(deps: WorkdirResolverDeps = {}): (raw?: string) => string {
  const cache = deps.cache ?? new Map<string, string>()
  const stat = deps.stat ?? defaultStat
  const readFile = deps.readFile ?? defaultReadFile
  const joinPath = deps.joinPath ?? path.join
  const resolvePath = deps.resolvePath ?? path.resolve
  const now = deps.now ?? (() => Date.now())
  const configuredTtl = deps.negativeCacheTtlMs
  const negativeCacheTtlMs =
    typeof configuredTtl === 'number' && Number.isFinite(configuredTtl) && configuredTtl >= 0
      ? configuredTtl
      : DEFAULT_NEGATIVE_CACHE_TTL_MS
  // Negative entries (non-worktree, read failure, missing directory) expire;
  // positive entries and resolved main-repo aliases stay cached.
  const negativeExpiry = new Map<string, number>()
  return (raw?: string): string => {
    const normalized = normalizeWorkdir(raw)
    if (normalized === '') return ''
    const cached = cache.get(normalized)
    if (cached !== undefined) {
      const expiry = negativeExpiry.get(normalized)
      if (expiry === undefined || now() < expiry) return cached
      cache.delete(normalized)
      negativeExpiry.delete(normalized)
    }
    let result = normalized
    try {
      if (stat(normalized) === 'directory' && stat(joinPath(normalized, '.git')) === 'file') {
        const content = readFile(joinPath(normalized, '.git'))
        const pointer = content === undefined ? undefined : parseGitdirPointer(content)
        if (pointer !== undefined) {
          const target = resolvePath(normalized, pointer)
          const root = worktreeMainRootFromGitdir(target)
          if (root !== undefined) {
            const main = normalizeWorkdir(root)
            if (main !== '' && main !== normalized) result = main
          }
        }
      }
    } catch {
      result = normalized
    }
    cache.set(normalized, result)
    if (result !== normalized) {
      negativeExpiry.delete(normalized)
      negativeExpiry.delete(result)
      // Also memoize the resolved main repo so repeated lookups skip filesystem IO.
      cache.set(result, result)
    } else {
      negativeExpiry.set(normalized, now() + negativeCacheTtlMs)
    }
    return result
  }
}

/** Default process-wide resolver with an in-memory cache. */
export const resolveWorkdir = createWorkdirResolver()
