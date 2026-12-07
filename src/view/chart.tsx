// The flowchart's own surface module: the chart drawn as a canvas, in a
// window of the room the pane leaves it. The hooks module lays the chart out
// and hands it here as plain data (`ChartProps`), every word already in the
// panel's language; this module draws it, and moves it under the pointer as
// it is dragged, frame by frame, with no round trip through the hooks module,
// whose redraws come ten a second at most. When the button comes up it posts
// where the window was left; a click posts the ticket under the pointer; a
// card's lines are Buttons too, for the keyboard. See `gesture.ts`.
import type { ClientModule, ClientSurface } from 'claude-code'

import type { Bounds, Point, Room } from '../canvas'
import { CHART_IDLE, chartStep, keyStep, shownPan } from '../gesture'
import type { AreaPost, ChartGesture } from '../gesture'
import { drawFace } from './ticket-card'
import type { Face } from './ticket-card'

// A block of the chart: a card's face and where it sits, in cells from the chart's top left corner.
export type ChartBlock = { col: number; row: number; height: number; face: Face }

// A line between blocks: a thin rectangle in its colour.
export type ChartLine = { left: number; top: number; width: number; height: number; color: string }

// The start block: the epic's label on a pill.
export type ChartStart = { col: number; row: number; width: number; height: number; label: string }

export type ChartProps = {
  room: Room
  // Where the hooks module has the window, and how far it may go.
  pan: Point
  bounds: Bounds
  start: ChartStart | null
  lines: ChartLine[]
  blocks: ChartBlock[]
}

// The ticket at a point of the chart, if any: a card's, or the line of a chain
// card the point is on (each line a row, under half a row of border).
export function ticketAt(blocks: readonly ChartBlock[], point: Point): number | undefined {
  const block = blocks.find(one => point.x >= one.col && point.x < one.col + one.face.width && point.y >= one.row && point.y < one.row + one.height)
  if (block === undefined) {
    return undefined
  }
  const { face } = block
  if (face.kind === 'ticket') {
    return face.number
  }
  const index = Math.min(face.rows.length - 1, Math.max(0, Math.floor(point.y - block.row - 0.5)))

  return face.rows[index]?.line.ticket
}

// Each instance's gesture, by its surface. The function runs again on every
// redraw with the same surface; a gesture asks for a redraw (`setState`) only
// when the chart is to be drawn elsewhere.
const gestures = new WeakMap<object, ChartGesture>()
let frames = 0

function send(surface: ClientSurface<number>, post: AreaPost | undefined): void {
  if (post !== undefined) {
    surface.post(post)
  }
}

const Chart: ClientModule<ChartProps, number> = (props, surface) => {
  const { Box, Text } = surface.elements
  const gesture = (): ChartGesture => gestures.get(surface) ?? CHART_IDLE
  const pan = shownPan(gesture(), props.pan)
  const chart = { pan: props.pan, bounds: props.bounds, ticketAt: (point: Point) => ticketAt(props.blocks, point) }

  // One listener at a time: a later call replaces it, so it reads the props drawn last.
  surface.onPointer(event => {
    const before = gesture()
    const step = chartStep(before, event, chart)
    gestures.set(surface, step.gesture)
    const was = shownPan(before, props.pan)
    const now = shownPan(step.gesture, props.pan)
    if (was.x !== now.x || was.y !== now.y) {
      frames += 1
      surface.setState(frames)
    }
    send(surface, step.post)
  })
  surface.onKey(event => send(surface, keyStep(gesture(), event, shownPan(gesture(), props.pan))))
  // A Button's press: the keyboard's, or a click's that the pointer already
  // heard; the one that ends a drag is no click.
  const press = (ticket: number): void => {
    const now = gesture()
    if (!now.justDragged) {
      surface.post({ over: now.over, shift: now.shift, ticket, by: 'button' })
    }
  }

  return (
    <Box position="relative" flexDirection="column" width={props.room.columns} height={props.room.rows} overflow="hidden">
      {props.lines.map(line => (
        <Box position="absolute" left={line.left - pan.x} top={line.top - pan.y} width={line.width} height={line.height} backgroundColor={line.color} />
      ))}
      {props.start !== null && (
        <Box position="absolute" left={props.start.col - pan.x} top={props.start.row - pan.y} width={props.start.width} height={props.start.height}>
          <Box width={props.start.width} height={props.start.height} borderStyle="round" backgroundColor="inverseText" paddingX={1} justifyContent="center">
            <Text bold wrap="truncate-end">
              {props.start.label}
            </Text>
          </Box>
        </Box>
      )}
      {props.blocks.map(block => (
        <Box position="absolute" left={block.col - pan.x} top={block.row - pan.y} height={block.height}>
          {drawFace(surface.elements, block.face, { onPress: press })}
        </Box>
      ))}
    </Box>
  )
}

export default Chart
