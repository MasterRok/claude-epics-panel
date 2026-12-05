// Everything the drawing shows, built from epics, sessions and bindings.
import { bindSessions, orchestratorOf } from './binding'
import { ticketFacts } from './graph'
import type { Binding, Blocker, Epic, SessionRow, Ticket, TicketStatus } from './model'
import { epicCounts, ticketStatus } from './status'
import type { EpicCounts } from './status'
import { blockerName, T } from './text'

export type PanelData = { epics: Epic[]; sessions: SessionRow[]; stored: Binding[]; repoOfCwd: Record<string, string> }

export type TicketView = {
  number: number
  title: string
  status: TicketStatus
  statusText: string
  typeText: string
  wave: number
  openBlockers: Blocker[]
  holds: number
  sessions: { row: SessionRow; ruleText: string }[]
}

export type EpicView = {
  key: string
  repo: string
  project: string
  number: number
  title: string
  counts: EpicCounts
  isClosable: boolean
  orchestrator?: { session: SessionRow; viaText: string }
  tickets: TicketView[]
}

export type PanelModel = { projects: { name: string; epics: EpicView[] }[] }

function typeText(ticket: Ticket): string {
  if (ticket.labels.includes('ready-for-human')) {
    return T.type.human
  }
  if (ticket.labels.includes('ready-for-agent')) {
    return T.type.agent
  }

  return ticket.labels.find(label => label.startsWith('wayfinder:')) ?? ticket.labels[0] ?? T.type.none
}

function epicView(epic: Epic, bindings: Binding[], sessions: SessionRow[]): EpicView {
  const facts = ticketFacts(epic)
  const byId = new Map(sessions.map(session => [session.id, session]))
  // The orchestrator runs the epic; its state never speaks for a ticket.
  const found = orchestratorOf(epic, bindings, sessions)
  const tickets = [...epic.tickets]
    .sort((a, b) => a.number - b.number)
    .map((ticket): TicketView => {
      const own = facts.get(ticket.number) ?? { wave: 1, openBlockers: [], holds: 0 }
      const bound = bindings
        .filter(binding => binding.repo === epic.repo && binding.issue === ticket.number && binding.sessionId !== found?.session.id)
        .flatMap(binding => {
          const row = byId.get(binding.sessionId)

          return row === undefined ? [] : [{ row, ruleText: T.rule[binding.rule] }]
        })
      const status = ticketStatus(ticket, own, bound.map(one => one.row))
      const statusText =
        status === 'blocked' ? T.waits(own.openBlockers.map(blocker => blockerName(blocker, epic.repo)).join(', ')) : T.status[status]

      return {
        number: ticket.number,
        title: ticket.title,
        status,
        statusText,
        typeText: typeText(ticket),
        wave: own.wave,
        openBlockers: own.openBlockers,
        holds: own.holds,
        sessions: bound,
      }
    })
  const view: EpicView = {
    key: `${epic.repo}#${epic.number}`,
    repo: epic.repo,
    project: epic.repo.split('/')[1] ?? epic.repo,
    number: epic.number,
    title: epic.title,
    counts: epicCounts(tickets.map(ticket => ticket.status)),
    isClosable: epic.tickets.length > 0 && epic.tickets.every(ticket => !ticket.isOpen),
    tickets,
  }
  if (found !== undefined) {
    view.orchestrator = { session: found.session, viaText: found.via === 'startedBy' ? T.viaStartedBy : T.rule[found.via] }
  }

  return view
}

// The chain of a chosen ticket: the open tickets it waits for (`up`) and
// those that wait for it (`down`).
export type Chain = { up: Set<number>; down: Set<number> }

// The open tickets of the epic that `chosen` waits for (`up`, through any
// chain of open blockers) and those that wait for it (`down`).
export function chainOf(epic: EpicView, chosen: number | null): Chain {
  const up = new Set<number>()
  const down = new Set<number>()
  if (chosen === null) {
    return { up, down }
  }
  const waitsFor = new Map(
    epic.tickets.map(ticket => [ticket.number, ticket.openBlockers.filter(blocker => blocker.repo === epic.repo).map(blocker => blocker.number)]),
  )
  const collect = (start: number, into: Set<number>): void => {
    const queue = [start]
    while (queue.length > 0) {
      for (const next of waitsFor.get(queue.shift() as number) ?? []) {
        if (waitsFor.has(next) && !into.has(next) && next !== start) {
          into.add(next)
          queue.push(next)
        }
      }
    }
  }
  collect(chosen, up)
  for (const ticket of epic.tickets) {
    const above = new Set<number>()
    collect(ticket.number, above)
    if (above.has(chosen)) {
      down.add(ticket.number)
    }
  }

  return { up, down }
}

// The epic a session is about, as a key: the epic of a ticket it works on,
// else the epic it orchestrates, else the first epic of its repository.
// Undefined when the session has nothing to do with any epic shown.
export function epicOfSession(data: PanelData, sessionId: string | null): string | undefined {
  if (sessionId === null) {
    return undefined
  }
  const epics = buildPanel(data).projects.flatMap(project => project.epics)
  const working = epics.find(epic => epic.tickets.some(ticket => ticket.sessions.some(one => one.row.id === sessionId)))
  if (working !== undefined) {
    return working.key
  }
  const orchestrated = epics.find(epic => epic.orchestrator?.session.id === sessionId)
  if (orchestrated !== undefined) {
    return orchestrated.key
  }
  const self = data.sessions.find(session => session.id === sessionId)
  const repo = self === undefined ? undefined : data.repoOfCwd[self.cwd]

  return repo === undefined ? undefined : epics.find(epic => epic.repo === repo)?.key
}

export function buildPanel(data: PanelData): PanelModel {
  const bindings = bindSessions({
    sessions: data.sessions,
    repoOf: session => data.repoOfCwd[session.cwd],
    epics: data.epics,
    stored: data.stored,
  })
  const byRepo = new Map<string, EpicView[]>()
  for (const epic of [...data.epics].sort((a, b) => a.number - b.number)) {
    byRepo.set(epic.repo, [...(byRepo.get(epic.repo) ?? []), epicView(epic, bindings, data.sessions)])
  }
  const projects = [...byRepo.values()]
    .map(epics => ({ name: epics[0]?.project ?? '', epics }))
    .sort((a, b) => a.name.localeCompare(b.name))

  return { projects }
}
