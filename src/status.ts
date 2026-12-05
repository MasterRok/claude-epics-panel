// One status per ticket, merged from the issue and the sessions bound to it.
import type { TicketFacts } from './graph'
import type { SessionRow, SessionState, Ticket, TicketStatus } from './model'

// The session state that speaks for a ticket when several sessions are on it.
const RANK: SessionState[] = ['needs_input', 'failed', 'working', 'unread', 'idle']

const BY_STATE: Record<SessionState, TicketStatus> = {
  needs_input: 'needs',
  failed: 'failed',
  working: 'working',
  unread: 'unread',
  idle: 'idle',
}

export function leadSession(sessions: SessionRow[]): SessionRow | undefined {
  return [...sessions].sort((a, b) => RANK.indexOf(a.state) - RANK.indexOf(b.state))[0]
}

export function ticketStatus(ticket: Ticket, facts: TicketFacts, sessions: SessionRow[]): TicketStatus {
  if (!ticket.isOpen) {
    return 'done'
  }
  const lead = leadSession(sessions)
  if (lead !== undefined) {
    return BY_STATE[lead.state]
  }
  if (facts.openBlockers.length > 0) {
    return 'blocked'
  }
  if (ticket.labels.includes('ready-for-human')) {
    return 'human'
  }

  return 'ready'
}

export type EpicCounts = { done: number; total: number; needs: number; working: number; human: number; ready: number; idle: number }

export function epicCounts(statuses: TicketStatus[]): EpicCounts {
  const count = (status: TicketStatus): number => statuses.filter(one => one === status).length

  return {
    done: count('done'),
    total: statuses.length,
    needs: count('needs'),
    working: count('working'),
    human: count('human'),
    ready: count('ready'),
    idle: count('idle'),
  }
}
