import test from 'node:test'
import assert from 'node:assert/strict'
import {
  loadUiPrefs,
  saveUiPrefs,
  UI_PREFS_STORAGE_KEY,
} from '../src/client/persisted-state.ts'

interface FakeStorage {
  data: Map<string, string>
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
  removeItem: (key: string) => void
}

function memoryStorage(initial: Record<string, string> = {}): FakeStorage & Storage {
  const data = new Map(Object.entries(initial))
  const storage: FakeStorage = {
    data,
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value) },
    removeItem: (key) => { data.delete(key) },
  }
  return storage as FakeStorage & Storage
}

test('preferences round-trip under the plugin-scoped versioned key', () => {
  const storage = memoryStorage()
  saveUiPrefs({
    preset: '7d',
    granularity: 'day',
    metric: 'cost',
    groupBy: 'model',
    sort: { column: 'total', direction: 'asc' },
  }, storage)
  assert.equal(UI_PREFS_STORAGE_KEY, 'dsh-ai-usage:ui-prefs:v1')
  assert.ok(storage.data.has(UI_PREFS_STORAGE_KEY))
  assert.deepEqual(loadUiPrefs(storage), {
    preset: '7d',
    granularity: 'day',
    metric: 'cost',
    groupBy: 'model',
    sort: { column: 'total', direction: 'asc' },
  })
})

test('saving a patch preserves previously remembered preferences', () => {
  const storage = memoryStorage()
  saveUiPrefs({ preset: '30d', granularity: 'day' }, storage)
  saveUiPrefs({ metric: 'cost', groupBy: 'provider' }, storage)
  saveUiPrefs({ sort: { column: 'input', direction: 'desc' } }, storage)
  assert.deepEqual(loadUiPrefs(storage), {
    preset: '30d',
    granularity: 'day',
    metric: 'cost',
    groupBy: 'provider',
    sort: { column: 'input', direction: 'desc' },
  })
  assert.equal(JSON.stringify(loadUiPrefs(storage)).includes('search'), false)
})

test('sort null explicitly clears a remembered sort while keeping other preferences', () => {
  const storage = memoryStorage()
  saveUiPrefs({
    preset: 'custom',
    metric: 'tokens',
    sort: { column: 'requests', direction: 'asc' },
  }, storage)
  saveUiPrefs({ sort: null }, storage)
  assert.deepEqual(loadUiPrefs(storage), { preset: 'custom', metric: 'tokens', sort: null })
})

test('corrupt JSON, non-object roots, and invalid field values fall back safely', () => {
  const corrupt = memoryStorage({ [UI_PREFS_STORAGE_KEY]: '{not json' })
  assert.deepEqual(loadUiPrefs(corrupt), {})
  const arrayRoot = memoryStorage({ [UI_PREFS_STORAGE_KEY]: '[]' })
  assert.deepEqual(loadUiPrefs(arrayRoot), {})
  const wrongTypes = memoryStorage({
    [UI_PREFS_STORAGE_KEY]: JSON.stringify({
      range: 'forever',
      preset: 'forever',
      granularity: 24,
      metric: 'requests',
      groupBy: 'nothing',
      sort: { column: 'total', direction: 'sideways' },
    }),
  })
  assert.deepEqual(loadUiPrefs(wrongTypes), {})
  const partial = memoryStorage({
    [UI_PREFS_STORAGE_KEY]: JSON.stringify({
      preset: '7d',
      metric: 'bogus',
      sort: { column: 'total', direction: 'desc', extra: true },
    }),
  })
  assert.deepEqual(loadUiPrefs(partial), {
    preset: '7d',
    sort: { column: 'total', direction: 'desc' },
  })
})

test('the earlier range spelling is accepted as a read-only alias for preset', () => {
  const storage = memoryStorage({
    [UI_PREFS_STORAGE_KEY]: JSON.stringify({ range: '30d', granularity: 'day' }),
  })
  assert.deepEqual(loadUiPrefs(storage), { preset: '30d', granularity: 'day' })
  saveUiPrefs({ metric: 'cost' }, storage)
  const stored = JSON.parse(storage.data.get(UI_PREFS_STORAGE_KEY)!) as Record<string, unknown>
  assert.equal(stored.preset, '30d')
  assert.equal('range' in stored, false)
})

test('missing storage and throwing storage are tolerated', () => {
  assert.deepEqual(loadUiPrefs(null), {})
  assert.doesNotThrow(() => { saveUiPrefs({ metric: 'cost' }, null) })

  const throwing = {
    getItem: () => { throw new Error('privacy mode') },
    setItem: () => { throw new Error('quota exceeded') },
  } as unknown as Storage
  assert.deepEqual(loadUiPrefs(throwing), {})
  assert.doesNotThrow(() => { saveUiPrefs({ metric: 'cost' }, throwing) })
})

test('a full storage write failure never throws and leaves the old value intact', () => {
  const storage = memoryStorage({ [UI_PREFS_STORAGE_KEY]: '{"metric":"tokens"}' })
  const limited = {
    getItem: storage.getItem,
    setItem: () => { throw new Error('quota exceeded') },
  } as unknown as Storage
  assert.doesNotThrow(() => { saveUiPrefs({ metric: 'cost' }, limited) })
  assert.deepEqual(loadUiPrefs(limited), { metric: 'tokens' })
})
