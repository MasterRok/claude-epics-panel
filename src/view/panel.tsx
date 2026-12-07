// The shell of the panel: header, the epics, the chosen epic's heading. On
// the whole window the epics are a column on the left; beside the chat they
// are one Select, and the chart starts right under it. What is drawn under
// the heading comes from `body` (the flowchart or the board).
import type { RenderElement, Elements as SurfaceElements } from 'claude-code'

import type { Room, ZoomStep } from '../canvas'
import type { Loaded, SessionRow, ViewMode, ViewState } from '../model'
import type { EpicView, PanelModel } from '../panel-model'
import { fitTitle, hhmm, T } from '../text'

// The desktop app's element table (`$.ui.resolve(e)` on the desktop surface):
// the panel draws only there.
export type Elements = SurfaceElements['desktop']

export type PanelHandlers = {
  // Seats the pane on the whole window (`full`) or back beside the chat.
  seat: (placement: 'full' | 'side') => Promise<void>
  setMode: (mode: ViewMode) => Promise<void>
  toggleHideDone: () => Promise<void>
  refresh: () => Promise<void>
  chooseEpic: (key: string) => Promise<void>
  openSession: (sessionId: string) => Promise<void>
  zoom: (step: ZoomStep) => Promise<void>
}

const LEFT_COLUMNS = 44
const LEFT_COLUMNS_NARROW = 32
const NARROW_BELOW = 120
// How much of an epic's title the Select shows.
const SELECT_TITLE = 30
// The statuses an epic row counts, in the order their marks are shown.
const ROW_MARKS = ['needs', 'working', 'human', 'ready', 'idle'] as const
// A session's state in the words of a ticket status.
const BY_STATE = { needs_input: 'needs', failed: 'failed', working: 'working', unread: 'unread', idle: 'idle' } as const
// The GitHub problems under which no epic can be read at all, so the panel
// lists the sessions it knows instead.
const NO_GITHUB: ReadonlySet<string> = new Set(['missing', 'signed-out'])
// Rows the pane draws above the chart, whatever is shown: the header, the gap
// under it, the heading or the Select (two each), the orchestrator line, the
// chart's own gap, and one for controls drawn taller than a cell.
const ROWS_ABOVE = 1 + 1 + 2 + 1 + 1 + 1
// The fewest rows the chart's window takes, however little room the pane has.
const MIN_CHART_ROWS = 8

// The epic the panel shows: the chosen one, or the first when none is chosen
// or the chosen one is gone.
export function chosenEpic(model: PanelModel, key: string | null): EpicView | undefined {
  const all = model.projects.flatMap(project => project.epics)

  return all.find(epic => epic.key === key) ?? all[0]
}

// The statuses an epic has tickets in, of those a row counts.
function markedStatuses(epic: EpicView): (typeof ROW_MARKS)[number][] {
  return ROW_MARKS.filter(status => epic.counts[status] > 0)
}

// The marks of an epic's statuses with counts, as the widget's glance reads them.
function rowMarks(epic: EpicView): string[] {
  return markedStatuses(epic).map(status => `${T.mark[status]}${epic.counts[status]}`)
}

// An epic as the Select beside the chat names it.
function epicOption(epic: EpicView): { value: string; label: string } {
  return { value: epic.key, label: `${epic.project} · #${epic.number} ${fitTitle(epic.title, SELECT_TITLE)} · ${epic.counts.done}/${epic.counts.total}` }
}

function freshness(loaded: Loaded): string {
  if (loaded.staleSince !== null) {
    return T.stale(hhmm(loaded.staleSince))
  }
  if (loaded.githubAt !== null) {
    return T.updated(hhmm(loaded.githubAt))
  }

  // Nothing was read yet: either the first read is on its way, or it failed
  // and the line under the header says why.
  return loaded.ghProblem === null ? T.loading : ''
}

function orchestratorLine(epic: EpicView): string {
  if (epic.orchestrator === undefined) {
    return T.noOrchestrator
  }
  const { session, viaText } = epic.orchestrator

  return `${T.orchestrator}: ${sessionLine(session)} · ${viaText}`
}

function sessionLine(session: SessionRow): string {
  const state = BY_STATE[session.state]

  return `${T.mark[state]} «${session.title}» — ${T.status[state]}`
}

// The sessions the app lists, the most recently active first.
function knownSessions(loaded: Loaded): SessionRow[] {
  return loaded.sessions.filter(row => !row.isArchived).sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt))
}

// The pane minimized to a widget: one line per epic, to read at a glance,
// since clicks may not reach it there.
export function drawGlance(args: { el: Elements; model: PanelModel }): RenderElement {
  const { Box, Text } = args.el

  return (
    <Box flexDirection="column" paddingX={1}>
      <Text bold>{T.title}</Text>
      {args.model.projects.flatMap(project =>
        project.epics.map(epic => (
          <Text wrap="truncate-end">{[`#${epic.number} ${epic.title}`, `${epic.counts.done}/${epic.counts.total}`, ...rowMarks(epic)].join(' ')}</Text>
        )),
      )}
    </Box>
  )
}

export function drawPanel(args: {
  el: Elements
  model: PanelModel
  loaded: Loaded
  view: ViewState
  bodyColumns: number
  // The rows the pane's body has, where the surface says.
  bodyRows?: number
  // Where the surface seated the pane: beside the chat the epics are one
  // Select above the epic, on the whole window a column on the left.
  placement: 'dock' | 'inline' | 'full'
  // The chart of the chosen epic, in the room left under the heading.
  body: (epic: EpicView, room: Room) => RenderElement
  // The floating card of the chosen ticket, or nothing.
  card: (epic: EpicView) => RenderElement | null
  on: PanelHandlers
}): RenderElement {
  const { Box, Text, Button, Select, Progress } = args.el
  const { model, loaded, view, on } = args
  const epic = chosenEpic(model, view.epicKey)
  const problem = loaded.ghProblem === null ? undefined : T.gh[loaded.ghProblem]
  const isSide = args.placement !== 'full'
  const fresh = freshness(loaded)
  const notes = loaded.notes.map(note => <Text dimColor>{note}</Text>)
  const leftColumns = args.bodyColumns < NARROW_BELOW ? LEFT_COLUMNS_NARROW : LEFT_COLUMNS
  const isRefused = epic?.orchestrator !== undefined && view.refusedOpen === epic.orchestrator.session.id
  // The room under the heading: the body less the padding, and on the whole
  // window less the epics column and the gap; the rows less what is drawn
  // above the chart and, beside the chat, the notes under it.
  const above = ROWS_ABOVE + (fresh === '' ? 0 : 1) + (problem === undefined ? 0 : 1) + (loaded.sessionsFailed ? 1 : 0) + (isRefused ? 2 : 0)
  const room: Room = {
    columns: Math.max(1, args.bodyColumns - 2 - (isSide ? 0 : leftColumns + 2)),
    rows: Math.max(MIN_CHART_ROWS, (args.bodyRows ?? Number.POSITIVE_INFINITY) - above - (isSide ? notes.length : 0)),
  }
  // `label` names what is done: the epic's title in a row, its project in
  // the heading, where the title stands right above.
  const progress = (one: EpicView, label: string): RenderElement => (
    <Progress label={label} value={one.counts.done} max={one.counts.total} valueText={`${one.counts.done}/${one.counts.total}`} />
  )
  // An epic of the left column: its name to press, its progress, the marks
  // of its statuses with counts, each in its colour.
  const epicRow = (one: EpicView): RenderElement => {
    const marks = markedStatuses(one)
    const name = `#${one.number} ${one.title}`

    return (
      <Box flexDirection="column" marginBottom={1}>
        <Button key={`epic-${one.key}`} plain onPress={() => on.chooseEpic(one.key)}>
          {one.key === epic?.key ? <Text bold>{name}</Text> : name}
        </Button>
        {progress(one, one.title)}
        {marks.length > 0 && (
          <Text>
            {marks.map((status, index) => (
              <Text color={T.color[status]} dimColor={T.isDim[status]}>{`${index === 0 ? '' : ' '}${T.mark[status]}${one.counts[status]}`}</Text>
            ))}
          </Text>
        )}
        {one.isClosable && <Text color="success">{T.closable}</Text>}
      </Box>
    )
  }

  return (
    <Box flexDirection="column" paddingX={1}>
      <Box flexDirection="row" gap={2} alignItems="center">
        <Text bold>{T.title}</Text>
        <Button key="mode-flow" variant={view.mode === 'flow' ? 'primary' : 'secondary'} onPress={() => on.setMode('flow')}>
          {T.mode.flow}
        </Button>
        <Button key="mode-board" variant={view.mode === 'board' ? 'primary' : 'secondary'} onPress={() => on.setMode('board')}>
          {T.mode.board}
        </Button>
        <Button key="hide-done" onPress={() => on.toggleHideDone()}>{`${view.hideDone ? '☑' : '☐'} ${T.hideDone}`}</Button>
        {/* The zoom: out, back to 100% by its own figure, in. + and - on the chart do the same. */}
        <Box flexDirection="row" gap={1} alignItems="center">
          <Button key="zoom-out" onPress={() => on.zoom('out')}>
            −
          </Button>
          <Button key="zoom-reset" plain onPress={() => on.zoom('reset')}>{`${view.zoom}%`}</Button>
          <Button key="zoom-in" onPress={() => on.zoom('in')}>
            +
          </Button>
        </Box>
        <Box flexGrow={1} />
        <Button key="refresh" onPress={() => on.refresh()}>
          {T.refresh}
        </Button>
        {args.placement === 'full' ? (
          <Button key="collapse" onPress={() => on.seat('side')}>
            {T.collapse}
          </Button>
        ) : (
          <Button key="expand" onPress={() => on.seat('full')}>
            {T.expand}
          </Button>
        )}
      </Box>
      {fresh !== '' && (
        <Text size="caption" dimColor>
          {fresh}
        </Text>
      )}
      {problem !== undefined && (
        <Text size="caption" color="warning">
          {problem}
        </Text>
      )}
      {loaded.sessionsFailed && <Text color="warning">{T.sessionsFailed}</Text>}
      {epic === undefined && problem === undefined && <Text dimColor>{loaded.githubAt === null ? T.loading : T.empty}</Text>}
      {epic === undefined && notes}
      {epic === undefined && loaded.ghProblem !== null && NO_GITHUB.has(loaded.ghProblem) && (
        <Box flexDirection="column" marginTop={1}>
          <Text bold>{T.sessions}</Text>
          {knownSessions(loaded).map(row => (
            <Text>{sessionLine(row)}</Text>
          ))}
        </Box>
      )}
      {epic !== undefined && (
        <Box flexDirection="row" gap={2} marginTop={1}>
          {!isSide && (
            <Box flexDirection="column" width={leftColumns} flexShrink={0}>
              {model.projects.flatMap(project => [
                <Text dimColor>{project.name}</Text>,
                ...project.epics.map(epicRow),
              ])}
              {notes}
            </Box>
          )}
          <Box flexDirection="column" flexGrow={1} position="relative">
            {isSide ? (
              <Select
                key="epic-select"
                options={model.projects.flatMap(project => project.epics.map(epicOption))}
                value={epic.key}
                onSelect={key => on.chooseEpic(key)}
              />
            ) : (
              <Box flexDirection="column">
                <Text bold>{`#${epic.number} ${epic.title}`}</Text>
                {progress(epic, epic.project)}
              </Box>
            )}
            <Box flexDirection="row" gap={1} alignItems="center">
              <Text>{orchestratorLine(epic)}</Text>
              {epic.orchestrator !== undefined && view.refusedOpen !== epic.orchestrator.session.id && (
                <Button key="open-orchestrator" onPress={() => on.openSession(epic.orchestrator?.session.id ?? '')}>
                  {T.openSession}
                </Button>
              )}
            </Box>
            {epic.orchestrator !== undefined && view.refusedOpen === epic.orchestrator.session.id && (
              // As in the card: the desktop surface draws only https links as
              // links, so the session's own link is shown as text to copy.
              <Box flexDirection="column">
                <Text color="warning">{T.openRefused}</Text>
                {epic.orchestrator.session.link !== undefined && <Text>{epic.orchestrator.session.link}</Text>}
              </Box>
            )}
            {args.body(epic, room)}
            {isSide && notes}
            {args.card(epic)}
          </Box>
        </Box>
      )}
    </Box>
  )
}
