import { describe, expect, it } from 'vitest'
import type { Agent, Provider } from '@aries/core/model'
import { groupUsageByFamily, type ProviderUsage } from './pages/records'
import { fromFile, toFile } from './pages/look'
import { defaultSettings } from '@/store/settings'
import {
  activeProvidersFor,
  partitionUsageFamilies,
  resolveUsageFamilies,
  selectUsagePillEntries,
} from './usageSummaryModel'

const NOW = Date.parse('2026-12-28T12:00:00Z')

const makeAgent = (over: Partial<Agent> = {}): Agent => ({
  id: 'a1',
  workspaceId: 'w1',
  title: 'Chat',
  provider: 'claude',
  cwd: '/repo',
  modes: [],
  createdAt: '2026-12-28T00:00:00Z',
  updatedAt: '2026-12-28T00:00:00Z',
  status: 'idle',
  requiresAttention: false,
  archived: false,
  pinned: false,
  pending: [],
  lastUserMessageAt: '',
  ...over,
})

const makeUsage = (id: string, name: string, used: number): ProviderUsage => ({
  id,
  name,
  windows: [{ id: 'week', label: '7d', kind: 'week', used, resetsAt: '2026-12-30T00:00:00Z' }],
})

const makeProvider = (id: string, label: string): Provider => ({
  id,
  family: id,
  label,
  status: 'ready',
  enabled: true,
  models: [],
  modes: [],
})

const PROVIDERS: Provider[] = [
  makeProvider('claude', 'Claude'),
  makeProvider('codex', 'Codex'),
  makeProvider('antigravity', 'Antigravity'),
  makeProvider('gemini', 'Gemini'),
  makeProvider('grok', 'Grok'),
]

const FIVE_USAGE: ProviderUsage[] = [
  makeUsage('claude', 'Claude', 20),
  makeUsage('codex', 'Codex', 40),
  makeUsage('antigravity', 'Antigravity', 10),
  makeUsage('gemini', 'Gemini', 30),
  makeUsage('grok', 'Grok', 50),
]

describe('usageSummaryModel', () => {
  it('filters pill entries to conversation providers in conversation mode', () => {
    const groups = groupUsageByFamily(FIVE_USAGE, PROVIDERS, NOW)
    const agent = makeAgent({ provider: 'claude' })
    const activeMap = activeProvidersFor(agent, [])
    const resolved = resolveUsageFamilies(groups, activeMap, {}, NOW)

    const { primaryFamilies, otherFamilies } = partitionUsageFamilies(resolved, 'conversation')
    expect(primaryFamilies.map((r) => r.group.family)).toEqual(['claude'])
    expect(otherFamilies.map((r) => r.group.family)).toEqual(['codex', 'antigravity', 'gemini', 'grok'])

    const entries = selectUsagePillEntries(resolved, activeMap, [], 'conversation', NOW)
    expect(entries.map((e) => e.family)).toEqual(['claude'])
  })

  it('pins all non-hidden providers without a 3-item cap in all mode', () => {
    const groups = groupUsageByFamily(FIVE_USAGE, PROVIDERS, NOW)
    const agent = makeAgent({ provider: 'claude' })
    const activeMap = activeProvidersFor(agent, [])
    const resolved = resolveUsageFamilies(groups, activeMap, {}, NOW)

    const { primaryFamilies, otherFamilies } = partitionUsageFamilies(resolved, 'all')
    expect(primaryFamilies.map((r) => r.group.family)).toEqual(['claude', 'codex', 'antigravity', 'gemini', 'grok'])
    expect(otherFamilies).toEqual([])

    const allEntries = selectUsagePillEntries(resolved, activeMap, [], 'all', NOW)
    expect(allEntries.map((e) => e.family)).toEqual(['claude', 'codex', 'antigravity', 'gemini', 'grok'])

    const filtered = selectUsagePillEntries(resolved, activeMap, ['gemini', 'grok'], 'all', NOW)
    expect(filtered.map((e) => e.family)).toEqual(['claude', 'codex', 'antigravity'])
  })

  it('keeps all active conversation providers without a 3-item cap when 4 providers participate', () => {
    const groups = groupUsageByFamily(FIVE_USAGE, PROVIDERS, NOW)
    const agent = makeAgent({ provider: 'claude' })
    const workers = [
      makeAgent({ id: 'w1', parentId: 'a1', provider: 'codex', updatedAt: '2026-12-28T01:00:00Z' }),
      makeAgent({ id: 'w2', parentId: 'a1', provider: 'antigravity', updatedAt: '2026-12-28T02:00:00Z' }),
      makeAgent({ id: 'w3', parentId: 'a1', provider: 'grok', updatedAt: '2026-12-28T03:00:00Z' }),
    ]
    const activeMap = activeProvidersFor(agent, workers)
    const resolved = resolveUsageFamilies(groups, activeMap, {}, NOW)

    const entries = selectUsagePillEntries(resolved, activeMap, [], 'conversation', NOW)
    expect(entries.map((e) => e.family)).toEqual(['claude', 'grok', 'antigravity', 'codex'])
  })

  it('returns an empty pill when all providers are hidden', () => {
    const groups = groupUsageByFamily(FIVE_USAGE, PROVIDERS, NOW)
    const agent = makeAgent({ provider: 'claude' })
    const activeMap = activeProvidersFor(agent, [])
    const resolved = resolveUsageFamilies(groups, activeMap, {}, NOW)

    expect(
      selectUsagePillEntries(resolved, activeMap, ['claude', 'codex', 'antigravity', 'gemini', 'grok'], 'all', NOW),
    ).toEqual([])
    expect(selectUsagePillEntries(resolved, activeMap, ['claude'], 'conversation', NOW)).toEqual([])
  })

  it('round-trips usageDisplayMode through settings file helpers', () => {
    expect(defaultSettings.usageDisplayMode).toBe('conversation')
    expect(fromFile({ usageDisplayMode: 'all' })).toEqual({ usageDisplayMode: 'all' })
    expect(fromFile({ usageDisplayMode: 'invalid' })).toEqual({})
    expect(toFile({ ...defaultSettings, usageDisplayMode: 'all' }).usageDisplayMode).toBe('all')
    expect(toFile(defaultSettings).usageDisplayMode).toBeNull()
  })
})
