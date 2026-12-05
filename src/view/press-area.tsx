// The press area of a ticket card: a surface module the desktop runs over a
// card, or over a line of a chain card. It draws nothing and hears the
// pointer anywhere on its region: the left button going down posts the
// ticket to the hooks module, which chooses it (`ui.message`). A Button is as
// wide as its words; this area is as large as the card.
import type { ClientModule } from 'claude-code'

// What the card hands the area, and what the area posts: the ticket's number.
export type PressAreaProps = { ticket: number }

// The key of the press area of ticket `number`: its Client's address, which
// `ui.message` names as the element that posted.
export function pressKey(number: number): string {
  return `press-${number}`
}

// The ticket a post of a press area names, or undefined for anything else:
// a post is input from code, so it is checked, not trusted.
export function pressedTicket(data: unknown): number | undefined {
  if (typeof data !== 'object' || data === null) {
    return undefined
  }
  const ticket = (data as { ticket?: unknown }).ticket

  return typeof ticket === 'number' && Number.isInteger(ticket) && ticket > 0 ? ticket : undefined
}

const PressArea: ClientModule<PressAreaProps> = (props, surface) => {
  const { Box } = surface.elements
  // One listener at a time: a later call replaces it, so it posts the ticket of the props drawn last.
  surface.onPointer(event => {
    if (event.type === 'down' && event.button === 'left') {
      surface.post({ ticket: props.ticket })
    }
  })

  return <Box />
}

export default PressArea
