// The wave board: one row per wave, the tickets of a wave side by side.
import type { RenderElement } from 'claude-code'

import type { ViewState } from '../model'
import { chainOf } from '../panel-model'
import type { EpicView, TicketView } from '../panel-model'
import { blockerName, T } from '../text'
import type { Elements } from './panel'
import { drawTicketCard } from './ticket-card'

export type TicketHandlers = { chooseTicket: (number: number) => Promise<void>; toggleWave: (key: string) => Promise<void> }

function waveState(tickets: TicketView[]): 'done' | 'now' | 'later' {
  if (tickets.every(ticket => ticket.status === 'done')) {
    return 'done'
  }

  return tickets.some(ticket => ticket.status !== 'done' && ticket.status !== 'blocked') ? 'now' : 'later'
}

function blockerNames(ticket: TicketView, repo: string): string {
  return ticket.openBlockers.map(blocker => blockerName(blocker, repo)).join(' ')
}

export function drawBoard(args: { el: Elements; epic: EpicView; view: ViewState; on: TicketHandlers }): RenderElement {
  const { Box, Text, Button } = args.el
  const { epic, view, on } = args
  const chain = chainOf(epic, view.ticket)
  const waves = [...new Set(epic.tickets.map(ticket => ticket.wave))].sort((a, b) => a - b)
  const card = (ticket: TicketView): RenderElement =>
    drawTicketCard({
      el: args.el,
      ticket,
      chosen: view.ticket,
      chain,
      blockers: ticket.openBlockers.length > 0 ? `← ${blockerNames(ticket, epic.repo)}` : undefined,
      titleLines: 2,
      onPress: () => on.chooseTicket(ticket.number),
    })

  return (
    <Box flexDirection="column" marginTop={1}>
      {waves.map(wave => {
        const tickets = epic.tickets.filter(ticket => ticket.wave === wave)
        const state = waveState(tickets)
        const key = `${epic.key}/${wave}`
        const isOpened = view.openWaves.includes(key)
        if (state === 'done' && view.hideDone && !isOpened) {
          return (
            <Button key={`wave-${key}`} plain onPress={() => on.toggleWave(key)}>
              {`${T.wave(wave)} · ${T.mark.done} ${tickets.length}`}
            </Button>
          )
        }
        const done = tickets.filter(ticket => ticket.status === 'done')
        const isHidingDone = view.hideDone && state !== 'done'
        const shown = isHidingDone ? tickets.filter(ticket => ticket.status !== 'done') : tickets
        const label = `${T.wave(wave)} · ${T.waveState[state]}${isHidingDone && done.length > 0 ? ` · ${T.mark.done} ${done.length}` : ''}`

        return (
          <Box flexDirection="column" marginBottom={1}>
            {state === 'done' && view.hideDone ? (
              <Button key={`wave-${key}`} plain onPress={() => on.toggleWave(key)}>
                {label}
              </Button>
            ) : (
              <Text bold>{label}</Text>
            )}
            <Box flexDirection="row" flexWrap="wrap" gap={1}>
              {shown.map(card)}
            </Box>
          </Box>
        )
      })}
    </Box>
  )
}
