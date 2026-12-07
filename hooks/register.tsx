import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { clampPan, rescalePan, stepZoom, zoomOf } from '../src/canvas'
import type { Point, ZoomStep } from '../src/canvas'
import type { ViewMode } from '../src/model'
import { briefLink, isTypedPrompt, promptLine } from '../src/binding'
import { buildPanel, epicOfSession } from '../src/panel-model'
import {
  applyGithub,
  applySessions,
  applySnapshot,
  claimFirstPrompt,
  isSameSessions,
  leaveSnapshot,
  loadGithub,
  loadSessions,
  readBriefs,
  readSnapshot,
  recordBrief,
  selfIdOf,
} from '../src/refresh'
import { DEFAULT_VIEW, EMPTY_LOADED } from '../src/state'
import { pickLocale, systemLocale } from '../src/i18n/locale'
import { setLocale, T } from '../src/text'
import { drawBoard } from '../src/view/board'
import { drawCard } from '../src/view/card'
import { drawFlowchart } from '../src/view/flowchart'
import type { ChartFrame } from '../src/view/flowchart'
import type { TicketHandlers } from '../src/view/board'
import { drawGlance, drawPanel } from '../src/view/panel'
import type { PanelHandlers } from '../src/view/panel'
import { CHART_KEY, isAreaKey, postedMove, pressedTicket, pressKey } from '../src/view/press-area'

const PANE = 'epics'
const PREFS = 'prefs'
const SESSIONS_EVERY_MS = 5_000
// How long after a press chose a ticket a press of the other kind (a card's
// area after its Button, or the Button after the area) is taken for the same
// click, heard twice.
const SAME_CLICK_MS = 500
const GITHUB_EVERY_MS = 60_000
const BRIEFS_EVERY_MS = 60_000
// How many rows the chart's window moves for each row the pane's wheel turn
// counts: the pane is held within its slack (SLACK), so a turn counts a row or two.
const WHEEL_ROWS = 3
// The empty rows above and below the panel while the chart is on show. The
// desktop tells the mod of the wheel only as the pane's own scroll (`ui.scroll`,
// raised as the pane's scroll offset changes), so the pane must have room to
// move either way: it is held SLACK rows down, and each turn is the chart's
// while the pane is put back there.
export const SLACK = 1
// How long a call to put the pane back at its slack waits before another.
const ALIGN_EVERY_MS = 1_000
const ORIGIN: Point = { x: 0, y: 0 }

// The mod's two state values. Every read and write of them is in this file.
// Change a tag when the fields of its value change: it declines what an
// earlier version stored, which outlives a reload.
const loaded = atom({ plugin: 'epics', key: 'loaded' } as const, EMPTY_LOADED, { shape: 'loaded-3' })
const view = atom({ plugin: 'epics', key: 'view' } as const, DEFAULT_VIEW, { shape: 'view-2' })

// Writes only when the read changed something: a write redraws the pane.
async function refreshSessions($: EngineInterface): Promise<void> {
  const got = await loadSessions($)
  const before = await read($, loaded)
  if (isSameSessions(before, applySessions(before, got))) {
    return
  }
  await update($, loaded, old => applySessions(old, got))
}

// One GitHub read at a time: a tick or a press that arrives during a read
// waits for nothing and starts nothing.
let isReadingGithub = false

async function refreshGithub($: EngineInterface, isForced = false): Promise<void> {
  if (isReadingGithub) {
    return
  }
  isReadingGithub = true
  try {
    const load = await loadGithub($, (await read($, loaded)).sessions, isForced)
    await update($, loaded, old => applyGithub(old, load))
    await leaveSnapshot($, load)
  } finally {
    isReadingGithub = false
  }
}

// The briefs of sessions that started before the mod was loaded in them, read
// from their transcripts: at the first session tick of an open pane, then at
// most once a minute, one read at a time. What it stores goes on show at once.
let isReadingBriefs = false
let briefsReadAt: number | null = null

async function refreshBriefs($: EngineInterface): Promise<void> {
  const now = await $.clock.now()
  if (isReadingBriefs || (briefsReadAt !== null && now - briefsReadAt < BRIEFS_EVERY_MS)) {
    return
  }
  isReadingBriefs = true
  briefsReadAt = now
  try {
    if ((await readBriefs($, await read($, loaded))) > 0) {
      await refreshSessions($)
    }
  } finally {
    isReadingBriefs = false
  }
}

// The session's brief: the issue its first typed prompt names, kept until
// it is stored, and tried again at each later prompt until then. A later
// prompt's own text is never read for it. Whether a prompt is the session's
// first is asked of the shared store, which outlives a resume.
async function noteBrief($: EngineInterface, line: string): Promise<void> {
  const before = await read($, loaded)
  let pending = before.pendingBrief
  let selfId = before.selfId
  if (!before.hasSeenPrompt) {
    selfId = await selfIdOf($, selfId)
    // Without the session's id the prompt cannot be told from a resumed one's: it counts as the first.
    const isFirst = selfId === null || (await claimFirstPrompt($, selfId))
    pending = isFirst ? (briefLink(line) ?? null) : null
    const found = pending
    const known = selfId
    await update($, loaded, old => ({ ...old, hasSeenPrompt: true, pendingBrief: found, selfId: known ?? old.selfId }))
  }
  if (pending === null) {
    return
  }
  const record = await recordBrief($, pending, selfId)
  await update($, loaded, old => ({
    ...old,
    selfId: record.selfId ?? old.selfId,
    pendingBrief: record.isStored ? null : old.pendingBrief,
  }))
}

// The view the owner left the panel in, kept for the next session.
async function savePrefs($: EngineInterface): Promise<void> {
  const now = await read($, view)
  await $.store.set(PREFS, { mode: now.mode, hideDone: now.hideDone, zoom: now.zoom })
}

async function restorePrefs($: EngineInterface): Promise<void> {
  const prefs = (await $.store.get(PREFS)) as { mode?: ViewMode; hideDone?: boolean; zoom?: number } | undefined | null
  if (prefs === undefined || prefs === null) {
    return
  }
  await update($, view, old => ({
    ...old,
    mode: prefs.mode === 'board' || prefs.mode === 'flow' ? prefs.mode : old.mode,
    hideDone: typeof prefs.hideDone === 'boolean' ? prefs.hideDone : old.hideDone,
    zoom: typeof prefs.zoom === 'number' ? zoomOf(prefs.zoom).percent : old.zoom,
  }))
}

// The chart as last drawn, while the flowchart is on show: where its window
// may move and how much room it has. Null on the board, before a drawing
// and with no chart. What the pointer is over and which modifiers it last
// saw held come from the chart's areas, by their keys; the wheel says neither.
let chartFrame: ChartFrame | null = null
// What the chart's room is taken short by, by the seat the pane was drawn in,
// so that the panel and its slack are SLACK rows past the body each way: the
// rows above the chart are a guess, put right by what a wheel turn reports
// (`contentRows - bodyRows`). Negative where the guess was short.
const fit = new Map<string, number>()
let lastPlacement = 'dock'
const MAX_FIT = 20
let alignedAt: number | null = null

// Puts the pane back at its slack, at most once a ALIGN_EVERY_MS: the
// `ui.scroll` hook holds the pane there whatever is asked.
async function alignPane($: EngineInterface): Promise<void> {
  const now = await $.clock.now()
  if (alignedAt !== null && now - alignedAt < ALIGN_EVERY_MS) {
    return
  }
  alignedAt = now
  await $.ui.scroll({ in: PANE, to: 'start' })
}
const hovered = new Map<string, boolean>()
let isShiftHeld = false

// What the pointer was over goes with the chart: another epic or view draws other areas.
function forgetPointer(): void {
  hovered.clear()
  isShiftHeld = false
}

function isOverChart(): boolean {
  return [...hovered.values()].some(Boolean)
}

// Moves the chart's window, kept over the chart; a write only when it moves.
async function panTo($: EngineInterface, target: Point): Promise<boolean> {
  const frame = chartFrame
  const pan = frame === null ? target : clampPan(target, frame.bounds)
  const now = await read($, view)
  if (now.pan.x === pan.x && now.pan.y === pan.y) {
    return false
  }
  await update($, view, old => ({ ...old, pan }))

  return true
}

// Zooms a step, and moves the chart's window so what was in its middle stays there.
async function zoomBy($: EngineInterface, step: ZoomStep): Promise<void> {
  const frame = chartFrame
  await update($, view, old => {
    const zoom = stepZoom(old.zoom, step)
    const pan = frame === null || old.mode !== 'flow' ? old.pan : rescalePan(old.pan, zoomOf(old.zoom), zoomOf(zoom), frame.room)

    return zoom === old.zoom ? old : { ...old, zoom, pan }
  })
  await savePrefs($)
}

// A wheel turn over the chart: its window moves, sideways with Shift held.
// The wheel does not zoom: the desktop scrolls the pane under a wheel turn
// before the mod hears of it, so a zoom by the wheel shook the pane; the
// header's buttons and the chart's keys zoom. False: the turn is not the
// chart's, or the window cannot take it.
async function wheelOnChart($: EngineInterface, by: number): Promise<boolean> {
  if (!isOverChart() || by === 0) {
    return false
  }
  const frame = chartFrame
  const shown = await read($, view)
  if (frame === null || shown.mode !== 'flow') {
    return false
  }
  const move = by * WHEEL_ROWS
  const target = isShiftHeld ? { x: shown.pan.x + move, y: shown.pan.y } : { x: shown.pan.x, y: shown.pan.y + move }

  return panTo($, target)
}

// Chooses a ticket, or lets it go when it is the chosen one: a press on a
// card's Button and one on its press area alike.
async function chooseTicket($: EngineInterface, number: number): Promise<void> {
  await update($, view, old => ({ ...old, ticket: old.ticket === number ? null : number, refusedOpen: null }))
}

// The last press that chose a ticket: by a card's press area or by one of its
// Buttons, and when. The area lies over the card's Buttons; should the
// desktop hand one click to both, in either order, the second is the same
// click heard twice and is let go, so a click never chooses and lets go at
// once. Two presses of one kind are two clicks.
let lastPress: { ticket: number; at: number; by: 'area' | 'button' } | null = null

async function chooseBy($: EngineInterface, number: number, by: 'area' | 'button'): Promise<void> {
  const now = await $.clock.now()
  const last = lastPress
  if (last !== null && last.ticket === number && last.by !== by && now - last.at < SAME_CLICK_MS) {
    lastPress = null

    return
  }
  lastPress = { ticket: number, at: now, by }
  await chooseTicket($, number)
}

// Shows a session in the app's main pane. A refusal is remembered, so the
// card can offer the session's link instead.
async function openSession($: EngineInterface, sessionId: string): Promise<void> {
  let isShown = false
  try {
    isShown = !(await $.mcp.call('ccd_window', 'open_session_in', { session_id: sessionId, target: 'focus' })).isError
  } catch {
    isShown = false
  }
  await update($, view, old => ({ ...old, refusedOpen: isShown ? null : sessionId }))
}

// Opens the pane beside the chat, or on the whole window, and loads it.
async function openPanel($: EngineInterface, placement?: 'full'): Promise<void> {
  await $.ui.open(placement === undefined ? { id: PANE, title: T.title } : { id: PANE, title: T.title, placement })
  // The timers start first: a load that fails must not leave the pane without them.
  runTimers($)
  // What another session read last goes on show at once; this session's own read follows.
  const snapshot = await readSnapshot($)
  if (snapshot !== undefined) {
    await update($, loaded, old => applySnapshot(old, snapshot))
  }
  await refreshSessions($)
  await refreshGithub($)
  // Opened from a session that is about an epic, the panel shows that epic.
  // Only on opening: what the owner chooses afterwards stays.
  const data = await read($, loaded)
  const own = epicOfSession(data, data.selfId)
  if (own !== undefined) {
    await update($, view, old => (old.epicKey === own ? old : { ...old, epicKey: own, ticket: null, refusedOpen: null, pan: ORIGIN }))
  }
}

// Whether the session draws in the desktop app. A session that names its
// surfaces and has no desktop among them gets no pane; one that names none
// (not attached yet, or a host that does not say) is given the benefit of
// the doubt, since the pane draws only the desktop-only line elsewhere.
async function isOnDesktop($: EngineInterface): Promise<boolean> {
  const surfaces = await $.session.surfaces()

  return surfaces.length === 0 || surfaces.includes('desktop')
}

// Where the pane is: `closed` (not in the list), `hidden` (open, but no
// surface draws it now) or `placed`.
async function paneState($: EngineInterface): Promise<'closed' | 'hidden' | 'placed'> {
  const pane = (await $.ui.panes()).find(one => one.id === PANE)
  if (pane === undefined) {
    return 'closed'
  }

  return pane.isPlaced ? 'placed' : 'hidden'
}

// The timers of this module instance: sessions every 5 seconds, GitHub every
// 60. A tick that finds the pane closed stops them before it loads anything,
// so a closed pane costs nothing; a tick that finds it hidden loads nothing
// and waits for it to come back. A hot reload stops the timers too and drops
// this variable; `session.start` runs again then and restarts them for an
// open pane.
let stopTimers: (() => void) | null = null

function haltTimers(): void {
  if (stopTimers !== null) {
    stopTimers()
    stopTimers = null
  }
}

// The engine lets `$` go only to functions declared here or imported, so
// each timer has a tick of its own instead of one that takes the refresh.
async function tickSessions($: EngineInterface): Promise<void> {
  const state = await paneState($)
  if (state === 'closed') {
    haltTimers()
  } else if (state === 'placed') {
    await refreshSessions($)
    await refreshBriefs($)
  }
}

async function tickGithub($: EngineInterface): Promise<void> {
  const state = await paneState($)
  if (state === 'closed') {
    haltTimers()
  } else if (state === 'placed') {
    await refreshGithub($)
  }
}

function runTimers($: EngineInterface): void {
  if (stopTimers !== null) {
    return
  }
  // A tick that fails must not take the next ones with it.
  const sessions = $.clock.every(SESSIONS_EVERY_MS, () => {
    tickSessions($).catch(() => undefined)
  })
  const github = $.clock.every(GITHUB_EVERY_MS, () => {
    tickGithub($).catch(() => undefined)
  })
  stopTimers = () => {
    sessions.cancel()
    github.cancel()
  }
}

export const register: Register = (on, options) => {
  // The language: the mod's option, else Claude Code's `language` setting
  // (read once the session starts), else the system's. Set here too, so a
  // drawing made before the session starts speaks the option's language.
  setLocale(pickLocale({ option: options.language, system: systemLocale() }))

  on('session.start', async ($, e, next) => {
    const setting = await $.settings.read({ key: 'language' }).catch(() => undefined)
    setLocale(pickLocale({ option: options.language, setting, system: systemLocale() }))
    await $.command.register({ name: 'epics', description: 'Open the epics panel' })
    await restorePrefs($)
    if ((await paneState($)) !== 'closed') {
      runTimers($)
    }

    return next(e)
  })

  on('command.run', { command: 'epics' }, async $ => {
    if (!(await isOnDesktop($))) {
      return { text: T.desktopOnly }
    }
    await openPanel($)

    return { text: T.opened }
  })

  // The «Эпики» button above the prompt, on the desktop app, out of a survey's way.
  on('ui.render', { component: 'AbovePrompt' }, ($, e, next) => {
    if (e.surface !== 'desktop' || e.props.hasSurvey) {
      return next(e)
    }
    const { Box, Button } = $.ui.resolve(e)

    return (
      <Box>
        <Button key="open-epics" onPress={() => openPanel($)}>
          {T.openPanel}
        </Button>
      </Box>
    )
  })

  on('prompt.submit', async ($, e, next) => {
    if (isTypedPrompt(e)) {
      await noteBrief($, promptLine(e))
    }

    return next(e)
  })

  // The chart's module (`chart.tsx`) and the board's press areas
  // (`press-area.tsx`) post a ticket clicked, taken from an area only for its
  // own ticket and from the chart only for a ticket it shows; where a drag or
  // a key left the chart's window; a zoom step; and what the pointer is over,
  // with which modifiers held.
  on('ui.message', async ($, e, next) => {
    if (e.component !== 'Pane' || e.requestId !== PANE || !isAreaKey(e.element)) {
      return next(e)
    }
    const key = e.element as string
    const move = postedMove(e.data)
    if (move.over !== undefined) {
      hovered.set(key, move.over)
    }
    if (move.shift !== undefined) {
      isShiftHeld = move.shift
    }
    const ticket = pressedTicket(e.data)
    const isOwn = key === CHART_KEY ? (chartFrame?.tickets.includes(ticket ?? 0) ?? false) : key === pressKey(ticket ?? 0)
    if (ticket !== undefined && isOwn) {
      await chooseBy($, ticket, move.isButton ? 'button' : 'area')
    }
    if (move.pan !== undefined) {
      await panTo($, move.pan)
    }
    if (move.zoom !== undefined) {
      await zoomBy($, move.zoom)
    }

    return {}
  })

  // The wheel over the chart moves the chart. The desktop says nothing of
  // where the wheel turned (no `pointer`), so whether it is over the chart is
  // the chart's word, and it raises `ui.scroll` only as the pane's own scroll
  // moves, which it has done by then.
  //
  // With the chart on show the pane is held at its slack: every turn, the
  // person's or a plugin's, puts it back there (`next` with that offset, which
  // the desktop scrolls to), and the panel and its slack are learnt to stand
  // SLACK rows past the body each way. On the board the pane scrolls as before.
  on('ui.scroll', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    const isPerson = e.origin.kind === 'person'
    if (chartFrame === null) {
      return next(e)
    }
    if (isPerson) {
      const off = e.contentRows - e.bodyRows - 2 * SLACK
      if (off !== 0) {
        const learnt = fit.get(lastPlacement) ?? 0
        fit.set(lastPlacement, Math.max(-MAX_FIT, Math.min(MAX_FIT, learnt + off)))
        $.ui.invalidate('ui.render')
      }
      // A failed read must not take the pane's place with it.
      await wheelOnChart($, e.by).catch(() => false)
    }

    return next({ ...e, offset: SLACK })
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    if (e.surface !== 'desktop') {
      const { Text } = $.ui.resolve(e)

      return <Text>{T.desktopOnly}</Text>
    }
    const el = $.ui.resolve(e)
    const data = await read($, loaded)
    const chosen = await read($, view)
    if (e.props.placement === 'widget') {
      return drawGlance({ el, model: buildPanel(data) })
    }
    const handlers: PanelHandlers = {
      seat: async placement => {
        await $.ui.open(placement === 'full' ? { id: PANE, title: T.title, placement: 'full' } : { id: PANE, title: T.title })
      },
      setMode: async mode => {
        forgetPointer()
        await update($, view, old => ({ ...old, mode, pan: ORIGIN }))
        await savePrefs($)
      },
      toggleHideDone: async () => {
        await update($, view, old => ({ ...old, hideDone: !old.hideDone, pan: ORIGIN }))
        await savePrefs($)
      },
      refresh: async () => {
        runTimers($)
        await refreshSessions($)
        await refreshGithub($, true)
      },
      chooseEpic: async key => {
        forgetPointer()
        await update($, view, old => ({ ...old, epicKey: key, ticket: null, refusedOpen: null, pan: ORIGIN }))
      },
      openSession: sessionId => openSession($, sessionId),
      zoom: step => zoomBy($, step),
    }

    const tickets: TicketHandlers = {
      chooseTicket: number => chooseBy($, number, 'button'),
      toggleWave: async key => {
        await update($, view, old => ({
          ...old,
          openWaves: old.openWaves.includes(key) ? old.openWaves.filter(one => one !== key) : [...old.openWaves, key],
        }))
      },
    }

    // The flowchart, when it is drawn, says where its window may move.
    chartFrame = null
    lastPlacement = e.props.placement
    const bodyRows = e.props.scroll?.bodyRows

    const tree = drawPanel({
      el,
      model: buildPanel(data),
      loaded: data,
      view: chosen,
      bodyColumns: e.props.bodyColumns,
      bodyRows: bodyRows === undefined ? undefined : bodyRows - (fit.get(lastPlacement) ?? 0),
      placement: e.props.placement,
      body: (epic, room) =>
        chosen.mode === 'board' ? (
          drawBoard({ el, epic, view: chosen, on: tickets })
        ) : (
          drawFlowchart({
            el,
            epic,
            raw: data.epics.find(one => `${one.repo}#${one.number}` === epic.key),
            view: chosen,
            room,
            framed: frame => {
              chartFrame = frame
            },
          })
        ),
      card: epic => {
        const ticket = epic.tickets.find(one => one.number === chosen.ticket)
        if (ticket === undefined) {
          return null
        }

        return drawCard({
          el,
          epic,
          ticket,
          view: chosen,
          scrollOffset: e.props.scroll?.offset ?? 0,
          on: {
            openSession: sessionId => openSession($, sessionId),
            close: async () => {
              await update($, view, old => ({ ...old, ticket: null, refusedOpen: null }))
            },
          },
        })
      },
      on: handlers,
    })
    if (chartFrame === null) {
      return tree
    }
    // The chart is on show: the panel between its slack, and the pane put there.
    if ((e.props.scroll?.offset ?? SLACK) !== SLACK) {
      alignPane($).catch(() => undefined)
    }
    const { Box } = el

    return (
      <Box flexDirection="column">
        <Box height={SLACK} />
        {tree}
        <Box height={SLACK} />
      </Box>
    )
  })
}
