import { expect, mock, test } from 'claude-code/testing'

const NOON = Date.parse('2026-12-05T12:00:00.000Z')
const AT = '2026-12-05T11:00:00.000Z'
const session = (sessionId: string, cwd: string, title = '') => ({ sessionId, title, cwd, state: 'idle', isArchived: false, lastActivityAt: AT })
const SELF = session('local_self', '/w/r', 'me')

// One page of a repository's open issues: a single epic with one sub-issue.
function page(epicNumber: number, nextCursor?: string): string {
  return JSON.stringify({
    data: {
      repository: {
        issues: {
          pageInfo: { hasNextPage: nextCursor !== undefined, endCursor: nextCursor ?? null },
          nodes: [{ number: epicNumber, title: `Epic ${epicNumber}`, labels: { nodes: [] }, subIssuesSummary: { total: 1 } }],
        },
      },
    },
  })
}

// The sub-issues of the epics a tickets request names: one open ticket each.
function tickets(query: string): string {
  const repository: Record<string, unknown> = {}
  for (const [, epic] of query.matchAll(/e(\d+):issue/g)) {
    repository[`e${epic}`] = {
      subIssues: { nodes: [{ number: Number(epic) + 1, title: 'Ticket', state: 'OPEN', labels: { nodes: [] }, blockedBy: { nodes: [] } }] },
    }
  }

  return JSON.stringify({ data: { repository } })
}

type Ran = { exitCode: number; stdout?: string; stderr?: string; isTruncated?: boolean }
type World = {
  sessions?: unknown[]
  git?: Record<string, string | null>
  // The answer to a list request; a tickets request is answered from what it asks unless this returns a failure.
  gh?: (repo: string, cursor: string | undefined, kind: 'list' | 'tickets') => Ran
  store?: Record<string, unknown>
  pane?: 'placed' | 'hidden' | 'closed'
  // What another session writes to `bindings` between this one's read and its first write.
  racingBindings?: unknown[]
  // The conversation as `$.session.messages` gives it before the first prompt.
  history?: unknown[]
  // The answer to a tickets request, in place of one open ticket per epic.
  tickets?: (query: string) => string
}
type Held = { value: unknown; version: number }

// A versioned key-value memory, as the engine keeps `$.state` and `$.store`.
function memory(entries: Record<string, unknown> = {}) {
  const held = new Map<string, Held>(Object.entries(entries).map(([key, value]) => [key, { value, version: 1 }]))
  const get = (key: string): Held => held.get(key) ?? { value: undefined, version: 0 }
  const set = (key: string, value: unknown, ifVersion: number | undefined) => {
    const now = get(key)
    if (ifVersion !== undefined && ifVersion !== now.version) {
      return { isSet: false, version: now.version }
    }
    held.set(key, { value, version: now.version + 1 })

    return { isSet: true, version: now.version + 1 }
  }

  return { get, set }
}

// Stands in for the engine beneath the mod: the app's session list, `git` and `gh`.
function world(on: any, options: World) {
  const state = memory()
  const store = memory(options.store)
  const live = {
    pane: options.pane ?? 'closed',
    isSessionListDown: false,
    isSelfDown: false,
    isStoreDown: false,
    sessions: options.sessions ?? [session('local_a', '/w/r', '#20 x')],
  }
  const calls = { mcp: [] as any[], git: [] as string[], gh: [] as string[][], panes: 0, loadedWrites: 0, state, store, live, loadedAtFirstCall: undefined as any }
  const git = options.git ?? { '/w/r': 'git@github.com:o/r.git' }
  const gh = options.gh ?? (() => ({ exitCode: 0, stdout: page(19) }))
  on('command.register', () => ({ value: { command: 'epics' } }))
  on('ui.open', () => {
    live.pane = 'placed'

    return { value: { isPlaced: true } }
  })
  on('session.surfaces', () => ({ value: ['desktop'] }))
  on('ui.panes', () => {
    calls.panes += 1

    return { value: live.pane === 'closed' ? [] : [{ id: 'epics', title: 'Эпики', isShown: live.pane === 'placed', isFocused: false, isPlaced: live.pane === 'placed' }] }
  })
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('prompt.submit', (_: unknown, e: any) => ({ text: e.text }))
  on('session.messages', () => ({ value: options.history ?? [] }))
  on('state.get', (_: unknown, e: any) => ({ value: state.get(`${e.plugin}.${e.key}`) }))
  on('state.set', (_: unknown, e: any) => {
    if (e.key === 'loaded') {
      calls.loadedWrites += 1
    }

    return { value: state.set(`${e.plugin}.${e.key}`, e.value, e.ifVersion) }
  })
  // A versioned read is answered `{ value, version }`, a plain one `{ value }`.
  on('store.get', (_: unknown, e: any) => (e.isVersioned === true ? store.get(e.key) : { value: store.get(e.key).value }))
  let race = options.racingBindings
  on('store.set', (_: unknown, e: any) => {
    if (live.isStoreDown) {
      throw new Error('The store refused the write.')
    }
    if (e.key === 'bindings' && race !== undefined) {
      store.set('bindings', race, undefined)
      race = undefined
    }

    return { value: store.set(e.key, e.value, e.ifVersion) }
  })
  on('mcp.call', (_: unknown, e: any) => {
    if (calls.mcp.length === 0) {
      // What the mod had on show before it asked the app for anything.
      calls.loadedAtFirstCall = (state.get('epics.loaded').value as { value: unknown } | undefined)?.value
    }
    calls.mcp.push({ server: e.server, tool: e.tool, args: e.args })
    if ((e.tool === 'list_sessions' && live.isSessionListDown) || (e.tool === 'get_session' && live.isSelfDown)) {
      return { value: { content: [{ type: 'text', text: 'The app is busy.' }], isError: true } }
    }

    return { value: { content: [{ type: 'text', text: JSON.stringify(e.tool === 'list_sessions' ? live.sessions : SELF) }], isError: false } }
  })
  on('process.run', (_: unknown, e: any) => {
    const argv: string[] = [...e.argv]
    const done = (ran: Ran) => ({
      value: { exitCode: ran.exitCode, stdout: ran.stdout ?? '', stderr: ran.stderr ?? '', isStdoutTruncated: ran.isTruncated === true, isStderrTruncated: false },
    })
    if (argv[0] === 'git') {
      const folder = argv[2] ?? ''
      calls.git.push(folder)
      const remote = git[folder]

      return remote === null || remote === undefined ? done({ exitCode: 128, stderr: 'fatal: not a git repository' }) : done({ exitCode: 0, stdout: `${remote}\n` })
    }
    if (argv[0] !== '/usr/bin/env' || argv[1] !== 'gh') {
      throw new Error(`unexpected program: ${argv.join(' ')}`)
    }
    calls.gh.push(argv)
    const value = (name: string): string | undefined => argv.find(one => one.startsWith(`${name}=`))?.slice(name.length + 1)
    const query = value('query') ?? ''
    const kind = query.includes('subIssues(first:') ? 'tickets' : 'list'
    const answer = gh(`${value('owner')}/${value('name')}`, value('cursor'), kind)

    return done(kind === 'tickets' && answer.exitCode === 0 ? { exitCode: 0, stdout: (options.tickets ?? tickets)(query) } : answer)
  })

  return calls
}

async function open($: any): Promise<void> {
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'epics', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 206 } })
}

// What the mod keeps in `$.state` under `loaded`, without the atom's shape tag.
function loaded(calls: ReturnType<typeof world>): any {
  return (calls.state.get('epics.loaded').value as { value: unknown }).value
}

const numbers = (calls: ReturnType<typeof world>): number[] => loaded(calls).epics.map((epic: any) => epic.number)
const kinds = (calls: ReturnType<typeof world>): string[] => calls.gh.map(argv => (argv.join(' ').includes('subIssues(first:') ? 'tickets' : 'list'))

test('sessions are listed with limit 200 and this session is added', async ($, on) => {
  mock.clock(on, { now: NOON })
  const calls = world(on, {})
  await open($)
  expect(calls.mcp.slice(0, 2)).toEqual([
    { server: 'ccd_session_mgmt', tool: 'list_sessions', args: { limit: 200 } },
    { server: 'ccd_session_mgmt', tool: 'get_session', args: { session_id: 'self' } },
  ])
  const state = loaded(calls)
  expect(state.sessions.map((row: any) => row.id)).toEqual(['local_a', 'local_self'])
  expect(state.selfId).toBe('local_self')
  expect(state.sessionsFailed).toBe(false)
})

test('a session list that fails is said, and the last one stays', async ($, on) => {
  const clock = mock.clock(on, { now: NOON })
  const calls = world(on, {})
  await open($)
  calls.live.isSessionListDown = true
  await clock.advance(5_000)
  await clock.settle()
  expect(loaded(calls).sessionsFailed).toBe(true)
  expect(loaded(calls).sessions.map((row: any) => row.id)).toEqual(['local_a', 'local_self'])
})

test('an epic is read in two cheap steps: the list, then its tickets', async ($, on) => {
  mock.clock(on, { now: NOON })
  const calls = world(on, {})
  await open($)
  expect(kinds(calls)).toEqual(['list', 'tickets'])
  expect(loaded(calls).epics).toEqual([
    { repo: 'o/r', number: 19, title: 'Epic 19', labels: [], tickets: [{ number: 20, title: 'Ticket', isOpen: true, labels: [], blockers: [] }] },
  ])
})

test('a folder with no GitHub remote is skipped without a note', async ($, on) => {
  mock.clock(on, { now: NOON })
  const calls = world(on, { git: { '/w/r': null } })
  await open($)
  expect(calls.gh).toEqual([])
  expect(loaded(calls).notes).toEqual([])
  expect(calls.store.get('repo-of-cwd').value).toEqual({ '/w/r': null })
  await open($)
  expect(calls.git).toEqual(['/w/r'])
})

test('a session tick that finds nothing new writes nothing', async ($, on) => {
  const clock = mock.clock(on, { now: NOON })
  const calls = world(on, {})
  await open($)
  const writes = calls.loadedWrites
  await clock.advance(5_000)
  await clock.settle()
  expect(calls.loadedWrites).toBe(writes)
  calls.live.isSessionListDown = true
  await clock.advance(5_000)
  await clock.settle()
  expect(calls.loadedWrites).toBe(writes + 1)
  await clock.advance(5_000)
  await clock.settle()
  expect(calls.loadedWrites).toBe(writes + 1)
  calls.live.isSessionListDown = false
  calls.live.sessions.push(session('local_new', '/w/r', '#20 y'))
  await clock.advance(5_000)
  await clock.settle()
  expect(calls.loadedWrites).toBe(writes + 2)
  expect(loaded(calls).sessions.map((row: any) => row.id)).toEqual(['local_a', 'local_new', 'local_self'])
})

test('a session in a new folder is placed at the next session tick, with no GitHub read', async ($, on) => {
  const clock = mock.clock(on, { now: NOON })
  const calls = world(on, { git: { '/w/r': 'git@github.com:o/r.git', '/w/new': 'git@github.com:o/r.git' } })
  await open($)
  const reads = calls.gh.length
  calls.live.sessions.push(session('local_new', '/w/new', '#20 y'))
  await clock.advance(5_000)
  await clock.settle()
  expect(loaded(calls).repoOfCwd).toEqual({ '/w/r': 'o/r', '/w/new': 'o/r' })
  expect(calls.gh.length).toBe(reads)
})

test('a repository gh cannot read is skipped and named', async ($, on) => {
  mock.clock(on, { now: NOON })
  const calls = world(on, {
    sessions: [session('local_a', '/w/r'), session('local_b', '/w/secret')],
    git: { '/w/r': 'git@github.com:o/r.git', '/w/secret': 'git@github.com:o/secret.git' },
    gh: repo => (repo === 'o/secret' ? { exitCode: 1, stderr: "GraphQL: Could not resolve to a Repository with the name 'o/secret'." } : { exitCode: 0, stdout: page(19) }),
  })
  await open($)
  const state = loaded(calls)
  expect(state.epics.map((epic: any) => `${epic.repo}#${epic.number}`)).toEqual(['o/r#19'])
  expect(state.notes).toEqual(['Не удалось прочитать o/secret'])
  expect([state.staleSince, state.ghProblem]).toEqual([null, null])
})

test('a shared cache younger than a minute is reused', async ($, on) => {
  mock.clock(on, { now: NOON })
  const cached = { repo: 'o/r', number: 99, title: 'From the cache', labels: [], tickets: [] }
  const calls = world(on, { store: { 'repo-of-cwd': { '/w/r': 'o/r' }, 'epics:o/r': { at: NOON - 50_000, epics: [cached] } } })
  await open($)
  expect(calls.gh.length).toBe(0)
  expect(loaded(calls).epics).toEqual([cached])
})

test('a shared cache older than a minute is read again', async ($, on) => {
  mock.clock(on, { now: NOON })
  const calls = world(on, { store: { 'repo-of-cwd': { '/w/r': 'o/r' }, 'epics:o/r': { at: NOON - 70_000, epics: [] } } })
  await open($)
  expect(kinds(calls)).toEqual(['list', 'tickets'])
  expect(numbers(calls)).toEqual([19])
})

test('every page of the list is read', async ($, on) => {
  mock.clock(on, { now: NOON })
  const calls = world(on, { gh: (_, cursor) => ({ exitCode: 0, stdout: cursor === undefined ? page(19, 'c1') : page(30) }) })
  await open($)
  expect(kinds(calls)).toEqual(['list', 'list', 'tickets'])
  expect(calls.gh[1]?.slice(-2)).toEqual(['-f', 'cursor=c1'])
  expect(numbers(calls)).toEqual([19, 30])
})

test('a cut answer from gh is a failed read, not data', async ($, on) => {
  mock.clock(on, { now: NOON })
  const calls = world(on, { gh: () => ({ exitCode: 0, stdout: page(19), isTruncated: true }) })
  await open($)
  const state = loaded(calls)
  expect([state.epics, state.ghProblem, state.notes]).toEqual([[], 'failed', ['Не удалось обновить o/r']])
})

test('a list longer than the pages read says it was cut', async ($, on) => {
  mock.clock(on, { now: NOON })
  let pageNumber = 0
  const calls = world(on, {
    gh: () => {
      pageNumber += 1

      return { exitCode: 0, stdout: page(pageNumber * 10, `c${pageNumber}`) }
    },
  })
  await open($)
  expect(kinds(calls).filter(kind => kind === 'list').length).toBe(10)
  expect(loaded(calls).notes).toEqual(['В o/r больше 1000 открытых тикетов: прочитаны первые 1000'])
})

test('a sub-issue from another repository is left out and named', async ($, on) => {
  mock.clock(on, { now: NOON })
  const sub = (number: number, repo: string) => ({
    number,
    title: `Ticket ${number}`,
    state: 'OPEN',
    repository: { nameWithOwner: repo },
    labels: { nodes: [] },
    blockedBy: { nodes: [] },
  })
  const calls = world(on, {
    tickets: () => JSON.stringify({ data: { repository: { e19: { subIssues: { nodes: [sub(20, 'o/r'), sub(5, 'o/other')] } } } } }),
  })
  await open($)
  const state = loaded(calls)
  expect(state.epics[0].tickets.map((ticket: any) => ticket.number)).toEqual([20])
  expect(state.notes).toEqual(['#19 в o/r: подзадачи из других репозиториев не показаны — o/other#5'])
})

test('values of the wrong shape in the shared store are not trusted', async ($, on) => {
  mock.clock(on, { now: NOON })
  const calls = world(on, {
    store: {
      'repo-of-cwd': { '/w/r': 42 },
      'epics:o/r': { at: NOON - 1_000, epics: 'not a list' },
      bindings: [{ sessionId: 'local_a', repo: 'o/r', issue: 'twenty' }, 'junk', { sessionId: 'local_a', repo: 'o/r', issue: 20, rule: 'brief' }],
    },
  })
  await open($)
  const state = loaded(calls)
  expect(calls.git).toEqual(['/w/r'])
  expect(numbers(calls)).toEqual([19])
  expect(state.stored).toEqual([{ sessionId: 'local_a', repo: 'o/r', issue: 20, rule: 'brief' }])
})

test('a failed refresh keeps the data and marks it stale', async ($, on) => {
  const clock = mock.clock(on, { now: NOON })
  let isDown = false
  const calls = world(on, { gh: () => (isDown ? { exitCode: 1, stderr: 'error connecting to api.github.com' } : { exitCode: 0, stdout: page(19) }) })
  await open($)
  isDown = true
  await clock.advance(60_000)
  await clock.settle()
  let state = loaded(calls)
  expect(numbers(calls)).toEqual([19])
  expect([state.staleSince, state.ghProblem, state.notes]).toEqual([NOON, 'failed', ['Не удалось обновить o/r']])
  isDown = false
  await clock.advance(60_000)
  await clock.settle()
  state = loaded(calls)
  expect([state.staleSince, state.ghProblem, state.notes, state.githubAt]).toEqual([null, null, [], NOON + 120_000])
})

test('a first read that fails says so instead of loading for ever', async ($, on) => {
  mock.clock(on, { now: NOON })
  const calls = world(on, { gh: () => ({ exitCode: 1, stderr: 'error connecting to api.github.com' }) })
  await open($)
  const state = loaded(calls)
  expect([state.ghProblem, state.notes, state.epics, state.githubAt]).toEqual(['failed', ['Не удалось обновить o/r'], [], null])
})

test('a rate limit is named, stops the read and keeps the data', async ($, on) => {
  const clock = mock.clock(on, { now: NOON })
  let isLimited = false
  const calls = world(on, {
    sessions: [session('local_a', '/w/r'), session('local_b', '/w/s')],
    git: { '/w/r': 'git@github.com:o/r.git', '/w/s': 'git@github.com:o/s.git' },
    gh: () => (isLimited ? { exitCode: 1, stderr: 'GraphQL: API rate limit exceeded for user ID 1.' } : { exitCode: 0, stdout: page(19) }),
  })
  await open($)
  const before = calls.gh.length
  isLimited = true
  await clock.advance(60_000)
  await clock.settle()
  const state = loaded(calls)
  expect(calls.gh.length).toBe(before + 1)
  expect([state.ghProblem, state.staleSince]).toEqual(['rate-limited', NOON])
  expect(state.epics.length).toBe(2)
})

test('gh missing is reported and sessions still load', async ($, on) => {
  mock.clock(on, { now: NOON })
  // `gh` is started through /usr/bin/env, which exits 127 when there is no such program.
  const calls = world(on, { gh: () => ({ exitCode: 127, stderr: 'env: gh: No such file or directory' }) })
  await open($)
  const state = loaded(calls)
  expect(state.ghProblem).toBe('missing')
  expect(state.sessions.length).toBe(2)
})

test('the first prompt records its brief link, later prompts do not', async ($, on) => {
  mock.clock(on, { now: NOON })
  const calls = world(on, {})
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.prompt.submit({ text: '/mattpocock-skills:implement https://github.com/o/r/issues/27', wait: false, origin: { kind: 'composer' } })
  const expected = [{ sessionId: 'local_self', repo: 'o/r', issue: 27, rule: 'brief', seenAt: NOON }]
  expect(calls.store.get('bindings').value).toEqual(expected)
  await $.prompt.submit({ text: '/mattpocock-skills:implement https://github.com/o/r/issues/28', wait: false, origin: { kind: 'composer' } })
  expect(calls.store.get('bindings').value).toEqual(expected)
})

const BRIEF = '/mattpocock-skills:implement https://github.com/o/r/issues/27'
const BOUND_27 = [{ sessionId: 'local_self', repo: 'o/r', issue: 27, rule: 'brief', seenAt: NOON }]
const typed = (text: string) => ({ text, wait: false, origin: { kind: 'composer' } }) as const

test('a brief that could not be stored is stored at a later prompt, with the first prompt\'s link', async ($, on) => {
  mock.clock(on, { now: NOON })
  const calls = world(on, {})
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  calls.live.isSelfDown = true
  await $.prompt.submit(typed(BRIEF))
  expect(calls.store.get('bindings').value).toBeUndefined()
  calls.live.isSelfDown = false
  calls.live.isStoreDown = true
  await $.prompt.submit(typed('go on'))
  expect(calls.store.get('bindings').value).toBeUndefined()
  calls.live.isStoreDown = false
  await $.prompt.submit(typed('/mattpocock-skills:implement https://github.com/o/r/issues/28'))
  expect(calls.store.get('bindings').value).toEqual(BOUND_27)
})

test('the first prompt after a resume is not the session\'s first', async ($, on) => {
  mock.clock(on, { now: NOON })
  const calls = world(on, {})
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.prompt.submit(typed('Fix the login page'))
  expect(calls.store.get('prompted').value).toEqual({ local_self: NOON })
  // A resume starts a new process: the module and `$.state` start over, the shared store stays.
  calls.state.set('epics.loaded', undefined, undefined)
  await $.prompt.submit(typed(BRIEF))
  expect(calls.store.get('bindings').value).toBeUndefined()
})

test('a session forked from another records its brief though it holds the other\'s answers', async ($, on) => {
  mock.clock(on, { now: NOON })
  const history = [
    { role: 'user', text: 'Plan the epic', toolUses: [] },
    { role: 'assistant', text: 'Here is the plan.', toolUses: [] },
  ]
  const calls = world(on, { history, store: { prompted: { local_parent: NOON - 1_000 } } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.prompt.submit(typed(BRIEF))
  expect(calls.store.get('bindings').value).toEqual(BOUND_27)
})

test('a prompt the person did not type is passed over', async ($, on) => {
  mock.clock(on, { now: NOON })
  const calls = world(on, {})
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.prompt.submit({ ...typed('/mattpocock-skills:implement https://github.com/o/r/issues/30'), isMeta: true })
  await $.prompt.submit({ text: '/mattpocock-skills:implement https://github.com/o/r/issues/31', wait: false, origin: { kind: 'task-notification' } })
  expect(calls.store.get('bindings').value).toBeUndefined()
  await $.prompt.submit(typed(BRIEF))
  expect(calls.store.get('bindings').value).toEqual(BOUND_27)
})

test('a first prompt that runs a command records the link in its arguments', async ($, on) => {
  mock.clock(on, { now: NOON })
  const calls = world(on, {})
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.prompt.submit({
    ...typed('/mattpocock-skills:implement'),
    command: { name: 'mattpocock-skills:implement', args: 'https://github.com/o/r/issues/27' },
  })
  expect(calls.store.get('bindings').value).toEqual(BOUND_27)
})

test('writing the bindings drops those of sessions gone from the app for 30 days', async ($, on) => {
  mock.clock(on, { now: NOON })
  const DAY = 24 * 60 * 60 * 1000
  const listedOld = { sessionId: 'local_a', repo: 'o/r', issue: 20, rule: 'brief', seenAt: NOON - 40 * DAY }
  const goneLately = { sessionId: 'local_lately', repo: 'o/r', issue: 21, rule: 'brief', seenAt: NOON - 29 * DAY }
  const goneLong = { sessionId: 'local_long', repo: 'o/r', issue: 22, rule: 'brief', seenAt: NOON - 31 * DAY }
  const unstamped = { sessionId: 'local_unstamped', repo: 'o/r', issue: 23, rule: 'brief' }
  const calls = world(on, { store: { bindings: [listedOld, goneLately, goneLong, unstamped] } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.prompt.submit(typed(BRIEF))
  expect(calls.store.get('bindings').value).toEqual([
    { ...listedOld, seenAt: NOON },
    goneLately,
    { ...unstamped, seenAt: NOON },
    { sessionId: 'local_self', repo: 'o/r', issue: 27, rule: 'brief', seenAt: NOON },
  ])
})

test('a session list that cannot be read drops no binding', async ($, on) => {
  mock.clock(on, { now: NOON })
  const goneLong = { sessionId: 'local_long', repo: 'o/r', issue: 22, rule: 'brief', seenAt: NOON - 31 * 24 * 60 * 60 * 1000 }
  const calls = world(on, { store: { bindings: [goneLong] } })
  calls.live.isSessionListDown = true
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.prompt.submit(typed(BRIEF))
  expect(calls.store.get('bindings').value).toEqual([goneLong, { sessionId: 'local_self', repo: 'o/r', issue: 27, rule: 'brief', seenAt: NOON }])
})

test('writing the bindings drops entries of the wrong shape', async ($, on) => {
  mock.clock(on, { now: NOON })
  const calls = world(on, { store: { bindings: ['junk', { sessionId: 'local_a', issue: 'twenty' }] } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.prompt.submit(typed(BRIEF))
  expect(calls.store.get('bindings').value).toEqual(BOUND_27)
})

test('two sessions recording at once both keep their link', async ($, on) => {
  mock.clock(on, { now: NOON })
  const other = { sessionId: 'local_other', repo: 'o/r', issue: 22, rule: 'brief', seenAt: NOON }
  const calls = world(on, { racingBindings: [other] })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.prompt.submit({ text: '/mattpocock-skills:implement https://github.com/o/r/issues/27', wait: false, origin: { kind: 'composer' } })
  expect(calls.store.get('bindings').value).toEqual([other, { sessionId: 'local_self', repo: 'o/r', issue: 27, rule: 'brief', seenAt: NOON }])
})

test('a closed pane stops the timers at the next tick, before anything is loaded', async ($, on) => {
  const clock = mock.clock(on, { now: NOON })
  const calls = world(on, {})
  await open($)
  calls.live.pane = 'closed'
  const before = [calls.mcp.length, calls.git.length, calls.gh.length]
  const asked = calls.panes
  await clock.advance(120_000)
  await clock.settle()
  expect([calls.mcp.length, calls.git.length, calls.gh.length]).toEqual(before)
  // One look at the pane list finds it gone; after that no timer is left to look again.
  expect(calls.panes).toBe(asked + 1)
})

test('a pane that is open but not on screen loads nothing, and goes on when it is back', async ($, on) => {
  const clock = mock.clock(on, { now: NOON })
  const calls = world(on, {})
  await open($)
  calls.live.pane = 'hidden'
  const before = calls.mcp.length
  await clock.advance(20_000)
  await clock.settle()
  expect(calls.mcp.length).toBe(before)
  calls.live.pane = 'placed'
  await clock.advance(5_000)
  await clock.settle()
  expect(calls.mcp.slice(before).map(call => call.tool)).toEqual(['list_sessions', 'get_session'])
})

test('a reload with the pane still open goes on refreshing', async ($, on) => {
  const clock = mock.clock(on, { now: NOON })
  const calls = world(on, { pane: 'placed' })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(5_000)
  await clock.settle()
  expect(calls.mcp.map(call => call.tool)).toEqual(['list_sessions', 'get_session'])
})

test('what another session read last is on show at once, before this one loads anything', async ($, on) => {
  mock.clock(on, { now: NOON })
  const seen = { repo: 'o/r', number: 99, title: 'Read by another session', labels: [], tickets: [] }
  const calls = world(on, { store: { snapshot: { at: NOON - 300_000, epics: [seen], notes: ['Не удалось прочитать o/secret'], repoOfCwd: { '/w/r': 'o/r' } } } })
  await open($)
  const first = calls.loadedAtFirstCall
  expect([first?.epics, first?.githubAt, first?.notes, first?.repoOfCwd]).toEqual([[seen], NOON - 300_000, ['Не удалось прочитать o/secret'], { '/w/r': 'o/r' }])
  // The read that follows replaces it with what GitHub says now.
  expect([numbers(calls), loaded(calls).githubAt]).toEqual([[19], NOON])
})

test('a good read is left for the other sessions to open on', async ($, on) => {
  mock.clock(on, { now: NOON })
  const calls = world(on, {})
  await open($)
  const left = calls.store.get('snapshot').value as any
  expect([left.at, left.epics.map((epic: any) => epic.number), left.repoOfCwd]).toEqual([NOON, [19], { '/w/r': 'o/r' }])
})

test('a failed read leaves the last good snapshot alone', async ($, on) => {
  mock.clock(on, { now: NOON })
  const kept = { at: NOON - 300_000, epics: [], notes: [], repoOfCwd: {} }
  const calls = world(on, { store: { snapshot: kept }, gh: () => ({ exitCode: 1, stderr: 'error connecting to api.github.com' }) })
  await open($)
  expect(calls.store.get('snapshot').value).toEqual(kept)
})

test('a snapshot older than what this session already shows is passed over', async ($, on) => {
  const clock = mock.clock(on, { now: NOON })
  const calls = world(on, {})
  await open($)
  calls.store.set('snapshot', { at: NOON - 300_000, epics: [], notes: [], repoOfCwd: {} }, undefined)
  calls.mcp.length = 0
  await clock.advance(1_000)
  await open($)
  expect(calls.loadedAtFirstCall.epics.map((epic: any) => epic.number)).toEqual([19])
})
