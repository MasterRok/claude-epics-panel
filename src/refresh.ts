// Loading: the app's sessions, the repositories they live in, and the epics
// of those repositories, with a cache every session of the owner shares.
// Nothing here touches `$.state`: `hooks/register.tsx` applies what is loaded.
import type { EngineInterface } from 'claude-code'

import { keepBindings, transcriptBrief } from './binding'
import { GH, ghProblem, ISSUES_PER_PAGE, isUnreadableRepo, listArgv, parseListPage, parseTickets, repoFromRemote, ticketsArgv } from './github'
import type { ListedIssue } from './github'
import type { Binding, Epic, Loaded, SessionRow, Ticket } from './model'
import { pageCursor, parseSessions, recentSessions, unheardSessions } from './sessions'
import { T } from './text'
import { bindingsIn, cachedRepo, foldersIn, promptedIn, snapshotIn } from './trust'
import type { Snapshot } from './trust'

// As long as the GitHub period, so that several open panels share one read.
const CACHE_MS = 60_000
const MAX_PAGES = 10
// Sub-issues asked for in one tickets request, all epics together.
const TICKETS_PER_CALL = 200
const WRITE_ATTEMPTS = 5

export const KEYS = {
  bindings: 'bindings',
  repoOfCwd: 'repo-of-cwd',
  prompted: 'prompted',
  snapshot: 'snapshot',
  epics: (repo: string): string => `epics:${repo}`,
}

type GhFailure = { kind: 'missing' | 'signed-out' | 'rate-limited' | 'other'; stderr: string }

function isGhFailure(error: unknown): error is GhFailure {
  return typeof error === 'object' && error !== null && 'kind' in error && 'stderr' in error
}

async function callText($: EngineInterface, server: string, tool: string, args: Record<string, unknown>): Promise<string> {
  const result = await $.mcp.call(server, tool, args)
  const text = result.content.map(block => (block.type === 'text' ? block.text : '')).join('\n')
  if (result.isError) {
    throw new Error(text)
  }

  return text
}

async function storedBindings($: EngineInterface): Promise<Binding[]> {
  return bindingsIn(await $.store.get(KEYS.bindings))
}

// The GitHub repository a folder belongs to, or null when it has none.
async function resolveRepo($: EngineInterface, cwd: string): Promise<string | null> {
  try {
    const ran = await $.process.run(['git', '-C', cwd, 'remote', 'get-url', 'origin'])
    if (ran.exitCode !== 0) {
      return null
    }

    return repoFromRemote(ran.stdout) ?? null
  } catch {
    return null
  }
}

// The repository of every folder a recent session lives in. A folder is
// asked about once: the answer, a missing remote included, is kept for all
// sessions of the owner. A forced read asks again about the folders that had
// no remote, which may have one now.
async function repositoriesOf(
  $: EngineInterface,
  sessions: SessionRow[],
  now: number,
  isForced = false,
): Promise<{ repoOfCwd: Record<string, string>; repos: string[] }> {
  const cwds = [...new Set(recentSessions(sessions, now).map(row => row.cwd))].filter(cwd => cwd !== '')
  const byCwd = foldersIn(await $.store.get(KEYS.repoOfCwd))
  let hasChanged = false
  for (const cwd of cwds) {
    if (!(cwd in byCwd) || (isForced && byCwd[cwd] === null)) {
      const repo = await resolveRepo($, cwd)
      hasChanged = hasChanged || byCwd[cwd] !== repo
      byCwd[cwd] = repo
    }
  }
  if (hasChanged) {
    await $.store.set(KEYS.repoOfCwd, byCwd)
  }
  const repoOfCwd: Record<string, string> = {}
  for (const [cwd, repo] of Object.entries(byCwd)) {
    if (repo !== null) {
      repoOfCwd[cwd] = repo
    }
  }
  const repos = [...new Set(cwds.map(cwd => repoOfCwd[cwd]).filter((repo): repo is string => repo !== undefined))].sort()

  return { repoOfCwd, repos }
}

export type SessionsLoad = { sessions: SessionRow[]; stored: Binding[]; selfId: string | null; repoOfCwd: Record<string, string> }

// The app's sessions with this one added and their folders placed in
// repositories, or undefined when the app gave no list.
export async function loadSessions($: EngineInterface): Promise<SessionsLoad | undefined> {
  let listed
  let self
  try {
    listed = parseSessions(await callText($, 'ccd_session_mgmt', 'list_sessions', { limit: 200 }))
    self = parseSessions(await callText($, 'ccd_session_mgmt', 'get_session', { session_id: 'self' }))
  } catch {
    return undefined
  }
  const known = new Set(listed.map(row => row.id))
  const sessions = [...listed, ...self.filter(row => !known.has(row.id))]
  const { repoOfCwd } = await repositoriesOf($, sessions, await $.clock.now())

  return { sessions, stored: await storedBindings($), selfId: self[0]?.id ?? null, repoOfCwd }
}

async function gh($: EngineInterface, argv: string[]): Promise<string> {
  let ran
  try {
    ran = await $.process.run([...GH, ...argv])
  } catch (error) {
    const failure: GhFailure = { kind: ghProblem({ thrown: String(error) }), stderr: String(error) }
    throw failure
  }
  if (ran.exitCode !== 0) {
    const failure: GhFailure = { kind: ghProblem({ exitCode: ran.exitCode, stderr: ran.stderr }), stderr: ran.stderr }
    throw failure
  }
  // A cut answer is not JSON, or worse, JSON of a part: a failed call.
  if (ran.isStdoutTruncated) {
    const failure: GhFailure = { kind: 'other', stderr: 'the answer of gh was cut' }
    throw failure
  }

  return ran.stdout
}

// The epics of one repository, in two cheap steps: the open issues with the
// number of their sub-issues, then the sub-issues of those that have any.
// A list longer than MAX_PAGES pages, or a sub-issue from another
// repository, is said in a note.
async function readRepo($: EngineInterface, repo: string): Promise<{ epics: Epic[]; notes: string[] }> {
  const listed: ListedIssue[] = []
  const notes: string[] = []
  let cursor: string | undefined
  for (let pageNumber = 0; pageNumber < MAX_PAGES; pageNumber += 1) {
    const page = parseListPage(await gh($, listArgv(repo, cursor)))
    listed.push(...page.issues)
    cursor = page.nextCursor
    if (cursor === undefined) {
      break
    }
  }
  if (cursor !== undefined) {
    notes.push(T.note.cut(repo, MAX_PAGES * ISSUES_PER_PAGE))
  }
  const heads = listed.filter(issue => issue.subIssues > 0)
  const tickets = new Map<number, Ticket[]>()
  let batch: ListedIssue[] = []
  let asked = 0
  const flush = async (): Promise<void> => {
    if (batch.length === 0) {
      return
    }
    const parsed = parseTickets(repo, await gh($, ticketsArgv(repo, batch)))
    for (const [epic, list] of parsed.byEpic) {
      tickets.set(epic, list)
    }
    for (const [epic, names] of parsed.foreign) {
      notes.push(T.note.foreign(repo, epic, names))
    }
    batch = []
    asked = 0
  }
  for (const head of heads) {
    if (asked + Math.min(head.subIssues, 100) > TICKETS_PER_CALL) {
      await flush()
    }
    batch.push(head)
    asked += Math.min(head.subIssues, 100)
  }
  await flush()

  const epics = heads
    .map(head => ({ repo, number: head.number, title: head.title, labels: head.labels, tickets: tickets.get(head.number) ?? [] }))
    .filter(epic => epic.tickets.length > 0)

  return { epics, notes }
}

export type GithubLoad =
  | {
      isRead: true
      epics: Epic[]
      notes: string[]
      repoOfCwd: Record<string, string>
      stored: Binding[]
      // The time of this read, or null when no repository could be read and none was cached.
      at: number | null
      // The oldest kept copy among repositories that could not be refreshed.
      staleSince: number | null
      hasFailure: boolean
    }
  | { isRead: false; repoOfCwd: Record<string, string>; ghProblem: 'missing' | 'signed-out' | 'rate-limited' }

// The epics of every repository a recent session lives in.
// - A repository `gh` cannot see is skipped with a note.
// - A repository whose read fails keeps its last copy, with a note.
// - No `gh`, no sign-in or a spent quota stops the read: nothing else can succeed.
export async function loadGithub($: EngineInterface, sessions: SessionRow[], isForced = false): Promise<GithubLoad> {
  const now = await $.clock.now()
  const { repoOfCwd, repos } = await repositoriesOf($, sessions, now, isForced)
  const epics: Epic[] = []
  const notes: string[] = []
  let staleSince: number | null = null
  let hasFailure = false
  let hasData = repos.length === 0
  for (const repo of repos) {
    const cached = cachedRepo(await $.store.get(KEYS.epics(repo)))
    const hasCopy = cached !== undefined
    if (!isForced && hasCopy && now - cached.at < CACHE_MS) {
      epics.push(...cached.epics)
      notes.push(...cached.notes)
      hasData = true
      continue
    }
    try {
      const fresh = await readRepo($, repo)
      await $.store.set(KEYS.epics(repo), { at: now, epics: fresh.epics, notes: fresh.notes })
      epics.push(...fresh.epics)
      notes.push(...fresh.notes)
      hasData = true
    } catch (error) {
      if (!isGhFailure(error)) {
        throw error
      }
      if (error.kind !== 'other') {
        return { isRead: false, repoOfCwd, ghProblem: error.kind }
      }
      if (isUnreadableRepo(error.stderr)) {
        notes.push(T.note.unreadable(repo))
        hasData = true
        continue
      }
      notes.push(T.note.failed(repo))
      hasFailure = true
      if (hasCopy) {
        epics.push(...cached.epics)
        notes.push(...cached.notes)
        staleSince = staleSince === null ? cached.at : Math.min(staleSince, cached.at)
        hasData = true
      }
    }
  }

  return { isRead: true, epics, notes, repoOfCwd, stored: await storedBindings($), at: hasData ? now : null, staleSince, hasFailure }
}

// The last good GitHub read, kept in `$.store` for every session: a session
// that opens the panel shows it at once and reads GitHub after.
export async function readSnapshot($: EngineInterface): Promise<Snapshot | undefined> {
  return snapshotIn(await $.store.get(KEYS.snapshot))
}

// Leaves a good read for the other sessions. A read that failed, in whole or
// for one repository, is not left: the snapshot is the last read known good.
export async function leaveSnapshot($: EngineInterface, load: GithubLoad): Promise<void> {
  if (!load.isRead || load.at === null || load.hasFailure) {
    return
  }
  await $.store.set(KEYS.snapshot, { at: load.at, epics: load.epics, notes: load.notes, repoOfCwd: load.repoOfCwd })
}

// What is loaded once a snapshot is taken in: its epics, under its own time,
// unless this session already shows a read at least as new.
export function applySnapshot(old: Loaded, snapshot: Snapshot): Loaded {
  if (old.githubAt !== null && old.githubAt >= snapshot.at) {
    return old
  }

  return {
    ...old,
    epics: snapshot.epics,
    notes: snapshot.notes,
    repoOfCwd: { ...snapshot.repoOfCwd, ...old.repoOfCwd },
    githubAt: snapshot.at,
    staleSince: null,
  }
}

// What is loaded after a sessions read; `undefined` when the app gave no
// list: the last one stays, marked as possibly old.
export function applySessions(old: Loaded, load: SessionsLoad | undefined): Loaded {
  if (load === undefined) {
    return { ...old, sessionsFailed: true }
  }

  return {
    ...old,
    sessions: load.sessions,
    stored: load.stored,
    selfId: load.selfId ?? old.selfId,
    repoOfCwd: { ...old.repoOfCwd, ...load.repoOfCwd },
    sessionsFailed: false,
  }
}

// True when a sessions read changed nothing a drawing shows: each tick that
// finds the same list then costs no write and no redraw.
export function isSameSessions(old: Loaded, next: Loaded): boolean {
  const part = (value: Loaded): string =>
    JSON.stringify([value.sessions, value.stored, value.selfId, value.repoOfCwd, value.sessionsFailed])

  return part(old) === part(next)
}

// What is loaded after a GitHub read. A read that could not start keeps the
// epics and marks them stale since the last good read.
export function applyGithub(old: Loaded, load: GithubLoad): Loaded {
  if (!load.isRead) {
    return { ...old, repoOfCwd: load.repoOfCwd, ghProblem: load.ghProblem, staleSince: old.staleSince ?? old.githubAt }
  }

  return {
    ...old,
    epics: load.epics,
    notes: load.notes,
    repoOfCwd: load.repoOfCwd,
    stored: load.stored,
    githubAt: load.at ?? old.githubAt,
    staleSince: load.staleSince,
    ghProblem: load.hasFailure ? 'failed' : null,
  }
}

// This session's id in the app (`local_…`), or null when the app does not say.
export async function selfIdOf($: EngineInterface, known: string | null): Promise<string | null> {
  if (known !== null) {
    return known
  }
  try {
    return parseSessions(await callText($, 'ccd_session_mgmt', 'get_session', { session_id: 'self' }))[0]?.id ?? null
  } catch {
    return null
  }
}

// How long a session is remembered as having had its first prompt.
const PROMPTED_FOR_MS = 30 * 24 * 60 * 60 * 1000

// True when this is the first prompt the session `selfId` was ever given,
// and remembers that it had one. The mark is kept in `$.store` by the app's
// session id: a resumed session keeps its id and finds its mark, a forked
// one gets a new id and none, whatever conversation it starts with. A mark
// that cannot be written leaves the prompt counted as the first.
export async function claimFirstPrompt($: EngineInterface, selfId: string): Promise<boolean> {
  const now = await $.clock.now()
  try {
    for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt += 1) {
      const held = await $.store.get(KEYS.prompted, { isVersioned: true })
      const marks = promptedIn(held.value)
      if (marks[selfId] !== undefined) {
        return false
      }
      const kept = Object.fromEntries(Object.entries(marks).filter(([, at]) => now - at <= PROMPTED_FOR_MS))
      const written = await $.store.set(KEYS.prompted, { ...kept, [selfId]: now }, { ifVersion: held.version })
      if (written.isSet) {
        return true
      }
    }
  } catch {
    return true
  }

  return true
}

// The ids of the sessions the app lists, or null when it gave no list.
async function listedIds($: EngineInterface): Promise<Set<string> | null> {
  try {
    return new Set(parseSessions(await callText($, 'ccd_session_mgmt', 'list_sessions', { limit: 200 })).map(row => row.id))
  } catch {
    return null
  }
}

export type BriefRecord = { selfId: string | null; isStored: boolean }

// Stores the issue a session's brief names as this session's binding.
// `isStored` is true once `bindings` holds a binding of this session, this
// one or an earlier; false when the session's id, the read or the write
// failed, so the caller can try again later.
export async function recordBrief($: EngineInterface, link: { repo: string; issue: number }, knownSelfId: string | null): Promise<BriefRecord> {
  const selfId = await selfIdOf($, knownSelfId)
  if (selfId === null) {
    return { selfId, isStored: false }
  }
  const now = await $.clock.now()
  const mine: Binding = { sessionId: selfId, repo: link.repo, issue: link.issue, rule: 'brief', seenAt: now }
  const listed = await listedIds($)
  // Every session writes this one list: write only over the version that was
  // read, and read again when another session got there first.
  try {
    for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt += 1) {
      const held = await $.store.get(KEYS.bindings, { isVersioned: true })
      const list = bindingsIn(held.value)
      if (list.some(binding => binding.sessionId === selfId)) {
        return { selfId, isStored: true }
      }
      const written = await $.store.set(KEYS.bindings, [...keepBindings(list, listed, now), mine], { ifVersion: held.version })
      if (written.isSet) {
        return { selfId, isStored: true }
      }
    }
  } catch {
    return { selfId, isStored: false }
  }

  return { selfId, isStored: false }
}

// `list_events` pages a transcript from its newest messages back.
const EVENTS_PER_PAGE = 1000
const MAX_EVENT_PAGES = 10

// The oldest page of a session's transcript in the app, or undefined when the
// transcript is longer than the pages read. Throws when the app gave no page.
async function oldestPage($: EngineInterface, sessionId: string): Promise<string | undefined> {
  let before: string | undefined
  for (let index = 0; index < MAX_EVENT_PAGES; index += 1) {
    const args = before === undefined ? { session_id: sessionId, limit: EVENTS_PER_PAGE } : { session_id: sessionId, limit: EVENTS_PER_PAGE, before_uuid: before }
    const page = await callText($, 'ccd_session_mgmt', 'list_events', args)
    before = pageCursor(page)
    if (before === undefined) {
      return page
    }
  }

  return undefined
}

// The brief of every session whose first prompt the mod never heard (it
// started before the mod was loaded in it), read once from the first message
// of its transcript and stored as the mod stores a brief it hears; the
// session is then marked as having had its first prompt. A session whose
// transcript holds no message yet, or that the app would not page, is read
// again next time; one too long to page is marked with no brief. Returns how
// many briefs were stored.
export async function readBriefs($: EngineInterface, data: { sessions: SessionRow[]; repoOfCwd: Record<string, string>; selfId: string | null }): Promise<number> {
  const stored = await storedBindings($)
  const unheard = unheardSessions({
    ...data,
    boundIds: new Set(stored.map(binding => binding.sessionId)),
    prompted: promptedIn(await $.store.get(KEYS.prompted)),
    now: await $.clock.now(),
  })
  let count = 0
  for (const row of unheard) {
    let page: string | undefined
    try {
      page = await oldestPage($, row.id)
    } catch {
      continue
    }
    const brief = page === undefined ? null : transcriptBrief(page)
    if (brief === undefined) {
      continue
    }
    if (brief !== null) {
      if (!(await recordBrief($, brief, row.id)).isStored) {
        continue
      }
      count += 1
    }
    await claimFirstPrompt($, row.id)
  }

  return count
}
