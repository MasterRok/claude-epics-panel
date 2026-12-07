// What the pointer and the keys do on the panel's surface modules. On the
// wave board a card's press area turns a click into its ticket. On the
// flowchart the chart's own module (`view/chart.tsx`) moves the chart under
// the pointer as it is dragged, frame by frame, and tells the hooks module
// only where it was left; a click there chooses the ticket under it. Both
// tell the hooks module whether the pointer is over them and whether they
// last saw Shift held: the wheel reaches the hooks module with neither
// (`ui.scroll`), so a wheel turn over the chart, with Shift held or not, is
// known by the pointer's last report.
import type { ClientKeyEvent, ClientPointerEvent } from 'claude-code'

import { clampPan } from './canvas'
import type { Bounds, Point, ZoomStep } from './canvas'

// What a surface module posts. Every post carries `over` and `shift`: a
// later post in the same frame replaces an undelivered one, so none may be lost.
export type AreaPost = { ticket?: number; by?: 'button'; pan?: Point; zoom?: ZoomStep; over: boolean; shift: boolean }

// What a module last told the hooks module of the pointer.
export type Pointer = { over: boolean; shift: boolean }

export const OUTSIDE: Pointer = { over: false, shift: false }

// How far, in cells, the pointer travels with the button held before the
// press is a drag and no longer a click.
export const DRAG_START = 0.5

// How far an arrow key moves the chart's window: columns sideways, rows up and down.
export const ARROW_STEP = { x: 4, y: 2 }

// The pointer's place with the part of a cell kept where the surface reports it.
function placeOf(event: ClientPointerEvent): Point {
  return { x: event.fine?.x ?? event.x + 0.5, y: event.fine?.y ?? event.y + 0.5 }
}

function postOf(pointer: Pointer, extra: Partial<AreaPost> = {}): AreaPost {
  return { over: pointer.over, shift: pointer.shift, ...extra }
}

// What an event says of the pointer: over the region or not, and whether
// Shift is held, which only a button or a move reports.
function pointerAfter(pointer: Pointer, event: ClientPointerEvent): Pointer {
  const hasKeys = event.type === 'down' || event.type === 'move' || event.type === 'up'
  const over = event.type === 'leave' ? false : event.type === 'enter' ? true : pointer.over || hasKeys

  return { over, shift: hasKeys ? event.shift === true : pointer.shift }
}

function isSamePointer(a: Pointer, b: Pointer): boolean {
  return a.over === b.over && a.shift === b.shift
}

// A press area of the wave board: where the left button went down, if it is held.
export type AreaGesture = Pointer & { press: Point | null; isDragging: boolean }

export const AREA_IDLE: AreaGesture = { ...OUTSIDE, press: null, isDragging: false }

// One pointer event on a card's press area: a click, the button down and up
// without travelling, posts the ticket; what the pointer is over and Shift
// are posted as they change.
export function pointerStep(gesture: AreaGesture, event: ClientPointerEvent, ticket: number): { gesture: AreaGesture; post?: AreaPost } {
  const pointer = pointerAfter(gesture, event)
  const isNews = !isSamePointer(pointer, gesture)
  let next: AreaGesture = { ...gesture, ...pointer }
  if (event.type === 'down' && event.button === 'left') {
    next = { ...next, press: placeOf(event), isDragging: false }
  } else if (event.type === 'move' && next.press !== null) {
    const at = placeOf(event)
    next = { ...next, isDragging: next.isDragging || Math.max(Math.abs(at.x - next.press.x), Math.abs(at.y - next.press.y)) >= DRAG_START }
  } else if (event.type === 'up' && event.button === 'left' && next.press !== null) {
    const isClick = !next.isDragging
    next = { ...next, press: null, isDragging: false }
    if (isClick) {
      return { gesture: next, post: postOf(next, { ticket }) }
    }
  }

  return isNews ? { gesture: next, post: postOf(next) } : { gesture: next }
}

// The chart's gesture. `press`: where the left button went down and where the
// window stood then. `drag`: where the window stands while the chart is
// dragged. `held`: where a drag left the window, shown until the hooks module
// draws the chart again from somewhere other than `from`, the place it drew
// it at before. `justDragged`: a drag ended and the pointer has not moved since,
// so a Button's press that comes with the button going up is not a click.
export type ChartGesture = Pointer & {
  press: { at: Point; from: Point } | null
  drag: Point | null
  held: { pan: Point; from: Point } | null
  justDragged: boolean
}

export const CHART_IDLE: ChartGesture = { ...OUTSIDE, press: null, drag: null, held: null, justDragged: false }

function isSamePoint(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y
}

// Where the chart's window is shown: where a drag has it, else where a drag
// left it while the hooks module has not drawn it anew, else where it drew it.
export function shownPan(gesture: ChartGesture, drawn: Point): Point {
  if (gesture.drag !== null) {
    return gesture.drag
  }

  return gesture.held !== null && isSamePoint(gesture.held.from, drawn) ? gesture.held.pan : drawn
}

// What the chart is drawn with that a gesture reads: where the hooks module
// drew the window, how far it may go, and which ticket is at a point of the chart.
export type ChartContext = { pan: Point; bounds: Bounds; ticketAt: (point: Point) => number | undefined }

// One pointer event on the chart: the gesture after it, what to post, if anything.
export function chartStep(gesture: ChartGesture, event: ClientPointerEvent, chart: ChartContext): { gesture: ChartGesture; post?: AreaPost } {
  const pointer = pointerAfter(gesture, event)
  const isNews = !isSamePointer(pointer, gesture)
  let next: ChartGesture = { ...gesture, ...pointer }
  const shown = shownPan(gesture, chart.pan)

  if (event.type === 'down' && event.button === 'left') {
    next = { ...next, press: { at: placeOf(event), from: shown }, drag: null, held: null, justDragged: false }
  } else if (event.type === 'move' && next.press !== null) {
    const at = placeOf(event)
    const moved = { x: next.press.at.x - at.x, y: next.press.at.y - at.y }
    if (next.drag !== null || Math.max(Math.abs(moved.x), Math.abs(moved.y)) >= DRAG_START) {
      next = { ...next, drag: clampPan({ x: next.press.from.x + moved.x, y: next.press.from.y + moved.y }, chart.bounds) }
    }
  } else if (event.type === 'move') {
    next = { ...next, justDragged: false }
  } else if (event.type === 'up' && event.button === 'left' && next.press !== null) {
    const { press, drag } = next
    next = { ...next, press: null, drag: null }
    if (drag !== null) {
      // Left where it was dragged to: the hooks module keeps it.
      return { gesture: { ...next, held: { pan: drag, from: chart.pan }, justDragged: true }, post: postOf(next, { pan: drag }) }
    }
    const ticket = chart.ticketAt({ x: press.at.x + shown.x, y: press.at.y + shown.y })
    if (ticket !== undefined) {
      return { gesture: next, post: postOf(next, { ticket }) }
    }
  }

  return isNews ? { gesture: next, post: postOf(next) } : { gesture: next }
}

const ZOOM_KEYS: Record<string, ZoomStep> = { '+': 'in', '=': 'in', '-': 'out', _: 'out', '0': 'reset' }
const ARROWS: Record<string, Point> = {
  left: { x: -ARROW_STEP.x, y: 0 },
  right: { x: ARROW_STEP.x, y: 0 },
  up: { x: 0, y: -ARROW_STEP.y },
  down: { x: 0, y: ARROW_STEP.y },
}

// One key while the chart has the focus: + and - zoom (with Ctrl or without),
// 0 goes back to 100%, the arrows move the window from where it is shown.
export function keyStep(pointer: Pointer, event: ClientKeyEvent, pan: Point): AreaPost | undefined {
  const zoom = ZOOM_KEYS[event.key]
  if (zoom !== undefined) {
    return postOf(pointer, { zoom })
  }
  const arrow = ARROWS[event.key]

  return arrow === undefined ? undefined : postOf(pointer, { pan: { x: pan.x + arrow.x, y: pan.y + arrow.y } })
}
