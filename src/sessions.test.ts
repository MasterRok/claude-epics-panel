import { expect, test } from 'claude-code/testing'

import { parseSessions, recentSessions } from './sessions'

test('rows are read, and what is missing or odd does not break them', () => {
  const text = JSON.stringify([
    {
      sessionId: 'local_a',
      title: '#22 x',
      cwd: '/w',
      branch: 'claude/22-x',
      state: 'needs_input',
      isArchived: false,
      startedBy: 'local_o',
      link: 'claude://x',
      lastActivityAt: '2026-12-05T10:00:00.000Z',
    },
    { sessionId: 'local_b', title: 'bare', cwd: '/w', isArchived: false, lastActivityAt: '2026-12-05T09:00:00.000Z', state: 'brand_new_state' },
  ])
  expect(parseSessions(text)).toEqual([
    {
      id: 'local_a',
      title: '#22 x',
      cwd: '/w',
      branch: 'claude/22-x',
      state: 'needs_input',
      isArchived: false,
      startedBy: 'local_o',
      link: 'claude://x',
      lastActivityAt: '2026-12-05T10:00:00.000Z',
    },
    { id: 'local_b', title: 'bare', cwd: '/w', state: 'idle', isArchived: false, lastActivityAt: '2026-12-05T09:00:00.000Z' },
  ])
  expect(parseSessions('Session list unavailable')).toEqual([])
  expect(
    parseSessions(
      JSON.stringify({ sessionId: 'local_self', title: 'me', cwd: '/w', state: 'working', isArchived: false, lastActivityAt: '2026-12-05T10:00:00.000Z' }),
    ).map(r => r.id),
  ).toEqual(['local_self'])
})

test('sessions older than 30 days and archived ones are left out', () => {
  const now = Date.parse('2026-12-05T12:00:00.000Z')
  const rows = parseSessions(
    JSON.stringify([
      { sessionId: 'fresh', title: '', cwd: '/', state: 'idle', isArchived: false, lastActivityAt: '2026-11-06T12:00:00.000Z' },
      { sessionId: 'old', title: '', cwd: '/', state: 'idle', isArchived: false, lastActivityAt: '2026-11-04T12:00:00.000Z' },
      { sessionId: 'archived', title: '', cwd: '/', state: 'idle', isArchived: true, lastActivityAt: '2026-12-05T11:00:00.000Z' },
    ]),
  )
  expect(recentSessions(rows, now).map(r => r.id)).toEqual(['fresh'])
})
