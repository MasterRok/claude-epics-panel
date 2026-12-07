// The press area of a card on the wave board: a surface module the desktop
// runs over the card. It draws nothing and hears the pointer anywhere on its
// region (`gesture.ts`): a click posts the card's ticket to the hooks module,
// which chooses it (`ui.message`). A Button is as wide as
// its words; this area is as large as the card. The flowchart's cards are
// drawn by the chart's own module (`chart.tsx`), which does the same and more.
import type { ClientModule } from 'claude-code'

import type { Point, ZoomStep } from '../canvas'
import { AREA_IDLE, pointerStep } from '../gesture'
import type { AreaGesture } from '../gesture'

// What the board hands the area, and what the area posts: the ticket's number.
export type PressAreaProps = { ticket: number }

// The key of the press area of ticket `number`: its Client's address, which
// `ui.message` names as the element that posted.
export function pressKey(number: number): string {
  return `press-${number}`
}

// The key of the flowchart's own module (`chart.tsx`).
export const CHART_KEY = 'chart'

// Whether `key` names a surface module of the panel: the chart or a board card's area.
export function isAreaKey(key: string | undefined): boolean {
  return key === CHART_KEY || (key !== undefined && /^press-\d+$/.test(key))
}

function isRecord(data: unknown): data is Record<string, unknown> {
  return typeof data === 'object' && data !== null && !Array.isArray(data)
}

// The ticket a post names, or undefined for anything else: a post is input
// from code, so it is checked, not trusted.
export function pressedTicket(data: unknown): number | undefined {
  if (!isRecord(data)) {
    return undefined
  }
  const ticket = data.ticket

  return typeof ticket === 'number' && Number.isInteger(ticket) && ticket > 0 ? ticket : undefined
}

function pointOf(value: unknown): Point | undefined {
  if (!isRecord(value)) {
    return undefined
  }
  const { x, y } = value

  return typeof x === 'number' && Number.isFinite(x) && typeof y === 'number' && Number.isFinite(y) ? { x, y } : undefined
}

const STEPS: readonly ZoomStep[] = ['in', 'out', 'reset']

// The rest of a post, each part checked as `pressedTicket` checks the ticket:
// whether a Button posted it, where the chart's window is to go, a zoom
// step, and what the pointer is over, Shift held or not. What is not well
// formed is left out.
export function postedMove(data: unknown): { isButton: boolean; pan?: Point; zoom?: ZoomStep; over?: boolean; shift?: boolean } {
  if (!isRecord(data)) {
    return { isButton: false }
  }
  const zoom = STEPS.find(step => step === data.zoom)
  const flag = (value: unknown): boolean | undefined => (typeof value === 'boolean' ? value : undefined)

  return { isButton: data.by === 'button', pan: pointOf(data.pan), zoom, over: flag(data.over), shift: flag(data.shift) }
}

// Each instance's gesture, by its surface: the module function runs again on
// every redraw with the same surface, and a gesture must not redraw anything.
const gestures = new WeakMap<object, AreaGesture>()

const PressArea: ClientModule<PressAreaProps> = (props, surface) => {
  const { Box } = surface.elements
  // One listener at a time: a later call replaces it, so it reads the props drawn last.
  surface.onPointer(event => {
    const step = pointerStep(gestures.get(surface) ?? AREA_IDLE, event, props.ticket)
    gestures.set(surface, step.gesture)
    if (step.post !== undefined) {
      surface.post(step.post)
    }
  })

  return <Box />
}

export default PressArea
