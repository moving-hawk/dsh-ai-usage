/**
 * Pure working-directory normalization shared by the Host and Client halves.
 *
 * Worktree checkouts (`.agents/worktrees/<name>`, `.worktrees/<name>`,
 * `.git/worktrees/<name>`, plus their subpaths) fold into the main repository
 * root so usage can be grouped by repository instead of by transient worktree.
 * No Node API or filesystem access belongs here; the Host additionally
 * resolves `.git` worktree files in `src/host/workdir.ts`.
 */

/** Sentinel accepted by the UI and RPC for the uncategorized bucket (`''`). */
export const WORKDIR_FILTER_UNCATEGORIZED = '__uncategorized__'

/** True for a filesystem root (`/`, `C:\`, `C:/`). */
function isRootPath(value: string): boolean {
  return value === '/' || /^[A-Za-z]:[\\/]$/u.test(value)
}

function stripTrailingSeparators(value: string): string {
  let current = value
  while (current.length > 1 && /[\\/]$/u.test(current) && !isRootPath(current)) {
    current = current.slice(0, -1)
  }
  return current
}

/**
 * Common worktree layouts below a repository root. The marker must start at a
 * path-segment boundary and be followed by a non-empty worktree name.
 */
const WORKTREE_PATH = /(^|[\\/])(?:\.agents[\\/]worktrees|\.worktrees|\.git[\\/]worktrees)[\\/][^\\/]+/iu

function mergeWorktreePath(value: string): string {
  const match = WORKTREE_PATH.exec(value)
  if (match === null) return value
  const leading = match[1] ?? ''
  const markerStart = match.index + leading.length
  if (markerStart === 0) return value
  const prefix = stripTrailingSeparators(value.slice(0, markerStart))
  return prefix === '' ? value : prefix
}

/**
 * Normalize a raw working-directory path for ledger bucketing.
 *
 * - Missing, blank, or whitespace-only values normalize to `''` (uncategorized).
 * - Trailing path separators are removed except for filesystem roots.
 * - Worktree paths fold back to the main repository root using path patterns.
 *   A `.git` worktree file that matches no pattern is resolved by the Host
 *   filesystem resolver before this function sees it.
 * @param raw - raw session cwd or workdir value.
 * @returns normalized repository path, or `''` when uncategorized.
 */
export function normalizeWorkdir(raw?: string): string {
  if (typeof raw !== 'string') return ''
  const trimmed = raw.trim()
  if (trimmed === '') return ''
  const withoutTrailing = stripTrailingSeparators(trimmed)
  return mergeWorktreePath(withoutTrailing)
}

/** Last path segment of a normalized workdir, or the path itself for roots. */
export function workdirBasename(workdir: string): string {
  if (workdir === '') return ''
  if (isRootPath(workdir)) return workdir
  const segments = workdir.split(/[\\/]+/u).filter(segment => segment !== '')
  return segments.at(-1) ?? workdir
}

function splitWorkdirSegments(workdir: string): { segments: string[]; separator: string } {
  const separator = workdir.includes('\\') && !workdir.includes('/') ? '\\' : '/'
  return {
    segments: workdir.split(/[\\/]+/u).filter(segment => segment !== ''),
    separator,
  }
}

/**
 * Build unique display labels for a set of normalized workdirs.
 *
 * Labels default to the last path segment. Paths sharing a basename grow
 * progressively longer parent suffixes (e.g. `a/app`, `b/app`) until distinct.
 * The uncategorized entry (`''`) and roots use themselves / a caller-provided
 * label and never participate in conflict resolution.
 * @param workdirs - normalized non-empty workdirs.
 * @returns map from workdir to display label.
 */
export function buildWorkdirLabels(workdirs: readonly string[]): Map<string, string> {
  const labels = new Map<string, string>()
  const groups = new Map<string, string[]>()
  for (const workdir of workdirs) {
    if (workdir === '') continue
    if (isRootPath(workdir)) {
      labels.set(workdir, workdir)
      continue
    }
    const base = workdirBasename(workdir)
    const group = groups.get(base)
    if (group === undefined) groups.set(base, [workdir])
    else group.push(workdir)
  }
  for (const [base, group] of groups) {
    if (group.length === 1) {
      labels.set(group[0]!, base)
      continue
    }
    const splits = group.map(workdir => splitWorkdirSegments(workdir))
    const maxDepth = Math.max(...splits.map(split => split.segments.length))
    for (const workdir of group) {
      const index = group.indexOf(workdir)
      const split = splits[index]!
      let label = workdir
      for (let depth = 2; depth <= Math.max(2, maxDepth); depth += 1) {
        const candidate = split.segments.slice(-depth).join(split.separator)
        const clashing = group.some((other, otherIndex) => (
          otherIndex !== index
          && splits[otherIndex]!.segments.slice(-depth).join(splits[otherIndex]!.separator) === candidate
        ))
        if (!clashing) {
          label = candidate
          break
        }
      }
      labels.set(workdir, label)
    }
  }
  return labels
}
