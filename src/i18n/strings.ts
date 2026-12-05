// The words of the panel in one language. Marks, colours and the layout of
// figures are the same in every language and live in `../text`.
import type { BindingRule, TicketStatus } from '../model'

export type Strings = {
  title: string
  loading: string
  desktopOnly: string
  opened: string
  status: Record<TicketStatus, string>
  // How a session was matched to its ticket.
  rule: Record<BindingRule, string>
  viaStartedBy: string
  type: { human: string; agent: string; none: string }
  waits: (blockers: string) => string
  note: {
    unreadable: (repo: string) => string
    failed: (repo: string) => string
    cut: (repo: string, read: number) => string
    foreign: (repo: string, epic: number, names: string[]) => string
  }
  gh: { missing: string; 'signed-out': string; 'rate-limited': string; failed: string }
  sessions: string
  expand: string
  collapse: string
  sessionsFailed: string
  mode: { flow: string; board: string }
  hideDone: string
  updated: (time: string) => string
  stale: (time: string) => string
  closable: string
  openSession: string
  orchestrator: string
  noOrchestrator: string
  empty: string
  wave: (n: number) => string
  waveState: { now: string; later: string; done: string }
  allDone: string
  openGithub: string
  openRefused: string
  fact: { epic: string; type: string; status: string; waits: string; holds: string; session: string }
  noSession: string
  // "3 tickets": a count of tickets with the form of the word that fits it.
  tickets: (n: number) => string
}
