// The contract of the values this mod keeps in `$.state`. The engine wants it
// self-contained, so the shared types are declared here and `src/model.ts`
// hands them on to the code. A repository is written "owner/name" everywhere.
export type Blocker = { repo: string; number: number; isOpen: boolean }

export type Ticket = { number: number; title: string; isOpen: boolean; labels: string[]; blockers: Blocker[] }

export type Epic = { repo: string; number: number; title: string; labels: string[]; tickets: Ticket[] }

export type SessionState = 'needs_input' | 'failed' | 'working' | 'unread' | 'idle'

export type SessionRow = {
  id: string
  title: string
  cwd: string
  branch?: string
  state: SessionState
  isArchived: boolean
  startedBy?: string
  link?: string
  lastActivityAt: string
}

export type BindingRule = 'brief' | 'title' | 'branch'

// `seenAt`, on a binding stored in `$.store`: when its session was last in
// the app's list as a session wrote the list.
export type Binding = { sessionId: string; repo: string; issue: number; rule: BindingRule; seenAt?: number }

export type TicketStatus = 'done' | 'needs' | 'failed' | 'working' | 'unread' | 'idle' | 'blocked' | 'human' | 'ready'

export type ViewMode = 'flow' | 'board'

// What the panel has loaded: epics, sessions, bindings and how fresh they are.
export type Loaded = {
  epics: Epic[]
  sessions: SessionRow[]
  stored: Binding[]
  repoOfCwd: Record<string, string>
  githubAt: number | null
  staleSince: number | null
  notes: string[]
  // What stands between the panel and GitHub, when something does.
  ghProblem: 'missing' | 'signed-out' | 'rate-limited' | 'failed' | null
  // True while the app's session list could not be read: states may be old.
  sessionsFailed: boolean
  selfId: string | null
  // True once the session's first prompt typed by the person was looked at.
  hasSeenPrompt: boolean
  // The issue that first prompt names, until it is stored in `bindings`.
  pendingBrief: { repo: string; issue: number } | null
}

// What the person chose in the panel.
export type ViewState = {
  mode: ViewMode
  hideDone: boolean
  epicKey: string | null
  ticket: number | null
  openWaves: string[]
  refusedOpen: string | null
  // The zoom in percent (`src/canvas.ts`) and where the flowchart's window
  // stands over the chart, in cells from its top left corner.
  zoom: number
  pan: { x: number; y: number }
}

declare module 'claude-code' {
  interface PluginState {
    epics: { loaded: Shaped<Loaded>; view: Shaped<ViewState> }
  }
}
