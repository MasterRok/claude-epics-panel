import { expect } from 'claude-code/testing'

import { test } from './test-kit'
import { epic723, sessions723 } from './fixtures'
import { buildPanel, chainOf, epicOfSession } from './panel-model'

const data = () => ({
  epics: [epic723()],
  sessions: sessions723(),
  stored: [],
  repoOfCwd: { '/w/shop': 'acme/shop' },
})
function first<T>(list: T[]): T {
  const value = list[0]
  if (value === undefined) {
    throw new Error('the list is empty')
  }

  return value
}

const epic = () => first(first(buildPanel(data()).projects).epics)
const ticket = (n: number) => epic().tickets.find(t => t.number === n)

test('one epic, grouped under its project, with its counts', () => {
  expect(buildPanel(data()).projects.map(p => p.name)).toEqual(['shop'])
  expect(epic().key).toBe('acme/shop#723')
  expect(epic().counts).toEqual({ done: 2, total: 8, needs: 1, working: 1, human: 0, ready: 1, idle: 0 })
  expect(epic().isClosable).toBe(false)
})

test('tickets carry status, blockers, holds, type and their sessions', () => {
  expect(ticket(726)?.status).toBe('working')
  expect(ticket(727)?.sessions.map(s => [s.row.id, s.ruleText])).toEqual([['s727', 'по названию']])
  expect(ticket(728)?.status).toBe('ready')
  expect(ticket(730)?.statusText).toBe('ждёт #726, #728')
  expect(ticket(726)?.holds).toBe(3)
  expect(ticket(730)?.typeText).toBe('wayfinder:prototype')
})

test('a blocker from another repository blocks and is named in full', () => {
  const d = data()
  first(d.epics).tickets.find(t => t.number === 728)?.blockers.push({ repo: 'acme/other', number: 7, isOpen: true })
  const blocked = first(first(buildPanel(d).projects).epics).tickets.find(t => t.number === 728)
  expect(blocked?.status).toBe('blocked')
  expect(blocked?.statusText).toBe('ждёт acme/other#7')
})

test('the orchestrator started the ticket sessions and sets no ticket status', () => {
  expect(epic().orchestrator?.session.id).toBe('orch')
  expect(epic().orchestrator?.viaText).toBe('запустила сессии тикетов')
})

test('the orchestrator is never a session of a ticket, whatever its title names', () => {
  const d = data()
  const orchestrator = first(d.sessions)
  orchestrator.title = 'Оркестратор #723: волна 2 (#728)'
  orchestrator.state = 'needs_input'
  const view = first(first(buildPanel(d).projects).epics)
  const waiting = view.tickets.find(t => t.number === 728)
  expect(view.orchestrator?.session.id).toBe('orch')
  expect([waiting?.status, waiting?.sessions]).toEqual(['ready', []])
  expect(view.counts.needs).toBe(1)
})

test('an epic with every ticket closed can be closed', () => {
  const d = data()
  for (const t of first(d.epics).tickets) {
    t.isOpen = false
  }
  expect(first(first(buildPanel(d).projects).epics).isClosable).toBe(true)
})

test('the chain of a ticket: the open tickets it waits for, and those it holds', () => {
  const chain = chainOf(epic(), 729)
  expect([[...chain.up], [...chain.down]]).toEqual([[726], [731]])
  expect([...chainOf(epic(), 731).up].sort()).toEqual([726, 727, 728, 729, 730])
  expect(chainOf(epic(), null)).toEqual({ up: new Set(), down: new Set() })
})

const wiki = () => ({ repo: 'acme/wiki', number: 21, title: 'MVP', labels: [], tickets: [{ number: 22, title: 'Спайк', isOpen: true, labels: [], blockers: [] }] })
const twoRepos = () => ({ ...data(), epics: [epic723(), wiki()], repoOfCwd: { '/w/shop': 'acme/shop', '/w/wiki': 'acme/wiki' } })
const here = (id: string, title: string, cwd: string) => ({ id, title, cwd, state: 'idle' as const, isArchived: false, lastActivityAt: '2026-12-05T10:00:00.000Z' })

test('a session opens the panel on the epic of the ticket it works on', () => {
  expect(epicOfSession(twoRepos(), 's727')).toBe('acme/shop#723')
})

test('an orchestrator opens the panel on its epic', () => {
  expect(epicOfSession(twoRepos(), 'orch')).toBe('acme/shop#723')
})

test('any other session opens it on the first epic of its repository', () => {
  const d = twoRepos()
  d.sessions.push(here('plain', 'Просто сессия', '/w/wiki'))
  expect(epicOfSession(d, 'plain')).toBe('acme/wiki#21')
})

test('a session with no epic of its own leaves the choice as it is', () => {
  const d = twoRepos()
  d.sessions.push(here('elsewhere', 'Другая', '/w/none'))
  expect(epicOfSession(d, 'elsewhere')).toBeUndefined()
  expect(epicOfSession(d, null)).toBeUndefined()
})
