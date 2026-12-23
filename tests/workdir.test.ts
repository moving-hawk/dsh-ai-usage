import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  WORKDIR_FILTER_UNCATEGORIZED,
  buildWorkdirLabels,
  normalizeWorkdir,
  workdirBasename,
} from '../src/shared/workdir.ts'
import {
  createWorkdirResolver,
  parseGitdirPointer,
} from '../src/host/workdir.ts'
import { buildWorkdirOptions } from '../src/client/workdir-options.ts'

test('normalizeWorkdir handles empty values, trailing separators, and roots', () => {
  assert.equal(normalizeWorkdir(undefined), '')
  assert.equal(normalizeWorkdir(''), '')
  assert.equal(normalizeWorkdir('   \t '), '')
  assert.equal(normalizeWorkdir('/repo/project/'), '/repo/project')
  assert.equal(normalizeWorkdir('/repo/project///'), '/repo/project')
  assert.equal(normalizeWorkdir('/'), '/')
  assert.equal(normalizeWorkdir('C:\\'), 'C:\\')
  assert.equal(normalizeWorkdir('C:\\repo\\'), 'C:\\repo')
  assert.equal(normalizeWorkdir('C:/repo/'), 'C:/repo')
  assert.equal(normalizeWorkdir(' /repo/project/ \n'), '/repo/project')
})

test('normalizeWorkdir folds worktree paths back to the main repository', () => {
  assert.equal(normalizeWorkdir('/repo/.agents/worktrees/feat-x'), '/repo')
  assert.equal(normalizeWorkdir('/repo/.agents/worktrees/feat-x/'), '/repo')
  assert.equal(normalizeWorkdir('/repo/.agents/worktrees/feat-x/packages/app'), '/repo')
  assert.equal(normalizeWorkdir('/repo/.worktrees/feat'), '/repo')
  assert.equal(normalizeWorkdir('/repo/.worktrees/feat/sub/dir'), '/repo')
  assert.equal(normalizeWorkdir('/repo/.git/worktrees/feat'), '/repo')
  assert.equal(normalizeWorkdir('/repo/.git/worktrees/feat/sub'), '/repo')
  assert.equal(normalizeWorkdir('/repo/sub/.agents/worktrees/nested/again'), '/repo/sub')
  assert.equal(normalizeWorkdir('C:\\repo\\.agents\\worktrees\\feat\\src'), 'C:\\repo')
  assert.equal(normalizeWorkdir('/repo/.agents/worktrees/feat/.worktrees/inner'), '/repo')
  // A name containing "worktrees" is not a worktree marker segment.
  assert.equal(normalizeWorkdir('/repo/my.worktrees/app'), '/repo/my.worktrees/app')
  assert.equal(normalizeWorkdir('/repo/.agents/worktrees/'), '/repo/.agents/worktrees')
  // Normalization is idempotent.
  const once = normalizeWorkdir('/repo/.agents/worktrees/feat')
  assert.equal(normalizeWorkdir(once), once)
})

test('workdir labels use basenames and disambiguate conflicts with parent segments', () => {
  assert.equal(workdirBasename('/a/b/app'), 'app')
  assert.equal(workdirBasename('/'), '/')
  assert.equal(workdirBasename('C:\\'), 'C:\\')
  assert.equal(workdirBasename(''), '')

  const unique = buildWorkdirLabels(['/repo/dsh-ai-usage', '/repo/dsh-other'])
  assert.equal(unique.get('/repo/dsh-ai-usage'), 'dsh-ai-usage')
  assert.equal(unique.get('/repo/dsh-other'), 'dsh-other')

  const shallowConflict = buildWorkdirLabels(['/a/app', '/b/app'])
  assert.equal(shallowConflict.get('/a/app'), 'a/app')
  assert.equal(shallowConflict.get('/b/app'), 'b/app')

  const deepConflict = buildWorkdirLabels(['/a/x/app', '/b/x/app', '/c/y/app'])
  assert.equal(deepConflict.get('/a/x/app'), 'a/x/app')
  assert.equal(deepConflict.get('/b/x/app'), 'b/x/app')
  assert.equal(deepConflict.get('/c/y/app'), 'y/app')
})

test('workdir select options default to basenames, disambiguate, and put uncategorized last', () => {
  const options = buildWorkdirOptions(
    ['/a/app', '/b/app', '/repo/dsh-ai-usage', ''],
    '',
    { all: 'All Workdirs', uncategorized: 'Uncategorized' },
  )
  assert.deepEqual(options, [
    { value: '', label: 'All Workdirs' },
    { value: '/a/app', label: 'a/app', title: '/a/app' },
    { value: '/b/app', label: 'b/app', title: '/b/app' },
    { value: '/repo/dsh-ai-usage', label: 'dsh-ai-usage', title: '/repo/dsh-ai-usage' },
    { value: WORKDIR_FILTER_UNCATEGORIZED, label: 'Uncategorized' },
  ])
})

test('workdir select options keep a selected value missing from the current filter list', () => {
  const options = buildWorkdirOptions(
    ['/repo/other'],
    '/repo/dsh-ai-usage',
    { all: 'All Workdirs', uncategorized: 'Uncategorized' },
  )
  assert.deepEqual(options.map(option => option.value), [
    '',
    '/repo/dsh-ai-usage',
    '/repo/other',
  ])
  assert.deepEqual(options.map(option => option.label), [
    'All Workdirs',
    'dsh-ai-usage',
    'other',
  ])

  const uncategorizedSelected = buildWorkdirOptions(
    ['/repo/other'],
    WORKDIR_FILTER_UNCATEGORIZED,
    { all: 'All Workdirs', uncategorized: 'Uncategorized' },
  )
  assert.equal(
    uncategorizedSelected.at(-1)?.value,
    WORKDIR_FILTER_UNCATEGORIZED,
    'an active uncategorized selection stays representable',
  )
})

test('parseGitdirPointer reads the gitdir line and rejects non-pointers', () => {
  assert.equal(parseGitdirPointer('gitdir: /main/.git/worktrees/feat\n'), '/main/.git/worktrees/feat')
  assert.equal(parseGitdirPointer('\n  gitdir: ../main/.git/worktrees/feat  \n'), '../main/.git/worktrees/feat')
  assert.equal(parseGitdirPointer('ref: refs/heads/main\n'), undefined)
  assert.equal(parseGitdirPointer('gitdir:   '), undefined)
  assert.equal(parseGitdirPointer(''), undefined)
})

test('createWorkdirResolver resolves a .git worktree file, caches results, and falls back safely', () => {
  const files = new Map<string, string>([
    ['/wt/.git', 'gitdir: /main/.git/worktrees/feat'],
    ['/broken/.git', 'not a pointer'],
  ])
  const stats = new Map<string, 'file' | 'directory' | 'missing'>([
    ['/wt', 'directory'],
    ['/wt/.git', 'file'],
    ['/broken', 'directory'],
    ['/broken/.git', 'file'],
  ])
  let statCalls = 0
  let readCalls = 0
  const resolve = createWorkdirResolver({
    stat(target) {
      statCalls += 1
      return stats.get(target) ?? 'missing'
    },
    readFile(target) {
      readCalls += 1
      return files.get(target)
    },
  })

  assert.equal(resolve('/wt'), '/main')
  assert.equal(resolve('/wt'), '/main')
  assert.equal(statCalls, 2, 'the directory and its .git file are inspected once')
  assert.equal(readCalls, 1)

  assert.equal(resolve('/broken/'), '/broken')
  assert.equal(resolve('/missing/'), '/missing')
  assert.equal(resolve(''), '')
  // Path-based worktree folding still applies before any filesystem lookup.
  assert.equal(resolve('/repo/.agents/worktrees/feat'), '/repo')
})

test('default workdir resolver reads a real git worktree .git file', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ai-usage-wt-'))
  try {
    const main = path.join(root, 'repo')
    const worktree = path.join(root, 'repo-feature')
    fs.mkdirSync(main, { recursive: true })
    fs.mkdirSync(path.join(main, '.git'), { recursive: true })
    fs.mkdirSync(worktree, { recursive: true })
    fs.writeFileSync(path.join(worktree, '.git'), `gitdir: ${path.join(main, '.git', 'worktrees', 'feature')}\n`)
    const resolve = createWorkdirResolver()
    assert.equal(resolve(worktree), main)
    assert.equal(resolve(worktree), main)
    // A main repository with a .git directory is returned unchanged.
    assert.equal(resolve(main), main)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})
