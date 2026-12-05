import { expect } from 'claude-code/testing'

import { test } from './test-kit'
import { epic723 } from './fixtures'
import { reducedEdges, shownRows, ticketFacts } from './graph'

const ALL = [724, 725, 726, 727, 728, 729, 730, 731]

test('a wave is one more than the highest wave among blockers inside the epic', () => {
  const facts = ticketFacts(epic723())
  expect(ALL.map(n => facts.get(n)?.wave)).toEqual([1, 1, 2, 2, 2, 3, 3, 4])
})

test('open blockers and holds count open tickets only', () => {
  const facts = ticketFacts(epic723())
  expect(facts.get(729)?.openBlockers.map(b => b.number)).toEqual([726])
  expect(facts.get(726)?.holds).toBe(3)
  expect(facts.get(725)?.holds).toBe(6)
  expect(facts.get(731)?.holds).toBe(0)
})

test('an open blocker outside the epic blocks and adds no wave', () => {
  const epic = epic723()
  epic.tickets.find(t => t.number === 728)?.blockers.push({ repo: 'acme/other', number: 999, isOpen: true })
  const facts = ticketFacts(epic)
  expect(facts.get(728)?.wave).toBe(2)
  expect(facts.get(728)?.openBlockers.map(b => b.number)).toEqual([999])
})

test('a cycle of blockers ends: the link that closes it is ignored', () => {
  const epic = epic723()
  epic.tickets.find(t => t.number === 726)?.blockers.push({ repo: epic.repo, number: 731, isOpen: true })
  const facts = ticketFacts(epic)
  expect(facts.size).toBe(8)
  expect(ALL.every(n => Number.isFinite(facts.get(n)?.wave) && Number.isFinite(facts.get(n)?.holds))).toBe(true)
})

test('links implied by a longer path are dropped', () => {
  const open = new Set([726, 727, 728, 729, 730, 731])
  expect(reducedEdges(epic723(), open)).toEqual([[726, 729], [726, 730], [728, 730], [727, 731], [729, 731], [730, 731]])
})

test('with done hidden, rows are counted among the open tickets', () => {
  expect(shownRows(epic723(), true)).toEqual([[726, 727, 728], [729, 730], [731]])
  expect(shownRows(epic723(), false)).toEqual([[724, 725], [726, 727, 728], [729, 730], [731]])
})
