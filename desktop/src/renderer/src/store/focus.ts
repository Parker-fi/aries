import { create } from 'zustand'
import { type Agent, isSupervisedWorker, type Workspace } from '@aries/core/model'
import { hiddenRuns, rowStatus, type RowStatus } from '@aries/core/sidebar'
import { openAgentId, useApp } from './app'

export interface Focus {
  active: boolean
  projectId: string | null
}

const KEY = 'aries.focus'

export function parseFocus(raw: string | null): Focus {
  try {
    const kept = JSON.parse(raw ?? 'null') as Partial<Focus> | null
    if (kept && typeof kept.active === 'boolean') {
      return {
        active: kept.active,
        projectId: kept.active && typeof kept.projectId === 'string' ? kept.projectId : null,
      }
    }
    if (kept && typeof kept.projectId === 'string') {
      return { active: true, projectId: kept.projectId }
    }
  } catch {}
  return { active: false, projectId: null }
}

function load(): Focus {
  try {
    return parseFocus(localStorage.getItem(KEY))
  } catch {
    return { active: false, projectId: null }
  }
}

export const useFocus = create<Focus>(() =>
  typeof localStorage === 'undefined' ? { active: false, projectId: null } : load(),
)

if (typeof localStorage !== 'undefined') {
  useFocus.subscribe((s, prev) => {
    if (s.active !== prev.active || s.projectId !== prev.projectId) {
      localStorage.setItem(KEY, JSON.stringify({ active: s.active, projectId: s.active ? s.projectId : null }))
    }
  })
}

export function projectOfAgent(agent: Agent, workspaces: Record<string, Workspace>): string | undefined {
  return agent.workspaceId ? workspaces[agent.workspaceId]?.projectId : undefined
}

export function focusedProject(): string | null {
  const { active, projectId } = useFocus.getState()
  return active && projectId && useApp.getState().projects[projectId] ? projectId : null
}

export function inFocus(agent: Agent | undefined): boolean {
  const id = focusedProject()
  if (!id || !agent) return true
  return projectOfAgent(agent, useApp.getState().workspaces) === id
}

export function agentsInFocus(agents: Record<string, Agent>): Record<string, Agent> {
  if (!focusedProject()) return agents
  return Object.fromEntries(Object.entries(agents).filter(([, a]) => inFocus(a)))
}

let newScreenProject: string | undefined
export function setNewScreenProject(id: string | undefined): void {
  newScreenProject = id
}

export function currentProject(): string | undefined {
  const { view, agents, workspaces, projects } = useApp.getState()
  const open = openAgentId()
  const fromOpen = open && agents[open] ? projectOfAgent(agents[open], workspaces) : undefined
  if (fromOpen) return fromOpen
  if (view.kind === 'workspace') return workspaces[view.workspaceId]?.projectId
  if (view.kind === 'new' && (newScreenProject || view.projectId)) return newScreenProject ?? view.projectId
  const latest = Object.values(agents)
    .filter((a) => !a.archived && projectOfAgent(a, workspaces))
    .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))[0]
  return (latest && projectOfAgent(latest, workspaces)) ?? Object.keys(projects)[0]
}

export function enterFocus(projectId: string | null = null): void {
  useFocus.setState({ active: true, projectId })
}

export function setFocusProject(projectId: string | null): void {
  useFocus.setState((s) => (s.active ? { active: true, projectId } : s))
}

export function exitFocus(): void {
  useFocus.setState({ active: false, projectId: null })
}

export function toggleFocus(): void {
  if (useFocus.getState().active) exitFocus()
  else enterFocus()
}

export type FocusSection = 'needs' | 'running' | 'done' | 'rest'

export function focusSection(status: RowStatus): FocusSection {
  if (status === 'needs-you' || status === 'failed') return 'needs'
  if (status === 'running' || status === 'waiting') return 'running'
  if (status === 'done') return 'done'
  return 'rest'
}

export interface FocusLists {
  needs: Agent[]
  running: Agent[]
  done: Agent[]
  rest: Agent[]
}

export function focusLists(
  projectId: string | null,
  agents: Record<string, Agent>,
  workspaces: Record<string, Workspace>,
): FocusLists {
  const out: FocusLists = { needs: [], running: [], done: [], rest: [] }
  const all = Object.values(agents)
  const hidden = hiddenRuns(all)
  const top = all
    .filter(
      (a) =>
        !a.archived &&
        !isSupervisedWorker(a) &&
        !(a.scheduled && a.workspaceId !== undefined && hidden.has(a.workspaceId)),
    )
    .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
  for (const a of top) {
    const ws = a.workspaceId ? workspaces[a.workspaceId] : undefined
    if (ws?.archiving) continue
    if (projectId !== null && ws?.projectId !== projectId) continue
    out[focusSection(rowStatus(a, agents))].push(a)
  }
  return out
}
