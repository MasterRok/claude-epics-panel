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
