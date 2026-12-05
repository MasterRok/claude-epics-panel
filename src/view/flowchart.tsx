// The flowchart of an epic, top-down, as in the prototype: a start block
// naming the epic, ticket cards where the layout puts them and the links
// between them as thin lines, each an absolutely placed Box, all in one
// relative Box. A line is filled in the theme's `inactive` colour, or lit
// in the colour of its place in the chosen ticket's chain. A single chain is
// folded into one card (`foldChains`).
import type { RenderElement } from 'claude-code'

import { BLOCK, flowLines, foldChains, layoutFlow, linkPlace } from '../flow'
import type { Place } from '../flow'
import { reducedEdges, shownRows } from '../graph'
import type { Epic, ViewState } from '../model'
import { chainOf } from '../panel-model'
import type { EpicView } from '../panel-model'
import { fitTitle, T } from '../text'
import type { TicketHandlers } from './board'
import type { Elements } from './panel'
import { CHAIN_COLOR, chainHeight, drawChainCard, drawTicketCard } from './ticket-card'

// The start block: the epic's title cut to this many characters, as the
// prototype cuts it; a cell of border and one of padding either side of the
// text; one line and the border, which the desktop draws thinner than a cell.
const START_TITLE = 26
const START_FRAME = 4
const START_HEIGHT = 2
// A free row under the chart: the desktop draws the sideways scrollbar inside
// the scrolling Box, over its last row, and would cover the lowest cards.
const SCROLLBAR_ROWS = 1

export function drawFlowchart(args: {
  el: Elements
  epic: EpicView
  // The epic as loaded: the chart needs the closed blockers too.
  raw: Epic | undefined
  view: ViewState
  on: Pick<TicketHandlers, 'chooseTicket'>
}): RenderElement {
  const { Box, Text } = args.el
  const { epic, view, on } = args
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
  const layout = layoutFlow(folded.rows, folded.links, BLOCK, heights, { width: [...label].length + START_FRAME, height: START_HEIGHT })
  const chain = chainOf(epic, view.ticket)
  // A link between two groups leaves the upper one from its last ticket and
  // enters the lower one at its first: that is the link between tickets it stands for.
  const placeOf = ([from, to]: [number, number]): Place | null => linkPlace([groupOf.get(from)?.at(-1) ?? from, to], view.ticket, chain)
  const byNumber = new Map(epic.tickets.map(ticket => [ticket.number, ticket]))
  const drawBlock = (group: number[]): RenderElement | null => {
    const tickets = group.flatMap(number => byNumber.get(number) ?? [])
    const [first] = tickets
    if (first === undefined) {
      return null
    }
    if (tickets.length > 1) {
      return drawChainCard({ el: args.el, tickets, chosen: view.ticket, chain, onPress: number => on.chooseTicket(number) })
    }

    return drawTicketCard({
      el: args.el,
      ticket: first,
      chosen: view.ticket,
      chain,
      height: BLOCK.height,
      titleLines: 1,
      onPress: () => on.chooseTicket(first.number),
    })
  }

  return (
    <Box flexDirection="column" marginTop={1}>
      {/* A wave wider than the pane scrolls sideways instead of being cut. */}
      <Box position="relative" flexDirection="column" width={layout.width} height={layout.height + SCROLLBAR_ROWS} overflowX="scroll">
        {flowLines(layout, placeOf).map(line => (
          <Box
            position="absolute"
            left={line.left}
            top={line.top}
            width={line.width}
            height={line.height}
            backgroundColor={line.place === null ? 'inactive' : CHAIN_COLOR[line.place]}
          />
        ))}
        {layout.start !== null && (
          <Box position="absolute" left={layout.start.col} top={layout.start.row} width={layout.start.width} height={layout.start.height}>
            <Box
              width={layout.start.width}
              height={layout.start.height}
              borderStyle="round"
              backgroundColor="inverseText"
              paddingX={1}
              justifyContent="center"
            >
              <Text bold wrap="truncate-end">
                {label}
              </Text>
            </Box>
          </Box>
        )}
        {layout.blocks.map(block => (
          <Box position="absolute" left={block.col} top={block.row} height={block.height}>
            {drawBlock(groupOf.get(block.number) ?? [block.number])}
          </Box>
        ))}
      </Box>
    </Box>
  )
}
