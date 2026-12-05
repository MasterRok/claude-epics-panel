// The floating card of the chosen ticket. It is placed over the content, so
// showing and hiding it moves nothing under it.
import type { RenderElement } from 'claude-code'

import type { ViewState } from '../model'
import type { EpicView, TicketView } from '../panel-model'
import { blockerName, plural, T } from '../text'
import type { Elements } from './panel'

export type CardHandlers = { openSession: (sessionId: string) => Promise<void>; close: () => Promise<void> }

const CARD_COLUMNS = 44
// The rows of the panel above the right side: the header, the line of when
// data was refreshed and the gap under them.
const ROWS_ABOVE = 3

const BY_STATE = { needs_input: 'needs', failed: 'failed', working: 'working', unread: 'unread', idle: 'idle' } as const

export function drawCard(args: {
  el: Elements
  epic: EpicView
  ticket: TicketView
  view: ViewState
  scrollOffset: number
  on: CardHandlers
}): RenderElement {
  const { Box, Text, Button, Link } = args.el
  const { epic, ticket, view, on } = args
  const fact = (name: string, value: RenderElement): RenderElement => (
    <Box flexDirection="row" gap={1}>
      <Box width={7} flexShrink={0}>
        <Text dimColor>{name}</Text>
      </Box>
      {value}
    </Box>
  )
  const waits = ticket.openBlockers.map(blocker => blockerName(blocker, epic.repo))

  return (
    <Box
      position="absolute"
      top={Math.max(1, args.scrollOffset - ROWS_ABOVE)}
      right={2}
      width={CARD_COLUMNS}
      flexDirection="column"
      borderStyle="round"
      backgroundColor="inverseText"
      paddingX={1}
    >
      <Box flexDirection="row" gap={1}>
        <Box flexGrow={1}>
          <Text bold>{`#${ticket.number} ${ticket.title}`}</Text>
        </Box>
        <Button key="card-close" plain onPress={() => on.close()}>
          {T.close}
        </Button>
      </Box>
      {fact(T.fact.epic, <Text>{`#${epic.number} ${epic.title}`}</Text>)}
      {fact(T.fact.type, <Text>{ticket.typeText}</Text>)}
      {fact(
        T.fact.status,
        <Text color={T.color[ticket.status]} dimColor={T.isDim[ticket.status]}>{`${T.mark[ticket.status]} ${T.status[ticket.status]}`}</Text>,
      )}
      {waits.length > 0 && fact(T.fact.waits, <Text>{waits.join(', ')}</Text>)}
      {ticket.status !== 'done' && ticket.holds > 0 && fact(T.fact.holds, <Text>{plural(ticket.holds, 'тикет', 'тикета', 'тикетов')}</Text>)}
      {ticket.sessions.length === 0 && fact(T.fact.session, <Text dimColor>{T.noSession}</Text>)}
      {ticket.sessions.map(({ row, ruleText }) => {
        const state = BY_STATE[row.state]

        return (
          <Box flexDirection="column">
            {fact(T.fact.session, <Text>{`${T.mark[state]} «${row.title}» — ${T.status[state]} · ${ruleText}`}</Text>)}
            {view.refusedOpen === row.id ? (
              // The desktop surface draws only https links as links, so the
              // session's own link is shown as text to copy.
              <Box flexDirection="column">
                <Text color="warning">{T.openRefused}</Text>
                {row.link !== undefined && <Text>{row.link}</Text>}
              </Box>
            ) : (
              <Button key={`card-open-${row.id}`} variant="primary" onPress={() => on.openSession(row.id)}>
                {T.openSession}
              </Button>
            )}
          </Box>
        )
      })}
      <Link href={`https://github.com/${epic.repo}/issues/${ticket.number}`}>{T.openGithub}</Link>
    </Box>
  )
}
