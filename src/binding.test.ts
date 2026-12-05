import { expect, test } from 'claude-code/testing'

import { bindSessions, briefLink, orchestratorOf } from './binding'
import type { Epic, SessionRow } from './model'

const REPO = 'acme/tracker'
const URL = `https://github.com/${REPO}/issues`
const epic19 = (): Epic => ({
  repo: REPO,
  number: 19,
  title: 'Control the Desktop App from a phone',
  labels: [],
  tickets: [22, 27].map(number => ({ number, title: `t${number}`, isOpen: true, labels: [], blockers: [] })),
})
const row = (over: Partial<SessionRow>): SessionRow => ({
  id: 's',
  title: '',
  cwd: '/w',
  state: 'idle',
  isArchived: false,
  lastActivityAt: '2026-12-05T10:00:00.000Z',
  ...over,
})
const repoOf = (): string => REPO

test('the brief link is an argument of the starting command', () => {
  expect(briefLink(`/mattpocock-skills:implement ${URL}/27`)).toEqual({ repo: REPO, issue: 27 })
  expect(briefLink(`/mattpocock-skills:wayfinder ${URL}/19 ${URL}/22\n\nBlocked by ${URL}/21`)).toEqual({ repo: REPO, issue: 22 })
  expect(briefLink(`/orchestrator ${URL}/19`)).toEqual({ repo: REPO, issue: 19 })
})

test('a link that is only mentioned binds nothing', () => {
  expect(briefLink(`Посмотри ${URL}/27`)).toBeUndefined()
  expect(briefLink(`/mattpocock-skills:implement\n${URL}/27`)).toBeUndefined()
  expect(briefLink(`/mattpocock-skills:grilling ${URL}/27`)).toBeUndefined()
  expect(briefLink(`/mattpocock-skills:wayfinder ${URL}/19`)).toBeUndefined()
})

test('the title, then the branch, bind a session to tickets the panel knows', () => {
  const sessions = [
    row({ id: 'a', title: '#22 Подготовка пробы на телефоне и планшете', branch: 'claude/22-devices-trial-31004c' }),
    row({ id: 'b', title: 'Sign in', branch: 'claude/wf-27-passkey-d39c6a' }),
    row({ id: 'c', title: 'Decisions #22, #27, #99: goal', branch: 'claude/decisions-75095c' }),
    row({ id: 'd', title: 'Этап F', branch: 'claude/orchestrator-stage-f-518aee' }),
    row({ id: 'e', title: '#27 archived', isArchived: true }),
  ]
  expect(bindSessions({ sessions, repoOf, epics: [epic19()], stored: [] })).toEqual([
    { sessionId: 'a', repo: REPO, issue: 22, rule: 'title' },
    { sessionId: 'b', repo: REPO, issue: 27, rule: 'branch' },
    { sessionId: 'c', repo: REPO, issue: 22, rule: 'title' },
    { sessionId: 'c', repo: REPO, issue: 27, rule: 'title' },
  ])
})

test('the branch rule reads only a number that leads the branch name', () => {
  const sessions = [
    row({ id: 'date', title: 'Notes', branch: 'claude/2026-12-22-notes' }),
    row({ id: 'middle', title: 'Cleanup', branch: 'claude/phase-22-cleanup-518aee' }),
    row({ id: 'lead', title: 'Trial', branch: 'claude/22-devices-trial-31004c' }),
    row({ id: 'wayfinder', title: 'Passkey', branch: 'claude/wf-27-passkey-d39c6a' }),
  ]
  expect(bindSessions({ sessions, repoOf, epics: [epic19()], stored: [] }).map(binding => [binding.sessionId, binding.issue])).toEqual([
    ['lead', 22],
    ['wayfinder', 27],
  ])
})

test('a stored brief link wins over the title, and dies with its session', () => {
  const stored = [
    { sessionId: 'a', repo: REPO, issue: 27, rule: 'brief' as const },
    { sessionId: 'gone', repo: REPO, issue: 22, rule: 'brief' as const },
  ]
  const sessions = [row({ id: 'a', title: '#22 Подготовка' })]
  expect(bindSessions({ sessions, repoOf, epics: [epic19()], stored })).toEqual([stored[0]])
})

test('the orchestrator is the session that started the ticket sessions', () => {
  const sessions = [
    row({ id: 'orch', title: 'Orchestrator дизайн' }),
    row({ id: 'a', title: '#22 x', startedBy: 'orch' }),
    row({ id: 'b', title: '#27 y', startedBy: 'orch' }),
  ]
  const bindings = bindSessions({ sessions, repoOf, epics: [epic19()], stored: [] })
  expect(orchestratorOf(epic19(), bindings, sessions)).toEqual({ session: sessions[0], via: 'startedBy' })
})

test('with no ticket sessions, the latest session bound to the epic itself', () => {
  const sessions = [
    row({ id: 'old', title: '#19 план', lastActivityAt: '2026-12-01T10:00:00.000Z' }),
    row({ id: 'new', title: '#19 оркестратор' }),
  ]
  const bindings = bindSessions({ sessions, repoOf, epics: [epic19()], stored: [] })
  expect(orchestratorOf(epic19(), bindings, sessions)).toEqual({ session: sessions[1], via: 'title' })
})

test('two starters named equally often: the most recently active one orchestrates', () => {
  const sessions = [
    row({ id: 'early', title: 'Orchestrator A', lastActivityAt: '2026-12-04T10:00:00.000Z' }),
    row({ id: 'late', title: 'Orchestrator B', lastActivityAt: '2026-12-05T11:00:00.000Z' }),
    row({ id: 'a', title: '#22 x', startedBy: 'early' }),
    row({ id: 'b', title: '#27 y', startedBy: 'late' }),
  ]
  const bindings = bindSessions({ sessions, repoOf, epics: [epic19()], stored: [] })
  expect(orchestratorOf(epic19(), bindings, sessions)).toEqual({ session: sessions[1], via: 'startedBy' })
})

test('an archived starter orchestrates nothing: the epic\'s own session does', () => {
  const sessions = [
    row({ id: 'orch', title: 'Orchestrator', isArchived: true }),
    row({ id: 'a', title: '#22 x', startedBy: 'orch' }),
    row({ id: 'own', title: '#19 план' }),
  ]
  const bindings = bindSessions({ sessions, repoOf, epics: [epic19()], stored: [] })
  expect(orchestratorOf(epic19(), bindings, sessions)).toEqual({ session: sessions[2], via: 'title' })
})
