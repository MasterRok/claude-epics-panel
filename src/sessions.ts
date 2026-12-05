// The app's session list, as the mod reads it.
import type { SessionRow, SessionState } from './model'

const STATES: readonly string[] = ['needs_input', 'failed', 'working', 'unread', 'idle']
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

// The JSON text `list_sessions` (an array) and `get_session` (one object)
// return. Text that is not JSON gives no rows; an unknown state counts as idle.
export function parseSessions(json: string): SessionRow[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    return []
  }
  const rows: SessionRow[] = []
  for (const raw of Array.isArray(parsed) ? parsed : [parsed]) {
    if (raw === null || typeof raw !== 'object') {
      continue
    }
    const fields = raw as Record<string, unknown>
    if (typeof fields.sessionId !== 'string') {
      continue
    }
    const state = text(fields.state)
    const row: SessionRow = {
      id: fields.sessionId,
      title: text(fields.title),
      cwd: text(fields.cwd),
      state: STATES.includes(state) ? (state as SessionState) : 'idle',
      isArchived: fields.isArchived === true,
      lastActivityAt: text(fields.lastActivityAt),
    }
    if (typeof fields.branch === 'string') {
      row.branch = fields.branch
    }
    if (typeof fields.startedBy === 'string') {
      row.startedBy = fields.startedBy
    }
    if (typeof fields.link === 'string') {
      row.link = fields.link
    }
    rows.push(row)
  }

  return rows
}

// The sessions whose repositories the panel scans: not archived, active in the last 30 days.
export function recentSessions(rows: SessionRow[], nowMs: number): SessionRow[] {
  return rows.filter(row => !row.isArchived && nowMs - Date.parse(row.lastActivityAt) <= THIRTY_DAYS_MS)
}

// The sessions whose first prompt the mod never heard: recent, in a
// repository the panel scans, not this one, with no stored brief and no mark
// of a first prompt. The most recently active first.
export function unheardSessions(args: {
  sessions: SessionRow[]
  repoOfCwd: Record<string, string>
  boundIds: ReadonlySet<string>
  prompted: Record<string, number>
  selfId: string | null
  now: number
}): SessionRow[] {
  return recentSessions(args.sessions, args.now)
    .filter(row => row.id !== args.selfId && args.repoOfCwd[row.cwd] !== undefined && !args.boundIds.has(row.id) && args.prompted[row.id] === undefined)
    .sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt))
}

// The cursor `list_events` gives to the page before this one, read from the
// page's header alone (the lines before the first empty one), so that a
// transcript quoting such a line is not taken for it. Undefined on the oldest page.
export function pageCursor(page: string): string | undefined {
  const lines = page.split('\n')
  const blank = lines.indexOf('')
  const header = blank === -1 ? lines : lines.slice(0, blank)
  for (const line of header) {
    const cursor = /^Pass before_uuid="([^"]+)"/.exec(line)?.[1]
    if (cursor !== undefined) {
      return cursor
    }
  }

  return undefined
}
