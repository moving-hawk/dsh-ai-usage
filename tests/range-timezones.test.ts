import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))

const CHILD_SCRIPT = `
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = process.env.PROJECT_ROOT
const load = relative => import(pathToFileURL(join(root, relative)).href)
const { resolveQueryRange } = await load('src/client/range.ts')
const { buildUsageQueryParams } = await load('src/client/usage-state.ts')
const { queryUsage } = await load('src/host/query.ts')
const { ModelMatcher } = await load('src/host/matcher.ts')

const now = Date.parse(process.env.CASE_NOW)
const tzOffsetMinutes = -new Date(now).getTimezoneOffset()
const hourMs = 3_600_000
const expectedStart = Math.floor(now / hourMs) * hourMs - 23 * hourMs
const rangeInput = { range: '24h', startDate: '', endDate: '' }
const resolved = resolveQueryRange(rangeInput, now)
if (!resolved.ok) throw new Error('24h range must resolve')
if (resolved.startMs !== expectedStart || resolved.endMs !== now) {
  throw new Error('resolveQueryRange start/end mismatch')
}
const params = buildUsageQueryParams(
  { ...rangeInput, granularity: 'hour', provider: '', model: '' },
  now,
  tzOffsetMinutes,
)
if (params === null) throw new Error('expected query params')
if (params.startMs !== expectedStart || params.endMs !== now) {
  throw new Error('query params start/end mismatch')
}
const queried = queryUsage([], new ModelMatcher([]), { fetchedAt: null, modelCount: 0 }, params)
console.log(JSON.stringify({
  startMs: params.startMs,
  endMs: params.endMs,
  tzOffsetMinutes,
  buckets: queried.series.length,
}))
`

interface CaseResult {
  startMs: number
  endMs: number
  tzOffsetMinutes: number
  buckets: number
}

function run24hCase(tz: string, nowIso: string): CaseResult {
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', CHILD_SCRIPT], {
    cwd: projectRoot,
    env: {
      ...process.env,
      TZ: tz,
      PROJECT_ROOT: projectRoot,
      CASE_NOW: nowIso,
    },
    encoding: 'utf8',
  })
  if (result.status !== 0) {
    throw new Error(`child process failed for ${tz}: ${result.stderr || result.stdout}`)
  }
  const lines = result.stdout.trim().split('\n')
  return JSON.parse(lines[lines.length - 1] as string) as CaseResult
}

const CASES: Array<{ tz: string; now: string; offset: number }> = [
  { tz: 'Asia/Kolkata', now: '2025-01-02T10:10:00Z', offset: 330 },
  { tz: 'America/New_York', now: '2025-11-02T06:30:00Z', offset: -300 },
  { tz: 'Asia/Singapore', now: '2025-01-02T10:10:00Z', offset: 480 },
]

for (const { tz, now, offset } of CASES) {
  test(`24h preset yields exactly 24 buckets in ${tz}`, () => {
    const outcome = run24hCase(tz, now)
    assert.equal(outcome.tzOffsetMinutes, offset)
    const hourMs = 3_600_000
    const nowMs = Date.parse(now)
    assert.equal(outcome.startMs, Math.floor(nowMs / hourMs) * hourMs - 23 * hourMs)
    assert.equal(outcome.endMs, nowMs)
    assert.equal(outcome.buckets, 24)
  })
}
