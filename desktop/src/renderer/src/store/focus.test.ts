import { beforeEach, describe, expect, it } from 'vitest'
import type { Agent, Project, Workspace } from '@aries/core/model'
import { useApp } from './app'
import {
  agentsInFocus,
  enterFocus,
  exitFocus,
  focusLists,
  inFocus,
  parseFocus,
  setFocusProject,
  toggleFocus,
  useFocus,
} from './focus'

const agent = (id: string, workspaceId: string, over: Partial<Agent> = {}): Agent => ({
  id,
  title: id,
  provider: 'claude',
  cwd: '/',
  modes: [],
  createdAt: '2026-12-18T00:00:00Z',
  updatedAt: '2026-12-18T00:00:00Z',
  status: 'idle',
  requiresAttention: false,
  archived: false,
  pinned: false,
  pending: [],
  lastUserMessageAt: '2026-12-18T00:00:00Z',
  workspaceId,
  ...over,
})

const workspace = (id: string, projectId: string, over: Partial<Workspace> = {}): Workspace =>
  ({
    id,
    projectId,
    projectName: projectId,
    projectRoot: `/${projectId}`,
    name: id,
    directory: `/${projectId}`,
    ...over,
  }) as Workspace

const project = (id: string): Project => ({ id, name: id, rootPath: `/${id}`, kind: 'git' })

const agents = {
  ask: agent('ask', 'wa', {
    updatedAt: '2026-12-18T03:00:00Z',
    pending: [{ id: 'p', kind: 'permission', title: 'Run' } as Agent['pending'][number]],
  }),
  run: agent('run', 'wa', { status: 'running' }),
  done: agent('done', 'wa', { requiresAttention: true, updatedAt: '2026-12-18T02:00:00Z' }),
  read: agent('read', 'wa'),
  gone: agent('gone', 'wa', { archived: true }),
  other: agent('other', 'wb', {
    updatedAt: '2026-12-18T04:00:00Z',
    pending: [{ id: 'q', kind: 'permission', title: 'Run' } as Agent['pending'][number]],
  }),
  otherRun: agent('otherRun', 'wb', { status: 'running', updatedAt: '2026-12-18T05:00:00Z' }),
  archiving: agent('archiving', 'wc', { status: 'running' }),
  cron: agent('cron', 'wd', { scheduled: true }),
}
const workspaces = {
  wa: workspace('wa', 'a'),
  wb: workspace('wb', 'b'),
  wc: workspace('wc', 'b', { archiving: true }),
  wd: workspace('wd', 'a'),
}

describe('focus mode', () => {
  beforeEach(() => {
    useApp.setState({ agents, workspaces, projects: { a: project('a'), b: project('b') } })
    exitFocus()
  })

  it('lists conversations across all projects by status when scope is all', () => {
    const lists = focusLists(null, agents, workspaces)
    expect(lists.needs.map((a) => a.id)).toEqual(['other', 'ask'])
    expect(lists.running.map((a) => a.id)).toEqual(['otherRun', 'run'])
    expect(lists.done.map((a) => a.id)).toEqual(['done'])
    expect(lists.rest.map((a) => a.id)).toEqual(['read'])
  })

  it('lists only the selected project when narrowed to one project', () => {
    const lists = focusLists('a', agents, workspaces)
    expect(lists.needs.map((a) => a.id)).toEqual(['ask'])
    expect(lists.running.map((a) => a.id)).toEqual(['run'])
    expect(lists.done.map((a) => a.id)).toEqual(['done'])
    expect(lists.rest.map((a) => a.id)).toEqual(['read'])
  })

  it('lets every conversation through in all-projects focus, and only one project when narrowed', () => {
    expect(inFocus(agents.other)).toBe(true)
    enterFocus()
    expect(useFocus.getState()).toEqual({ active: true, projectId: null })
    expect(inFocus(agents.ask)).toBe(true)
    expect(inFocus(agents.other)).toBe(true)
    expect(Object.keys(agentsInFocus(agents))).toContain('other')

    setFocusProject('a')
    expect(useFocus.getState()).toEqual({ active: true, projectId: 'a' })
    expect(inFocus(agents.ask)).toBe(true)
    expect(inFocus(agents.other)).toBe(false)
    expect(Object.keys(agentsInFocus(agents))).not.toContain('other')

    setFocusProject(null)
    expect(inFocus(agents.other)).toBe(true)
  })

  it('enters all-projects focus and exits with the same toggle', () => {
    useApp.setState({ view: { kind: 'workspace', workspaceId: 'wb', agentId: 'other' } })
    toggleFocus()
    expect(useFocus.getState()).toEqual({ active: true, projectId: null })
    toggleFocus()
    expect(useFocus.getState()).toEqual({ active: false, projectId: null })
  })

  it('can still enter focus directly on one project and toggle back out', () => {
    enterFocus('b')
    expect(useFocus.getState()).toEqual({ active: true, projectId: 'b' })
    toggleFocus()
    expect(useFocus.getState()).toEqual({ active: false, projectId: null })
  })

  it('ignores scope changes when focus mode is off', () => {
    setFocusProject('a')
    expect(useFocus.getState()).toEqual({ active: false, projectId: null })
  })

  it('lets everything through when the narrowed project is gone', () => {
    enterFocus('a')
    useApp.setState({ projects: { b: project('b') } })
    expect(inFocus(agents.other)).toBe(true)
  })

  it('parses both current and legacy persisted focus shapes', () => {
    expect(parseFocus(null)).toEqual({ active: false, projectId: null })
    expect(parseFocus('{"projectId":null}')).toEqual({ active: false, projectId: null })
    expect(parseFocus('{"projectId":"a"}')).toEqual({ active: true, projectId: 'a' })
    expect(parseFocus('{"active":true,"projectId":null}')).toEqual({ active: true, projectId: null })
    expect(parseFocus('{"active":true,"projectId":"a"}')).toEqual({ active: true, projectId: 'a' })
    expect(parseFocus('{"active":false,"projectId":"a"}')).toEqual({ active: false, projectId: null })
    expect(parseFocus('{bad')).toEqual({ active: false, projectId: null })
  })
})
