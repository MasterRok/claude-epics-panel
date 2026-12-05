// Graph math of an epic: waves, open blockers, what a ticket holds, and the
// links worth drawing. Only blockers inside the epic take part in the graph.
import type { Blocker, Epic } from './model'

export type TicketFacts = { wave: number; openBlockers: Blocker[]; holds: number }

// The blockers of each ticket that are tickets of the same epic and in `included`.
function parentsOf(epic: Epic, included: ReadonlySet<number>): Map<number, number[]> {
  const parents = new Map<number, number[]>()
  for (const ticket of epic.tickets) {
    if (!included.has(ticket.number)) {
      continue
    }
    const inside = ticket.blockers
      .filter(blocker => blocker.repo === epic.repo && included.has(blocker.number) && blocker.number !== ticket.number)
      .map(blocker => blocker.number)
    parents.set(ticket.number, [...new Set(inside)])
  }

  return parents
}

// A wave is one more than the highest wave among the parents. A parent met
// while its own wave is still being worked out closes a cycle and is skipped.
function wavesOf(parents: Map<number, number[]>): Map<number, number> {
  const waves = new Map<number, number>()
  const inProgress = new Set<number>()
  const waveOf = (number: number): number => {
    const known = waves.get(number)
    if (known !== undefined) {
      return known
    }
    inProgress.add(number)
    let highest = 0
    for (const parent of parents.get(number) ?? []) {
      if (inProgress.has(parent)) {
        continue
      }
      highest = Math.max(highest, waveOf(parent))
    }
    inProgress.delete(number)
    waves.set(number, highest + 1)

    return highest + 1
  }
  for (const number of parents.keys()) {
    waveOf(number)
  }

  return waves
}

// Everything reachable from `start` along `next`, without `start` itself.
function reach(start: number, next: Map<number, number[]>): Set<number> {
  const seen = new Set<number>()
  const queue = [start]
  while (queue.length > 0) {
    const current = queue.shift() as number
    for (const neighbour of next.get(current) ?? []) {
      if (neighbour !== start && !seen.has(neighbour)) {
        seen.add(neighbour)
        queue.push(neighbour)
      }
    }
  }

  return seen
}

function allNumbers(epic: Epic): Set<number> {
  return new Set(epic.tickets.map(ticket => ticket.number))
}

export function ticketFacts(epic: Epic): Map<number, TicketFacts> {
  const parents = parentsOf(epic, allNumbers(epic))
  const waves = wavesOf(parents)
  const children = new Map<number, number[]>()
  for (const [number, list] of parents) {
    for (const parent of list) {
      children.set(parent, [...(children.get(parent) ?? []), number])
    }
  }
  const isOpen = new Map(epic.tickets.map(ticket => [ticket.number, ticket.isOpen]))
  const facts = new Map<number, TicketFacts>()
  for (const ticket of epic.tickets) {
    const openBlockers = ticket.blockers
      .filter(blocker => blocker.isOpen)
      .sort((a, b) => a.repo.localeCompare(b.repo) || a.number - b.number)
    const holds = [...reach(ticket.number, children)].filter(number => isOpen.get(number) === true).length
    facts.set(ticket.number, { wave: waves.get(ticket.number) ?? 1, openBlockers, holds })
  }

  return facts
}

// Links between shown tickets, without those a longer path already implies.
export function reducedEdges(epic: Epic, shown: ReadonlySet<number>): [from: number, to: number][] {
  const parents = parentsOf(epic, shown)
  const edges: [number, number][] = []
  for (const [number, list] of parents) {
    for (const parent of list) {
      const isImplied = list.some(other => other !== parent && reach(other, parents).has(parent))
      if (!isImplied) {
        edges.push([parent, number])
      }
    }
  }

  return edges.sort((a, b) => a[1] - b[1] || a[0] - b[0])
}

// Ticket numbers per wave. With done hidden, waves are counted among the
// open tickets alone, so the first row is what can run now.
export function shownRows(epic: Epic, hideDone: boolean): number[][] {
  const included = new Set(epic.tickets.filter(ticket => !hideDone || ticket.isOpen).map(ticket => ticket.number))
  const waves = wavesOf(parentsOf(epic, included))
  const rows: number[][] = []
  for (const [number, wave] of waves) {
    rows[wave - 1] = [...(rows[wave - 1] ?? []), number]
  }

  return rows.map(row => row.sort((a, b) => a - b))
}
