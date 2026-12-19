import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ModelMatcher,
  normalizeModelId,
  normalizeProviderId,
  PROVIDER_ALIASES,
} from '../src/host/matcher.ts'
import type { PricingModelEntry } from '../src/shared/types.ts'

function entry(
  providerId: string,
  modelId: string,
  cost?: PricingModelEntry['cost'],
  extra: Partial<PricingModelEntry> = {},
): PricingModelEntry {
  return {
    providerId,
    providerName: providerId,
    modelId,
    name: modelId,
    ...(cost === undefined ? {} : { cost }),
    ...extra,
  }
}

const USD = { input: 3, output: 15 }

test('normalizeProviderId maps documented aliases', () => {
  assert.equal(PROVIDER_ALIASES.gemini, 'google')
  assert.equal(PROVIDER_ALIASES.bedrock, 'amazon-bedrock')
  assert.equal(PROVIDER_ALIASES.vertex, 'google-vertex')
  assert.equal(PROVIDER_ALIASES.zhipu, 'zhipuai')
  assert.equal(PROVIDER_ALIASES.moonshot, 'moonshotai')
  assert.equal(PROVIDER_ALIASES.qwen, 'alibaba')
  assert.equal(PROVIDER_ALIASES.dashscope, 'alibaba')
  assert.equal(PROVIDER_ALIASES.together, 'togetherai')
  assert.equal(normalizeProviderId('  Gemini '), 'google')
  assert.equal(normalizeProviderId('openai-compatible'), 'openai-compatible')
})

test('normalizeModelId strips vendor, region, vendor-dot, and suffix decorations', () => {
  assert.equal(normalizeModelId('OpenAI/GPT-4o'), 'gpt-4o')
  assert.equal(normalizeModelId('anthropic/claude-sonnet-4'), 'claude-sonnet-4')
  assert.equal(normalizeModelId('us.anthropic.claude-sonnet-4-20250514-v1:0'), 'claude-sonnet-4-20250514-v1')
  assert.equal(normalizeModelId('global.meta.llama-3.3-70b-instruct'), 'llama-3.3-70b-instruct')
  assert.equal(normalizeModelId('claude-sonnet-4@20250514'), 'claude-sonnet-4')
  assert.equal(normalizeModelId('gemini-2.5-pro@default'), 'gemini-2.5-pro')
  assert.equal(normalizeModelId('gpt-4o:latest'), 'gpt-4o')
  assert.equal(normalizeModelId('gpt-4o-latest'), 'gpt-4o')
  assert.equal(normalizeModelId('gemini-2.5-pro-2025-03-25'), 'gemini-2.5-pro')
  assert.equal(normalizeModelId('deepseek-chat-20250301'), 'deepseek-chat')
  assert.equal(normalizeModelId('publishers/google/models/gemini-2.5-pro'), 'gemini-2.5-pro')
})

test('L1 exact match is case-insensitive and not a reference price', () => {
  const matcher = new ModelMatcher([
    entry('openai', 'gpt-4o', USD),
    entry('anthropic', 'claude-sonnet-4-20250514', USD),
  ])
  const result = matcher.match('OpenAI', 'GPT-4o')
  assert.equal(result.matchType, 'exact')
  assert.equal(result.isReferencePrice, false)
  assert.equal(result.entry?.modelId, 'gpt-4o')
})

test('L2 normalizes OpenRouter vendor prefixes, dates, case, and suffixes', () => {
  const matcher = new ModelMatcher([entry('openai', 'gpt-4o', USD)])
  for (const model of ['openai/gpt-4o', 'OpenAI/GPT-4O', 'openai/gpt-4o-2024-08-06', 'gpt-4o:latest']) {
    const result = matcher.match('openai', model)
    assert.equal(result.matchType, 'normalized', model)
    assert.equal(result.entry?.modelId, 'gpt-4o', model)
    assert.equal(result.isReferencePrice, false)
  }
})

test('L2 resolves bedrock/vertex aliases with region and vendor decorations', () => {
  const matcher = new ModelMatcher([
    entry('amazon-bedrock', 'anthropic.claude-sonnet-4-20250514-v1:0', USD),
    entry('google-vertex', 'gemini-2.5-pro', USD),
  ])
  const bedrock = matcher.match('bedrock', 'us.anthropic.claude-sonnet-4-20250514-v1:0')
  assert.equal(bedrock.matchType, 'normalized')
  assert.equal(bedrock.isReferencePrice, false)
  assert.equal(bedrock.entry?.providerId, 'amazon-bedrock')

  const vertex = matcher.match('vertex', 'publishers/google/models/gemini-2.5-pro@20250514')
  assert.equal(vertex.matchType, 'normalized')
  assert.equal(vertex.entry?.providerId, 'google-vertex')
})

test('L3 custom gateways fall back to canonical reference pricing', () => {
  const matcher = new ModelMatcher([
    entry('anthropic', 'claude-sonnet-4-20250514', USD),
    entry('openrouter', 'anthropic/claude-sonnet-4', undefined),
  ])
  const result = matcher.match('openai-compatible', 'claude-sonnet-4')
  assert.equal(result.matchType, 'canonical')
  assert.equal(result.isReferencePrice, true)
  // The official anthropic entry wins over the openrouter aggregator.
  assert.equal(result.entry?.providerId, 'anthropic')
  assert.deepEqual(result.entry?.cost, USD)
})

test('L3 keyword scoring matches decorated custom-gateway model names', () => {
  const matcher = new ModelMatcher([entry('anthropic', 'claude-sonnet-4-20250514', USD)])
  const result = matcher.match('my-gateway', 'my-claude-sonnet-4')
  assert.equal(result.matchType, 'keyword')
  assert.equal(result.isReferencePrice, true)
  assert.equal(result.entry?.providerId, 'anthropic')
})

test('L3 keyword scoring rejects version and variant mismatches', () => {
  const matcher = new ModelMatcher([entry('anthropic', 'claude-sonnet-4-20250514', USD)])
  assert.equal(matcher.match('my-gateway', 'claude-opus-4').matchType, 'unmatched')
  assert.equal(matcher.match('my-gateway', 'claude-sonnet-3-7').matchType, 'unmatched')
  assert.equal(matcher.match('my-gateway', 'claude-sonnet-4-5').matchType, 'unmatched')
})

test('L3 canonical honors catalog canonicalModelId', () => {
  const matcher = new ModelMatcher([
    entry('deepseek', 'deepseek-chat-v3', USD, { canonicalModelId: 'deepseek/deepseek-chat' }),
  ])
  const result = matcher.match('custom-deepseek', 'deepseek-chat')
  assert.equal(result.matchType, 'canonical')
  assert.equal(result.isReferencePrice, true)
  assert.equal(result.entry?.modelId, 'deepseek-chat-v3')
})

test('L4 unmatched preserves an empty result', () => {
  const matcher = new ModelMatcher([entry('openai', 'gpt-4o', USD)])
  const unknown = matcher.match('custom-gateway', 'totally-unknown-model-x')
  assert.equal(unknown.matchType, 'unmatched')
  assert.equal(unknown.isReferencePrice, false)
  assert.equal(unknown.entry, undefined)
  assert.equal(matcher.match('', 'gpt-4o').matchType, 'unmatched')
  assert.equal(matcher.match('openai', '').matchType, 'unmatched')
})

test('L1 exact retains an entry with unknown cost', () => {
  const matcher = new ModelMatcher([entry('custom', 'no-price-model', undefined)])
  const result = matcher.match('custom', 'no-price-model')
  assert.equal(result.matchType, 'exact')
  assert.equal(result.entry?.cost, undefined)
})

test('empty catalog matches nothing', () => {
  const matcher = new ModelMatcher([])
  assert.equal(matcher.size, 0)
  assert.equal(matcher.match('openai', 'gpt-4o').matchType, 'unmatched')
})
