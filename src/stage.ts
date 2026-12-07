// Test helper: the engine beneath the mod for the drawing tests. It keeps
// `$.state` and `$.store` in memory, seeded, and answers the app's session
// list, `git` and `gh`.
import type { Loaded, SessionRow, ViewState } from './model'
import { DEFAULT_VIEW, EMPTY_LOADED } from './state'

export const PANE = {
  plugin: 'epics',
  component: 'Pane',
  requestId: 'epics',
  surface: 'desktop',
  props: { title: 'Эпики', isFocused: false, bodyColumns: 206, placement: 'full', scroll: { offset: 0, bodyRows: 56 }, view: {} },
} as const

// The band above the prompt on the desktop app, with no survey in it.
export const BAND = {
  plugin: 'epics',
  component: 'AbovePrompt',
  surface: 'desktop',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 4, bodyColumns: 120, scroll: { offset: 0, bodyRows: 4 }, view: {} },
} as const

type Held = { value: unknown; version: number }
type Ran = { exitCode: number; stdout?: string; stderr?: string }

export type Seed = {
  loaded?: Partial<Loaded>
  view?: Partial<ViewState>
  store?: Record<string, unknown>
  remotes?: Record<string, string>
  gh?: (repo: string) => Ran
  isOpenRefused?: boolean
}

function memory(entries: Record<string, unknown>) {
  const held = new Map<string, Held>(Object.entries(entries).map(([key, value]) => [key, { value, version: 1 }]))
  const get = (key: string): Held => held.get(key) ?? { value: undefined, version: 0 }
  const set = (key: string, value: unknown, ifVersion?: number) => {
    const now = get(key)
    if (ifVersion !== undefined && ifVersion !== now.version) {
      return { isSet: false, version: now.version }
    }
    held.set(key, { value, version: now.version + 1 })

    return { isSet: true, version: now.version + 1 }
  }

  return { get, set }
}

// A session row as the app's `list_sessions` gives it.
function appRow(row: SessionRow): Record<string, unknown> {
  const { id, ...rest } = row

  return { sessionId: id, ...rest }
}

export function stage(on: any, seed: Seed = {}) {
  const start: Loaded = { ...EMPTY_LOADED, ...seed.loaded }
  const state = memory({
    'epics.loaded': { shape: 'loaded-3', value: start },
    'epics.view': { shape: 'view-2', value: { ...DEFAULT_VIEW, ...seed.view } },
  })
  const store = memory(seed.store ?? {})
  const calls = {
    mcp: [] as { server: string; tool: string; args: Record<string, unknown> }[],
    gh: [] as string[][],
    opened: [] as { id: string; placement?: string }[],
    // The pane's scroll as it reached the engine: what the mod let through, to where, from whom.
    scrolls: [] as { by: number; offset: number; origin: string }[],
  }
  const text = (body: unknown, isError = false) => ({ value: { content: [{ type: 'text', text: typeof body === 'string' ? body : JSON.stringify(body) }], isError } })
  on('command.register', () => ({ value: { command: 'epics' } }))
  on('ui.open', (_: unknown, e: any) => {
    calls.opened.push({ id: e.id, placement: e.placement })

    return { value: { isPlaced: true } }
  })
  on('session.surfaces', () => ({ value: ['desktop'] }))
  on('ui.scroll', (_: unknown, e: any) => {
    calls.scrolls.push({ by: e.by, offset: e.offset, origin: e.origin.kind })

    return {}
  })
  on('ui.panes', () => ({ value: [{ id: 'epics', title: 'Эпики', isShown: true, isFocused: false, isPlaced: true }] }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('state.get', (_: unknown, e: any) => ({ value: state.get(`${e.plugin}.${e.key}`) }))
  on('state.set', (_: unknown, e: any) => ({ value: state.set(`${e.plugin}.${e.key}`, e.value, e.ifVersion) }))
  on('store.get', (_: unknown, e: any) => (e.isVersioned === true ? store.get(e.key) : { value: store.get(e.key).value }))
  on('store.set', (_: unknown, e: any) => ({ value: store.set(e.key, e.value, e.ifVersion) }))
  on('mcp.call', (_: unknown, e: any) => {
    calls.mcp.push({ server: e.server, tool: e.tool, args: e.args })
    if (e.tool === 'list_sessions') {
      return text(start.sessions.map(appRow))
    }
    if (e.tool === 'open_session_in') {
      return seed.isOpenRefused === true ? text('The app refused to show the session.', true) : text('Showing the session.')
    }

    return text({ sessionId: 'local_self', title: 'me', cwd: '/w/self', state: 'working', isArchived: false, lastActivityAt: '2026-12-05T10:00:00.000Z' })
  })
  on('process.run', (_: unknown, e: any) => {
    const argv: string[] = [...e.argv]
    const done = (ran: Ran) => ({ value: { exitCode: ran.exitCode, stdout: ran.stdout ?? '', stderr: ran.stderr ?? '', isStdoutTruncated: false, isStderrTruncated: false } })
    if (argv[0] === 'git') {
      const remote = (seed.remotes ?? {})[argv[2] ?? '']

      return remote === undefined ? done({ exitCode: 128 }) : done({ exitCode: 0, stdout: `${remote}\n` })
    }
    calls.gh.push(argv)
    const value = (name: string): string | undefined => argv.find(one => one.startsWith(`${name}=`))?.slice(name.length + 1)
    const empty = JSON.stringify({ data: { repository: { issues: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] } } } })

    return done(seed.gh === undefined ? { exitCode: 0, stdout: empty } : seed.gh(`${value('owner')}/${value('name')}`))
  })
  const unwrap = (key: string): any => (state.get(key).value as { value: unknown }).value

  return { calls, store, view: (): ViewState => unwrap('epics.view'), loaded: (): Loaded => unwrap('epics.loaded') }
}

// A found element carries `key` and `text`; its children are the drawn tree's
// own nodes, with the key in `props` and the text in string children.
export function nodes(node: any): any[] {
  return (node?.children ?? []).filter((child: unknown) => typeof child === 'object' && child !== null)
}

// Every node of a drawn tree or found element, itself first, in document order.
export function walk(node: any): any[] {
  return [node, ...nodes(node).flatMap(walk)]
}

// The text a node shows: its string children and those of the nodes in it.
export function textOf(node: any): string {
  return (node?.children ?? []).map((child: unknown) => (typeof child === 'string' ? child : textOf(child))).join('')
}

// Whether a node is, or holds, the element keyed `key`.
export function holds(node: any, key: string): boolean {
  return walk(node).some(one => one.key === key || one.props?.key === key)
}

// The card of ticket `n` in a mounted pane: the innermost rounded Box that holds its button.
export async function cardOf(ui: any, n: number): Promise<any> {
  return (await findAll(ui, { type: 'Box' })).filter((box: any) => box.props.borderStyle === 'round' && holds(box, `ticket-${n}`)).at(-1)
}

// The flowchart's cards are drawn by its own surface module (`chart.tsx`): a
// search of a mounted pane looks in the pane's tree and in the chart's.
async function chartFound(ui: any, query: any): Promise<any[]> {
  try {
    return await ui.findAll({ ...query, in: 'chart' })
  } catch {
    return []
  }
}

export async function findAll(ui: any, query: any): Promise<any[]> {
  return [...(await ui.findAll(query)), ...(await chartFound(ui, query))]
}

export async function find(ui: any, query: any): Promise<any> {
  return (await findAll(ui, query))[0]
}

// The chart's own tree as drawn, or undefined on the board.
export async function chartDrawn(ui: any): Promise<any> {
  try {
    return await ui.drawn({ in: 'chart' })
  } catch {
    return undefined
  }
}
