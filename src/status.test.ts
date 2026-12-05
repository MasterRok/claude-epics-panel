import { expect, test } from 'claude-code/testing'

import type { Blocker, SessionRow, SessionState, Ticket, TicketStatus } from './model'
import { epicCounts, ticketStatus } from './status'
import { plural, T } from './text'

const open: Blocker = { repo: 'o/r', number: 1, isOpen: true }
const ticket = (over: Partial<Ticket>): Ticket => ({ number: 2, title: 't', isOpen: true, labels: [], blockers: [], ...over })
const session = (state: SessionState): SessionRow => ({
  id: state,
  title: '',
  cwd: '/',
  state,
  isArchived: false,
  lastActivityAt: '2026-12-05T10:00:00.000Z',
})

const cases: [string, Partial<Ticket>, SessionState[], TicketStatus][] = [
  ['a closed issue is done whatever its session does', { isOpen: false }, ['working'], 'done'],
  ['needs_input outranks working', {}, ['working', 'needs_input'], 'needs'],
  ['failed outranks working', {}, ['working', 'failed'], 'failed'],
  ['working outranks unread and idle', {}, ['idle', 'unread', 'working'], 'working'],
  ['unread outranks idle', {}, ['idle', 'unread'], 'unread'],
  ['a session hides «заблокирован»', { blockers: [open] }, ['idle'], 'idle'],
  ['an open blocker and no session', { blockers: [open] }, [], 'blocked'],
  ['ready-for-human and nothing in the way', { labels: ['ready-for-human'] }, [], 'human'],
  ['nothing in the way', {}, [], 'ready'],
]

for (const [name, over, states, expected] of cases) {
  test(name, () => {
    const t = ticket(over)
    const facts = { wave: 1, holds: 0, openBlockers: t.blockers.filter(b => b.isOpen) }
    expect(ticketStatus(t, facts, states.map(session))).toBe(expected)
  })
}

test('epic counts', () => {
  expect(epicCounts(['done', 'done', 'working', 'needs', 'ready', 'blocked', 'blocked', 'blocked'])).toEqual({
    done: 2,
    total: 8,
    needs: 1,
    working: 1,
    human: 0,
    ready: 1,
    idle: 0,
  })
})

test('Russian plurals and status words', () => {
  expect([1, 3, 11, 22, 25].map(n => plural(n, 'тикет', 'тикета', 'тикетов'))).toEqual([
    '1 тикет',
    '3 тикета',
    '11 тикетов',
    '22 тикета',
    '25 тикетов',
  ])
  expect(T.status.unread).toBe('закончила, не прочитано')
})
