// The flowchart of an epic, top-down, as in the prototype: a start block
// naming the epic, ticket cards where the layout puts them and the links
// between them as thin lines. A line is filled in the theme's `inactive`
// colour, or lit in the colour of its place in the chosen ticket's chain. A
// single chain is folded into one card (`foldChains`).
//
// The chart is a canvas (`canvas.ts`) drawn by a surface module of its own
// (`chart.tsx`): a window that takes the room the pane leaves, over the chart
// moved by `view.pan`, with what lies outside it cut off. This module lays the
// chart out and makes every card's face here, where the panel's language is
// known, and hands it all to that module as data; dragging is that module's.
import type { RenderElement } from 'claude-code'

import { blockAt, boundsOf, clampPan, zoomOf } from '../canvas'
import type { Bounds, Room } from '../canvas'
import { flowLines, foldChains, layoutFlow, linkPlace } from '../flow'
import type { Place } from '../flow'
import { reducedEdges, shownRows } from '../graph'
import type { Epic, ViewState } from '../model'
import { chainOf } from '../panel-model'
import type { EpicView } from '../panel-model'
import { fitTitle, T } from '../text'
import type { ChartBlock, ChartProps } from './chart'
import type { Elements } from './panel'
import { CHART_KEY } from './press-area'
import { CHAIN_COLOR, chainFace, chainHeight, ticketFace } from './ticket-card'
import type { Face } from './ticket-card'

// The start block: the epic's title cut to this many characters, as the
// prototype cuts it; a cell of border and one of padding either side of the
// text; one line and the border, which the desktop draws thinner than a cell.
const START_TITLE = 26
const START_FRAME = 4
const START_HEIGHT = 2

// What the chart came to as drawn: how far its window may move, the room it
// was given, and the tickets on it. The hooks module keeps it to clamp a wheel
// turn or a zoom, and to take a click only for a ticket the chart shows.
export type ChartFrame = { bounds: Bounds; room: Room; tickets: number[] }

// The props as a surface module takes them: no key holds `undefined` (a
// face leaves out a colour a status has none of), which a `Client` refuses.
function plain(props: ChartProps): ChartProps {
  return JSON.parse(JSON.stringify(props)) as ChartProps
}

export function drawFlowchart(args: {
  el: Elements
  epic: EpicView
  // The epic as loaded: the chart needs the closed blockers too.
  raw: Epic | undefined
  view: ViewState
  // The room the pane leaves the chart's window.
  room: Room
  // Hears where the chart's window may move, once it is laid out.
  framed?: (frame: ChartFrame) => void
}): RenderElement {
  const { Box, Text, Client } = args.el
  const { epic, view } = args
  const zoom = zoomOf(view.zoom)
  const rows = args.raw === undefined ? [] : shownRows(args.raw, view.hideDone)
  if (args.raw === undefined || rows.length === 0) {
    return (
      <Box flexDirection="column" marginTop={1}>
        <Text dimColor>{T.allDone}</Text>
      </Box>
    )
  }
  const folded = foldChains(rows, reducedEdges(args.raw, new Set(rows.flat())))
  const groupOf = new Map(folded.groups.map(group => [group[0] as number, group]))
  const heights = new Map(folded.groups.filter(group => group.length > 1).map(group => [group[0] as number, chainHeight(group.length)]))
  const label = T.start(epic.number, fitTitle(epic.title, START_TITLE), epic.counts.done, epic.counts.total)
  const layout = layoutFlow(folded.rows, folded.links, blockAt(zoom), heights, { width: [...label].length + START_FRAME, height: START_HEIGHT })
  const bounds = boundsOf(layout, args.room)
  const chain = chainOf(epic, view.ticket)
  // A link between two groups leaves the upper one from its last ticket and
  // enters the lower one at its first: that is the link between tickets it stands for.
  const placeOf = ([from, to]: [number, number]): Place | null => linkPlace([groupOf.get(from)?.at(-1) ?? from, to], view.ticket, chain)
  const byNumber = new Map(epic.tickets.map(ticket => [ticket.number, ticket]))
  const faceOf = (group: number[]): Face | undefined => {
    const tickets = group.flatMap(number => byNumber.get(number) ?? [])
    const [first] = tickets
    if (first === undefined) {
      return undefined
    }

    return tickets.length > 1
      ? chainFace({ tickets, chosen: view.ticket, chain, zoom })
      : ticketFace({ ticket: first, chosen: view.ticket, chain, height: blockAt(zoom).height, titleLines: zoom.titleLines, zoom })
  }
  const blocks: ChartBlock[] = layout.blocks.flatMap(block => {
    const face = faceOf(groupOf.get(block.number) ?? [block.number])

    return face === undefined ? [] : [{ col: block.col, row: block.row, height: block.height, face }]
  })
  const props: ChartProps = {
    room: args.room,
    pan: clampPan(view.pan, bounds),
    bounds,
    start: layout.start === null ? null : { col: layout.start.col, row: layout.start.row, width: layout.start.width, height: layout.start.height, label },
    lines: flowLines(layout, placeOf).map(line => ({
      left: line.left,
      top: line.top,
      width: line.width,
      height: line.height,
      color: line.place === null ? 'inactive' : CHAIN_COLOR[line.place],
    })),
    blocks,
  }
  args.framed?.({ bounds, room: args.room, tickets: blocks.flatMap(block => (block.face.kind === 'ticket' ? [block.face.number] : block.face.rows.map(row => row.line.ticket))) })

  return (
    <Box flexDirection="column" marginTop={1}>
      <Client key={CHART_KEY} module="./chart.tsx" props={plain(props)} width={args.room.columns} height={args.room.rows} />
    </Box>
  )
}
