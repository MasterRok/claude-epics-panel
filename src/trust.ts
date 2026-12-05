// Checks for values read back from `$.store`: every session of the owner,
// of this version of the mod or another, writes there, so nothing read is
// taken to have the shape this version expects.
import type { Binding, Blocker, Epic, Ticket } from './model'

const RULES: readonly string[] = ['brief', 'title', 'branch']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string')
}

function isBlocker(value: unknown): value is Blocker {
  return isRecord(value) && typeof value.repo === 'string' && typeof value.number === 'number' && typeof value.isOpen === 'boolean'
}

function isTicket(value: unknown): value is Ticket {
  return (
    isRecord(value) &&
    typeof value.number === 'number' &&
    typeof value.title === 'string' &&
    typeof value.isOpen === 'boolean' &&
    isStringList(value.labels) &&
    Array.isArray(value.blockers) &&
    value.blockers.every(isBlocker)
  )
}

function isEpic(value: unknown): value is Epic {
  return (
    isRecord(value) &&
    typeof value.repo === 'string' &&
    typeof value.number === 'number' &&
    typeof value.title === 'string' &&
    isStringList(value.labels) &&
    Array.isArray(value.tickets) &&
    value.tickets.every(isTicket)
  )
}

export function isBinding(value: unknown): value is Binding {
  return (
    isRecord(value) &&
    typeof value.sessionId === 'string' &&
    typeof value.repo === 'string' &&
    typeof value.issue === 'number' &&
    typeof value.rule === 'string' &&
    RULES.includes(value.rule) &&
    (value.seenAt === undefined || typeof value.seenAt === 'number')
  )
}

// The bindings of a stored list that have a binding's shape.
export function bindingsIn(value: unknown): Binding[] {
  return Array.isArray(value) ? value.filter(isBinding) : []
}

// The folders of a stored folder map whose answer is a repository or null
// (no remote); a folder with any other answer is asked about again.
export function foldersIn(value: unknown): Record<string, string | null> {
  const folders: Record<string, string | null> = {}
  if (!isRecord(value)) {
    return folders
  }
  for (const [cwd, repo] of Object.entries(value)) {
    if (typeof repo === 'string' || repo === null) {
      folders[cwd] = repo
    }
  }

  return folders
}

// The stored marks of sessions that had their first prompt: session id to time.
export function promptedIn(value: unknown): Record<string, number> {
  if (!isRecord(value)) {
    return {}
  }

  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, number] => typeof entry[1] === 'number'))
}

export type CachedRepo = { at: number; epics: Epic[]; notes: string[] }

export type Snapshot = CachedRepo & { repoOfCwd: Record<string, string> }

// The last good read of all repositories, as one session left it for the
// others, or undefined when what is stored is not one.
export function snapshotIn(value: unknown): Snapshot | undefined {
  const read = cachedRepo(value)
  if (read === undefined || !isRecord(value)) {
    return undefined
  }
  const repoOfCwd: Record<string, string> = {}
  for (const [cwd, repo] of Object.entries(foldersIn(value.repoOfCwd))) {
    if (repo !== null) {
      repoOfCwd[cwd] = repo
    }
  }

  return { ...read, repoOfCwd }
}

// A repository's cached read, or undefined when what is stored is not one.
// A copy written before notes were kept has none.
export function cachedRepo(value: unknown): CachedRepo | undefined {
  if (!isRecord(value) || typeof value.at !== 'number' || !Array.isArray(value.epics) || !value.epics.every(isEpic)) {
    return undefined
  }

  return { at: value.at, epics: value.epics, notes: isStringList(value.notes) ? value.notes : [] }
}
