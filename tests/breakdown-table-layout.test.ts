import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  collectText,
  createHooks,
  createJsxRuntime,
  createLoader,
  findAllElements,
} from './support/tsx-harness.ts'

const projectRoot = fileURLToPath(new URL('..', import.meta.url))

const MESSAGES: Record<string, string> = {
  'table.provider': 'Provider',
  'table.model': 'Model',
  'table.requests': 'Requests',
  'table.inputTokens': 'Input tokens',
  'table.outputTokens': 'Output tokens',
  'table.cacheTokens': 'Cache tokens (read / write)',
  'table.cost': 'Estimated cost (USD)',
  'table.status': 'Pricing status',
  'table.short.requests': 'Requests',
  'table.short.input': 'Input',
  'table.short.output': 'Output',
  'table.short.cache': 'Read · Write',
  'table.short.cost': '$',
  'table.short.status': 'Status',
  'table.rowCount': 'Rows: {count}',
}

function t(key: string, params: Record<string, unknown> = {}): string {
  const template = MESSAGES[key] ?? key
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (
    name in params ? String(params[name]) : match
  ))
}

test('breakdown headers use concise visible labels while title/aria-label keep full meaning', () => {
  const hooks = createHooks()
  const load = createLoader(hooks.react, createJsxRuntime())
  const { BreakdownTable } = load(path.join(projectRoot, 'src/client/components/BreakdownTable.tsx')).exports as {
    BreakdownTable: (props: unknown) => unknown
  }
  const tree = BreakdownTable({
    rows: [{
      provider: 'openai',
      model: 'gpt-4o',
      inputTokens: 100,
      outputTokens: 50,
      cacheReadTokens: 200,
      cacheWriteTokens: 0,
      reasoningTokens: 0,
      requests: 1,
      totalTokens: 350,
      costUsd: 0.5,
      matchType: 'exact',
      pricingStatus: 'matched',
      isReferencePrice: false,
    }],
    t,
  })
  const headers = findAllElements(tree, element => element.type === 'th')
  assert.equal(headers.length, 8)
  assert.deepEqual(
    headers.map(header => collectText(header)),
    ['Provider', 'Model', 'Requests', 'Input', 'Output', 'Read · Write', '$', 'Status'],
  )
  assert.deepEqual(
    headers.map(header => header.props['aria-label']),
    [
      'Provider',
      'Model',
      'Requests',
      'Input tokens',
      'Output tokens',
      'Cache tokens (read / write)',
      'Estimated cost (USD)',
      'Pricing status',
    ],
  )
  assert.deepEqual(
    headers.map(header => header.props.title),
    headers.map(header => header.props['aria-label']),
  )
  for (const visible of headers.map(header => collectText(header))) {
    assert.doesNotMatch(visible, /USD|Token/)
  }
})
