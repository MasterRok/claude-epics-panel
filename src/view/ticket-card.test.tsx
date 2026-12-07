import { expect, mock } from 'claude-code/testing'

import { test } from '../test-kit'
import { epic723, sessions723 } from '../fixtures'
import type { ViewMode } from '../model'
import { cardOf, find, findAll, PANE, stage, textOf, walk } from '../stage'

const SHOP = 'acme/shop'
const seeded = () => ({ epics: [epic723()], sessions: sessions723(), repoOfCwd: { '/w/shop': SHOP }, githubAt: 0 })
const MODES: ViewMode[] = ['board', 'flow']

// The title of a card: the one Text in it with a limit on its lines.
const titleOf = (card: any): any => walk(card).find(node => node.type === 'Text' && node.props.maxLines !== undefined)
// The Text in `found` that reads `text`.
const textIn = (found: any, text: string): any => walk(found).find(node => node.type === 'Text' && textOf(node) === text)

for (const mode of MODES) {
  test(`${mode}: a ticket is a rounded card, 30 cells wide, in the surface's own font`, async ($, on) => {
    stage(on, { loaded: seeded(), view: { mode } })
    const ui = await $.ui.mount(PANE)
    const card = await cardOf(ui, 726)
    expect([card?.props.width, card?.props.backgroundColor]).toEqual([30, 'inverseText'])
    expect((await findAll(ui, { type: 'Box' })).some((box: any) => box.props.mono === true)).toBe(false)
    await ui.unmount()
  })

  test(`${mode}: the first line is number, mark and status, the title under it`, async ($, on) => {
    stage(on, { loaded: seeded(), view: { mode } })
    const ui = await $.ui.mount(PANE)
    expect((await find(ui, { type: 'Button', key: 'ticket-728' }))?.text).toBe('#728 ○ готов к запуску')
    const title = titleOf(await cardOf(ui, 726))
    // In the chart one line cut with an ellipsis (the desktop table keeps no
    // `wrap`: it always cuts at the end), on the board two lines at most.
    expect(title?.props.maxLines).toBe(mode === 'flow' ? 1 : 2)
    expect(textOf(title)).toBe(mode === 'flow' ? 'Каталог уведомлений: тип…' : 'Каталог уведомлений: типы, категории, важность')
    await ui.unmount()
  })

  test(`${mode}: a press on the title chooses the ticket, as one on the status line does`, async ($, on) => {
    // A press reads the clock: the same click may be heard twice.
    mock.clock(on)
    const staged = stage(on, { loaded: seeded(), view: { mode } })
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'ticket-728-title' })
    expect(staged.view().ticket).toBe(728)
    await ui.unmount()
  })

  test(`${mode}: every line of a card is a press target, one under the other across the card`, async ($, on) => {
    stage(on, { loaded: seeded(), view: { mode } })
    const ui = await $.ui.mount(PANE)
    // 730 is blocked: on the board it has a line of blockers too.
    const card = await cardOf(ui, 730)
    const column = walk(card).find(node => node.type === 'Box' && node.props.flexGrow === 1)
    const lines = (column?.children ?? []).filter((child: any) => typeof child === 'object' && child !== null)
    expect(lines.map((line: any) => [line.type, line.props.key])).toEqual([
      ['Button', 'ticket-730'],
      ['Button', 'ticket-730-title'],
      ...(mode === 'board' ? [['Button', 'ticket-730-blockers']] : []),
    ])
    expect([column?.props.flexDirection, column?.props.alignItems]).toEqual(['column', 'stretch'])
    await ui.unmount()
  })

  test(`${mode}: the title is drawn dim for a status drawn dim in the chart, and as before on the board`, async ($, on) => {
    stage(on, { loaded: seeded(), view: { mode } })
    const ui = await $.ui.mount(PANE)
    // 730 is blocked, 728 ready.
    const dims = [titleOf(await cardOf(ui, 730))?.props.dimColor, titleOf(await cardOf(ui, 728))?.props.dimColor]
    expect(dims).toEqual(mode === 'flow' ? [true, false] : [undefined, undefined])
    await ui.unmount()
  })

  test(`${mode}: the border takes the status colour, \`inactive\` for a status drawn dim, and is never dim itself`, async ($, on) => {
    stage(on, { loaded: seeded(), view: { mode } })
    const ui = await $.ui.mount(PANE)
    const needs = await cardOf(ui, 727)
    const blocked = await cardOf(ui, 730)
    // 728 is ready: no colour and not dim, so the border keeps the surface's own colour.
    const ready = await cardOf(ui, 728)
    expect([needs?.props.borderColor, needs?.props.borderDimColor]).toEqual(['warning', undefined])
    expect([blocked?.props.borderColor, blocked?.props.borderDimColor]).toEqual(['inactive', undefined])
    // A ticket that can be started has a colour of its own: it is what the owner looks for.
    expect([ready?.props.borderColor, ready?.props.borderDimColor]).toEqual(['planMode', undefined])
    const status = textIn(blocked, '⊘ заблокирован')
    expect(status?.props.dimColor).toBe(true)
    await ui.unmount()
  })

  test(`${mode}: a stripe in the status colour runs down the card's left edge, as tall as what is inside, the text after it`, async ($, on) => {
    stage(on, { loaded: seeded(), view: { mode, ticket: 727 } })
    const ui = await $.ui.mount(PANE)
    // 730 is blocked, a status with no colour; on the board it has a line of open blockers more.
    const stripes = await Promise.all([727, 730].map(async n => walk(await cardOf(ui, n))[1]))
    const drawn = stripes.map(stripe => [stripe?.type, stripe?.props.width, stripe?.props.backgroundColor, stripe?.props.height])
    // In the chart a status line and a title line; on the board two lines of title, and on 730 its blockers.
    expect(drawn).toEqual([
      ['Box', 0.4, 'warning', mode === 'board' ? 3 : 2],
      ['Box', 0.4, 'inactive', mode === 'board' ? 4 : 2],
    ])
    expect(walk(stripes[0]).length).toBe(1)
    await ui.unmount()
  })

  test(`${mode}: the chain of the chosen ticket is lit as in the prototype: the chosen one in the text colour, what it waits for in warning, what it holds in suggestion`, async ($, on) => {
    stage(on, { loaded: seeded(), view: { mode, ticket: 729 } })
    const ui = await $.ui.mount(PANE)
    const [chosen, waitsFor, held, other] = await Promise.all([729, 726, 731, 728].map(n => cardOf(ui, n)))
    expect([chosen?.props.borderColor, waitsFor?.props.borderColor, held?.props.borderColor]).toEqual(['text', 'warning', 'suggestion'])
    // A ticket outside the chain keeps the border of its own status.
    expect(other?.props.borderColor).toBe('planMode')
    // The mark in front of the number carries the same colour.
    expect([textIn(waitsFor, '↑ ')?.props.color, textIn(held, '↓ ')?.props.color, textIn(chosen, '▸ ')?.props.color]).toEqual([
      'warning',
      'suggestion',
      'text',
    ])
    await ui.unmount()
  })

  test(`${mode}: the chosen card has a border in the text colour and a bold number`, async ($, on) => {
    stage(on, { loaded: seeded(), view: { mode, ticket: 727 } })
    const ui = await $.ui.mount(PANE)
    const chosen = await cardOf(ui, 727)
    expect(chosen?.props.borderColor).toBe('text')
    expect(textIn(chosen, '#727')?.props.bold).toBe(true)
    expect(textIn(await cardOf(ui, 728), '#728')).toBeUndefined()
    await ui.unmount()
  })
}
