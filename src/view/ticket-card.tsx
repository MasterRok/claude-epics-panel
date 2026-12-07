// A ticket as a card, the same in the flowchart and on the wave board: a
// rounded border in the status colour, a stripe in that colour down its left
// edge, the status line, the title under it: one line in the flowchart, two
// on the board. The whole card is the press target: a Button holds only
// strings and `Text`, so each line is a Button of its own, all with one
// press, stacked in a column that stretches them across the card; the
// keyboard reaches them. A single chain of the flowchart is one card with a
// line per ticket (`chainFace`).
//
// A card is made in two steps: its face (`ticketFace`, `chainFace`), every
// word and colour of it as plain data, in the panel's language; and its
// drawing (`drawFace`), from the face alone. The hooks module draws the board's
// cards; the flowchart is drawn by a surface module of its own (`chart.tsx`),
// which runs where the panel's language is not known and is handed the faces.
import type { ClientElements, RenderElement } from 'claude-code'

import { CARD_FRAME, DEFAULT_ZOOM, zoomOf } from '../canvas'
import type { Zoom } from '../canvas'
import { BLOCK } from '../flow'
import type { TicketStatus } from '../model'
import type { Chain, TicketView } from '../panel-model'
import { fitTitle, T } from '../text'

// The elements a card is drawn with: the same in the hooks module's table and a surface module's.
export type CardElements = Pick<ClientElements, 'Box' | 'Text' | 'Button'>

// As wide as a block of the flowchart at 100%, so the card fills the place laid out for it.
export const CARD_COLUMNS = BLOCK.width
// How wide the status stripe is, in cells.
const STRIPE_WIDTH = 0.4

// A piece of a card's line: a plain string, or a `Text` with these props.
export type Run = string | { text: string; color?: string; dimColor?: boolean; bold?: boolean; maxLines?: number; wrap?: 'truncate-end' }

// A line of a card: a Button keyed `key` that presses ticket `ticket`.
export type FaceLine = { key: string; ticket: number; runs: Run[] }

export type TicketFace = {
  kind: 'ticket'
  number: number
  width: number
  height: number
  size: Zoom['size']
  border?: string
  stripe: string
  lines: FaceLine[]
}

export type ChainFace = {
  kind: 'chain'
  width: number
  height: number
  size: Zoom['size']
  border: string
  rows: { stripe: string; line: FaceLine }[]
}

export type Face = TicketFace | ChainFace

// The characters a line of a card `width` cells wide holds: the card less a
// cell of border on either side, the stripe and a cell either side of the text.
function lineChars(width: number): number {
  return Math.floor(width - 2 - STRIPE_WIDTH - 2)
}

// How tall the card of a chain of `tickets` is: a line each, and the frame.
export function chainHeight(tickets: number): number {
  return tickets + CARD_FRAME
}

// The colour of a status on a card's stripe: `inactive` where the status has none.
function stripeColor(status: TicketStatus): string {
  return T.color[status] ?? 'inactive'
}

// The colours of a chosen ticket's chain, as in the prototype: the ticket
// itself, what it waits for and what it holds. The chart's lit lines take them too.
export const CHAIN_COLOR = { chosen: 'text', up: 'warning', down: 'suggestion' } as const

// Where a ticket stands in the chain of the chosen one, if anywhere.
function chainPlace(number: number, chosen: number | null, chain: Chain): keyof typeof CHAIN_COLOR | undefined {
  if (number === chosen) {
    return 'chosen'
  }
  if (chain.up.has(number)) {
    return 'up'
  }

  return chain.down.has(number) ? 'down' : undefined
}

// The colour of a card's border: the chain's colour for a ticket in the
// chosen one's chain; else the status colour, `inactive` for a status drawn
// dim, so the outline shows.
function borderColor(status: TicketStatus, place: keyof typeof CHAIN_COLOR | undefined): string | undefined {
  if (place !== undefined) {
    return CHAIN_COLOR[place]
  }

  return T.isDim[status] ? 'inactive' : T.color[status]
}

// How a ticket's press line starts: the chain mark, the number (bold when
// chosen) and a space.
function lineStart(number: number, chosen: number | null, chain: Chain): Run[] {
  const place = chainPlace(number, chosen, chain)
  const mark: Run = place === undefined ? '' : { text: chainMark(number, chosen, chain), color: CHAIN_COLOR[place] }

  return [mark, number === chosen ? { text: `#${number}`, bold: true } : `#${number}`, ' ']
}

// The mark a ticket's label starts with when a ticket is chosen: the chosen
// one, what it waits for, what it holds.
export function chainMark(number: number, chosen: number | null, chain: Chain): string {
  if (number === chosen) {
    return `${T.chain.chosen} `
  }
  if (chain.up.has(number)) {
    return `${T.chain.up} `
  }
  if (chain.down.has(number)) {
    return `${T.chain.down} `
  }

  return ''
}

// What a line holds before a ticket's title, in characters: chain mark, number and status mark.
function usedBefore(ticket: TicketView, chosen: number | null, chain: Chain): number {
  return [...[chainMark(ticket.number, chosen, chain), `#${ticket.number} `, `${T.mark[ticket.status]} `].join('')].length
}

// A ticket's card, as words and colours.
export function ticketFace(args: {
  ticket: TicketView
  chosen: number | null
  chain: Chain
  // The line of open blockers under the title (`← #726 #728`), when given.
  blockers?: string
  // The card's height in cells, when it is placed on a grid.
  height?: number
  // How many lines the title may take: one is cut to the line with an
  // ellipsis; none puts the title on the status line, after the mark.
  titleLines: 0 | 1 | 2 | 3
  // The zoom: the card's width and its text size. 100% when not given.
  zoom?: Zoom
}): TicketFace {
  const { ticket } = args
  const zoom = args.zoom ?? zoomOf(DEFAULT_ZOOM)
  const chars = lineChars(zoom.width)
  const isDim = T.isDim[ticket.status]
  const color = T.color[ticket.status]
  const lineCount = 1 + args.titleLines + (args.blockers === undefined ? 0 : 1)
  const line = (key: string, runs: Run[]): FaceLine => ({ key, ticket: ticket.number, runs })
  const start = lineStart(ticket.number, args.chosen, args.chain)
  const lines: FaceLine[] = [
    args.titleLines === 0
      ? // With no title line the status line holds the mark alone, and the title after it.
        line(`ticket-${ticket.number}`, [
          ...start,
          { text: T.mark[ticket.status], color, dimColor: isDim },
          { text: ` ${fitTitle(ticket.title, chars - usedBefore(ticket, args.chosen, args.chain))}`, maxLines: 1, wrap: 'truncate-end', dimColor: isDim },
        ])
      : line(`ticket-${ticket.number}`, [...start, { text: `${T.mark[ticket.status]} ${T.status[ticket.status]}`, color, dimColor: isDim }]),
  ]
  // In the chart one title line is cut, dim with a dim status; more lines wrap, as on the board.
  if (args.titleLines === 1) {
    lines.push(line(`ticket-${ticket.number}-title`, [{ text: fitTitle(ticket.title, chars), maxLines: 1, wrap: 'truncate-end', dimColor: isDim }]))
  } else if (args.titleLines > 1) {
    lines.push(line(`ticket-${ticket.number}-title`, [{ text: ticket.title, maxLines: args.titleLines }]))
  }
  if (args.blockers !== undefined) {
    lines.push(line(`ticket-${ticket.number}-blockers`, [{ text: args.blockers, dimColor: true }]))
  }
  const border = borderColor(ticket.status, chainPlace(ticket.number, args.chosen, args.chain))

  return {
    kind: 'ticket',
    number: ticket.number,
    width: zoom.width,
    // As tall as the grid places it, else as its lines and the frame: the stripe takes every line.
    height: args.height ?? lineCount + CARD_FRAME,
    size: zoom.size,
    ...(border === undefined ? {} : { border }),
    stripe: stripeColor(ticket.status),
    lines,
  }
}

// A single chain as one card: a line per ticket, top to bottom, each its own
// press target stretched across the card, `#31 ⊘ title`, the title cut to
// the line; the stripe takes each line's status colour.
export function chainFace(args: { tickets: TicketView[]; chosen: number | null; chain: Chain; zoom?: Zoom }): ChainFace {
  const zoom = args.zoom ?? zoomOf(DEFAULT_ZOOM)
  // The card takes the colour of the chain's place it has: chosen over the others.
  const places = args.tickets.map(ticket => chainPlace(ticket.number, args.chosen, args.chain))
  const place = (['chosen', 'up', 'down'] as const).find(one => places.includes(one))

  return {
    kind: 'chain',
    width: zoom.width,
    height: chainHeight(args.tickets.length),
    size: zoom.size,
    border: place === undefined ? 'inactive' : CHAIN_COLOR[place],
    rows: args.tickets.map(ticket => ({
      stripe: stripeColor(ticket.status),
      line: {
        key: `ticket-${ticket.number}`,
        ticket: ticket.number,
        runs: [
          ...lineStart(ticket.number, args.chosen, args.chain),
          { text: T.mark[ticket.status], color: T.color[ticket.status], dimColor: T.isDim[ticket.status] },
          ` ${fitTitle(ticket.title, lineChars(zoom.width) - usedBefore(ticket, args.chosen, args.chain))}`,
        ],
      },
    })),
  }
}

// What a card's drawing is told: what a press on a line does, and what lies
// over a ticket's place on it (the board's press area), if anything.
export type FaceHandlers = {
  onPress: (ticket: number) => void | Promise<void>
  over?: (ticket: number, size: { columns: number; rows: number }) => RenderElement
}

function drawRun(el: CardElements, run: Run): string | RenderElement {
  const { Text } = el
  if (typeof run === 'string') {
    return run
  }
  const { text, ...props } = run

  return <Text {...props}>{text}</Text>
}

// A Button of a card, its runs in the card's text size: as they are at `body`.
function drawLine(el: CardElements, size: Zoom['size'], line: FaceLine, on: FaceHandlers): RenderElement {
  const { Text, Button } = el
  const runs = line.runs.map(run => drawRun(el, run))

  return (
    <Button key={line.key} plain onPress={() => on.onPress(line.ticket)}>
      {size === 'body' ? runs : [<Text size={size}>{runs}</Text>]}
    </Button>
  )
}

// Draws a card from its face alone: no word or colour is chosen here.
export function drawFace(el: CardElements, face: Face, on: FaceHandlers): RenderElement {
  const { Box } = el
  if (face.kind === 'chain') {
    return (
      <Box width={face.width} height={face.height} flexDirection="column" borderStyle="round" borderColor={face.border} backgroundColor="inverseText" paddingRight={1}>
        {face.rows.map(row => (
          <Box position="relative" flexDirection="row" height={1}>
            <Box width={STRIPE_WIDTH} height={1} backgroundColor={row.stripe} />
            <Box flexDirection="column" alignItems="stretch" flexGrow={1} flexShrink={1} paddingLeft={1}>
              {drawLine(el, face.size, row.line, on)}
            </Box>
            {on.over?.(row.line.ticket, { columns: face.width, rows: 1 })}
          </Box>
        ))}
      </Box>
    )
  }

  return (
    <Box
      position="relative"
      width={face.width}
      height={face.height}
      flexDirection="row"
      borderStyle="round"
      borderColor={face.border}
      backgroundColor="inverseText"
      paddingRight={1}
    >
      <Box width={STRIPE_WIDTH} height={face.height - CARD_FRAME} backgroundColor={face.stripe} />
      <Box flexDirection="column" alignItems="stretch" flexGrow={1} flexShrink={1} paddingLeft={1}>
        {face.lines.map(line => drawLine(el, face.size, line, on))}
      </Box>
      {on.over?.(face.number, { columns: face.width, rows: face.height })}
    </Box>
  )
}
