// A ticket as a card, the same in the flowchart and on the wave board: a
// rounded border in the status colour, a stripe in that colour down its left
// edge, the status line, the title under it: one line in the flowchart, two
// on the board. The whole card is the press target: a Button holds only
// strings and `Text`, so each line is a Button of its own, all with one
// press, stacked in a column that stretches them across the card; the
// keyboard reaches them. The pointer is heard by a press area laid over the
// whole card (`press-area.tsx`), drawn last, so it is on top. A single chain
// of the flowchart is one card with a line per ticket (`drawChainCard`),
// each line with an area of its own.
import type { RenderElement } from 'claude-code'

import { BLOCK } from '../flow'
import type { TicketStatus } from '../model'
import type { Chain, TicketView } from '../panel-model'
import { fitTitle, T } from '../text'
import type { Elements } from './panel'
import { pressKey } from './press-area'
import type { PressAreaProps } from './press-area'

// As wide as a block of the flowchart, so the card fills the place laid out for it.
export const CARD_COLUMNS = BLOCK.width
// What a card needs around its lines, in cells: the border, which the
// desktop draws thinner than a cell.
const CARD_FRAME = 1
// How wide the status stripe is, in cells.
const STRIPE_WIDTH = 0.4
// The characters a line of a card holds: the card less a cell of border on
// either side, the stripe and a cell either side of the text.
const CARD_LINE = Math.floor(CARD_COLUMNS - 2 - STRIPE_WIDTH - 2)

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
// chosen) and a space, as children of its Button.
function lineStart(el: Elements, number: number, chosen: number | null, chain: Chain): (string | RenderElement)[] {
  const { Text } = el

  const place = chainPlace(number, chosen, chain)
  const mark = place === undefined ? '' : <Text color={CHAIN_COLOR[place]}>{chainMark(number, chosen, chain)}</Text>

  return [mark, number === chosen ? <Text bold>{`#${number}`}</Text> : `#${number}`, ' ']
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

// The press area of ticket `number`: a `Client` over the whole of its
// relative parent, drawn after what the parent holds so it is on top.
function pressArea(el: Elements, number: number): RenderElement {
  const { Box, Client } = el

  return (
    <Box position="absolute" top={0} left={0} right={0} bottom={0}>
      <Client key={pressKey(number)} module="./press-area.tsx" props={{ ticket: number } satisfies PressAreaProps} width="100%" height="100%" />
    </Box>
  )
}

export function drawTicketCard(args: {
  el: Elements
  ticket: TicketView
  chosen: number | null
  chain: Chain
  // The line of open blockers under the title (`← #726 #728`), when given.
  blockers?: string
  // The card's height in cells, when it is placed on a grid.
  height?: number
  // How many lines the title may take: one is cut to the line with an ellipsis.
  titleLines: 1 | 2
  onPress: () => Promise<void>
}): RenderElement {
  const { Box, Text, Button } = args.el
  const { ticket } = args
  const isDim = T.isDim[ticket.status]
  const lineCount = 1 + args.titleLines + (args.blockers === undefined ? 0 : 1)
  // A line of the card: a Button of its own with the card's one press.
  const line = (key: string, children: (string | RenderElement)[]): RenderElement => (
    <Button key={key} plain onPress={() => args.onPress()}>
      {children}
    </Button>
  )

  return (
    <Box
      position="relative"
      width={CARD_COLUMNS}
      height={args.height}
      flexDirection="row"
      borderStyle="round"
      borderColor={borderColor(ticket.status, chainPlace(ticket.number, args.chosen, args.chain))}
      backgroundColor="inverseText"
      paddingRight={1}
    >
      <Box width={STRIPE_WIDTH} height={args.height === undefined ? lineCount : args.height - CARD_FRAME} backgroundColor={stripeColor(ticket.status)} />
      <Box flexDirection="column" alignItems="stretch" flexGrow={1} flexShrink={1} paddingLeft={1}>
        {line(`ticket-${ticket.number}`, [
          ...lineStart(args.el, ticket.number, args.chosen, args.chain),
          <Text color={T.color[ticket.status]} dimColor={isDim}>{`${T.mark[ticket.status]} ${T.status[ticket.status]}`}</Text>,
        ])}
        {/* In the chart the title is one line, dim with a dim status; on the board two lines, as before. */}
        {line(`ticket-${ticket.number}-title`, [
          args.titleLines === 1 ? (
            <Text maxLines={1} wrap="truncate-end" dimColor={isDim}>
              {fitTitle(ticket.title, CARD_LINE)}
            </Text>
          ) : (
            <Text maxLines={2}>{ticket.title}</Text>
          ),
        ])}
        {args.blockers !== undefined && line(`ticket-${ticket.number}-blockers`, [<Text dimColor>{args.blockers}</Text>])}
      </Box>
      {pressArea(args.el, ticket.number)}
    </Box>
  )
}

// A single chain as one card: a line per ticket, top to bottom, each its own
// press target stretched across the card, `#31 ⊘ title`, the title cut to
// the line; the stripe takes each line's status colour. Each line has a
// press area of its own over it.
export function drawChainCard(args: {
  el: Elements
  tickets: TicketView[]
  chosen: number | null
  chain: Chain
  onPress: (number: number) => Promise<void>
}): RenderElement {
  const { Box, Text, Button } = args.el
  // The card takes the colour of the chain's place it has: chosen over the others.
  const places = args.tickets.map(ticket => chainPlace(ticket.number, args.chosen, args.chain))
  const place = (['chosen', 'up', 'down'] as const).find(one => places.includes(one))

  return (
    <Box
      width={CARD_COLUMNS}
      height={chainHeight(args.tickets.length)}
      flexDirection="column"
      borderStyle="round"
      borderColor={place === undefined ? 'inactive' : CHAIN_COLOR[place]}
      backgroundColor="inverseText"
      paddingRight={1}
    >
      {args.tickets.map(ticket => {
        const start = lineStart(args.el, ticket.number, args.chosen, args.chain)
        // What the line holds before its title, in characters.
        const used = [chainMark(ticket.number, args.chosen, args.chain), `#${ticket.number} `, `${T.mark[ticket.status]} `].join('')

        return (
          <Box position="relative" flexDirection="row" height={1}>
            <Box width={STRIPE_WIDTH} height={1} backgroundColor={stripeColor(ticket.status)} />
            <Box flexDirection="column" alignItems="stretch" flexGrow={1} flexShrink={1} paddingLeft={1}>
              <Button key={`ticket-${ticket.number}`} plain onPress={() => args.onPress(ticket.number)}>
                {start}
                <Text color={T.color[ticket.status]} dimColor={T.isDim[ticket.status]}>{T.mark[ticket.status]}</Text>
                {` ${fitTitle(ticket.title, CARD_LINE - [...used].length)}`}
              </Button>
            </Box>
            {pressArea(args.el, ticket.number)}
          </Box>
        )
      })}
    </Box>
  )
}
