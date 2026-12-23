/**
 * Host-side workdir resolution.
 *
 * Applies the pure {@link normalizeWorkdir} rules first, then resolves Git
 * worktree checkouts whose `.git` is a file (`gitdir: .../.git/worktrees/...`)
 * to the main repository root. Results are cached in memory, and every
 * filesystem failure falls back to the path-based normalized value.
 */

import fs from 'node:fs'
import path from 'node:path'
import { normalizeWorkdir } from '../shared/workdir.ts'

export type WorkdirEntryKind = 'file' | 'directory' | 'missing'

/** Filesystem seam used by {@link createWorkdirResolver} (defaults to Node fs/path). */
export interface WorkdirResolverDeps {
  cache?: Map<string, string>
  stat?: (target: string) => WorkdirEntryKind
  readFile?: (target: string) => string | undefined
  joinPath?: (base: string, child: string) => string
  resolvePath?: (base: string, target: string) => string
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
  return (raw?: string): string => {
    const normalized = normalizeWorkdir(raw)
    if (normalized === '') return ''
    const cached = cache.get(normalized)
    if (cached !== undefined) return cached
    let result = normalized
    try {
      if (stat(normalized) === 'directory' && stat(joinPath(normalized, '.git')) === 'file') {
        const content = readFile(joinPath(normalized, '.git'))
        const pointer = content === undefined ? undefined : parseGitdirPointer(content)
        if (pointer !== undefined) {
          const target = resolvePath(normalized, pointer)
          const main = normalizeWorkdir(target)
          if (main !== '' && main !== normalized) result = main
        }
      }
    } catch {
      result = normalized
    }
    cache.set(normalized, result)
    // Also memoize the resolved main repo so repeated lookups skip filesystem IO.
    if (result !== normalized) cache.set(result, result)
    return result
  }
}

/** Default process-wide resolver with an in-memory cache. */
export const resolveWorkdir = createWorkdirResolver()
