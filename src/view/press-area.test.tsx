import type { JsonValue } from 'claude-code'
import { expect, mock } from 'claude-code/testing'

import { test } from '../test-kit'
import { epic723, sessions723 } from '../fixtures'
import type { ViewMode } from '../model'
import { cardOf, nodes, PANE, stage, walk } from '../stage'
import type { Seed } from '../stage'

const SHOP = 'acme/shop'
const seeded = () => ({ epics: [epic723()], sessions: sessions723(), repoOfCwd: { '/w/shop': SHOP }, githubAt: 0 })
const MODES: ViewMode[] = ['board', 'flow']

// The pane's engine with a clock in memory: an area's press notes when it chose.
const staged = (on: any, view: Seed['view']) => ({ ...stage(on, { loaded: seeded(), view }), clock: mock.clock(on, { now: 1_000 }) })
// A left click on the area of ticket `n`, at a cell of it away from its text: the button down and up in place.
const pressArea = async (ui: any, n: number, at = { x: 26, y: 1 }) => {
  await ui.pointer({ type: 'down', button: 'left', ...at, in: `press-${n}` })
  await ui.pointer({ type: 'up', button: 'left', ...at, in: `press-${n}` })
}

// On the wave board a card's press area hears the pointer; the flowchart's
// cards are drawn by the chart's own module, which hears it there (`canvas.test.tsx`).
for (const mode of ['board'] as ViewMode[]) {
  test(`${mode}: a left click anywhere on a card's area chooses its ticket, a second lets it go`, async ($, on) => {
    const engine = staged(on, { mode })
    const ui = await $.ui.mount(PANE)
    await pressArea(ui, 728)
    expect(engine.view().ticket).toBe(728)
    await pressArea(ui, 728, { x: 0, y: 0 })
    expect(engine.view().ticket).toBe(null)
    await ui.unmount()
  })

  test(`${mode}: a click on one card's area, then another's, moves the choice`, async ($, on) => {
    const engine = staged(on, { mode })
    const ui = await $.ui.mount(PANE)
    await pressArea(ui, 726)
    await pressArea(ui, 730)
    expect(engine.view().ticket).toBe(730)
    await ui.unmount()
  })

  test(`${mode}: only a left click chooses: not the right button, a move, the pointer coming in or a left button coming up unpressed`, async ($, on) => {
    const engine = staged(on, { mode })
    const ui = await $.ui.mount(PANE)
    const at = { x: 3, y: 1, in: 'press-728' }
    await ui.pointer({ type: 'down', button: 'right', ...at })
    await ui.pointer({ type: 'move', ...at })
    await ui.pointer({ type: 'enter', ...at })
    await ui.pointer({ type: 'up', button: 'left', ...at })
    expect(engine.view().ticket).toBe(null)
    // The left button going down is not yet a click: it chooses as it comes up.
    await ui.pointer({ type: 'down', button: 'left', ...at })
    expect(engine.view().ticket).toBe(null)
    await ui.pointer({ type: 'up', button: 'left', ...at })
    expect(engine.view().ticket).toBe(728)
    await ui.unmount()
  })

  test(`${mode}: every card has an area over the whole of it, sized in cells as the card is, drawn after what it holds, that draws nothing`, async ($, on) => {
    staged(on, { mode })
    const ui = await $.ui.mount(PANE)
    const card = await cardOf(ui, 728)
    const area = nodes(card).at(-1)
    const client = nodes(area)[0]
    expect(card?.props.position).toBe('relative')
    // The desktop leaves a `Client` of `100%` in an absolute Box one row tall: the area takes the card's own size in cells.
    const size = [card?.props.width, card?.props.height]
    expect(size.every(cells => typeof cells === 'number' && cells > 1)).toBe(true)
    expect([area?.type, area?.props.position, area?.props.top, area?.props.left, area?.props.width, area?.props.height]).toEqual(['Box', 'absolute', 0, 0, ...size])
    const props = { ticket: 728 }
    expect([client?.type, client?.props.key, client?.props.props, client?.props.width, client?.props.height]).toEqual([
      'Client',
      'press-728',
      props,
      ...size,
    ])
    // What the area's module draws: one empty Box.
    const drawn = await ui.drawn({ in: 'press-728' })
    expect(walk(drawn).map(node => node.type)).toEqual(['Box'])
    await ui.unmount()
  })

}

for (const mode of MODES) {
  // The kit presses a Button or a Markdown link, not a Link: what it can show is that no area lies over the card.
  test(`${mode}: the floating card of the chosen ticket holds no area and is drawn after every one, so nothing covers «Открыть в GitHub»`, async ($, on) => {
    staged(on, { mode, ticket: 727 })
    const ui = await $.ui.mount(PANE)
    const all = walk(await ui.drawn())
    const floating = all.findIndex(node => node.type === 'Box' && node.props.position === 'absolute' && node.props.borderStyle === 'round')
    const link = walk(all[floating]).find(node => node.type === 'Link')
    expect(link?.props.href).toBe(`https://github.com/${SHOP}/issues/727`)
    expect(walk(all[floating]).some(node => node.type === 'Client')).toBe(false)
    const lastArea = all.findLastIndex(node => node.type === 'Client')
    expect(lastArea).toBeGreaterThan(-1)
    expect(lastArea).toBeLessThan(floating)
    await ui.unmount()
  })
}

test('a post that names no ticket chooses nothing', async ($, on) => {
  const engine = staged(on, { mode: 'board' })
  const ui = await $.ui.mount(PANE)
  const strays: JsonValue[] = [{ pick: 2 }, { ticket: '728' }, { ticket: 7.5 }, { ticket: -1 }, null, 'ticket']
  for (const data of strays) {
    await ui.post(data, { in: 'press-728' })
  }
  expect(engine.view().ticket).toBe(null)
  await ui.post({ ticket: 728 }, { in: 'press-728' })
  expect(engine.view().ticket).toBe(728)
  await ui.unmount()
})

// A click on a card reaches its area first; were the Button under it to hear the click too, the area wins.
test('a Button press right after an area press on the same ticket is the same click: it chooses once', async ($, on) => {
  const engine = staged(on, { mode: 'board' })
  const ui = await $.ui.mount(PANE)
  await pressArea(ui, 728)
  await ui.press({ key: 'ticket-728' })
  expect(engine.view().ticket).toBe(728)
  // Another card's Button is another press.
  await ui.press({ key: 'ticket-730-title' })
  expect(engine.view().ticket).toBe(730)
  await ui.unmount()
})

test('the same click heard the other way round, Button first and area after, chooses once too', async ($, on) => {
  const engine = staged(on, { mode: 'board' })
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'ticket-728' })
  await pressArea(ui, 728)
  expect(engine.view().ticket).toBe(728)
  await ui.unmount()
})

test('two area presses in a row are two clicks: the second lets go', async ($, on) => {
  const engine = staged(on, { mode: 'board' })
  const ui = await $.ui.mount(PANE)
  await pressArea(ui, 728)
  await pressArea(ui, 728)
  expect(engine.view().ticket).toBe(null)
  await ui.unmount()
})

test('a Button press a while after an area press is the keyboard\'s own, and lets go', async ($, on) => {
  const engine = staged(on, { mode: 'board' })
  const ui = await $.ui.mount(PANE)
  await pressArea(ui, 728)
  await engine.clock.advance(2_000)
  await ui.press({ key: 'ticket-728' })
  expect(engine.view().ticket).toBe(null)
  await ui.unmount()
})

test('a post chooses only the ticket of the area that posted it', async ($, on) => {
  const engine = staged(on, { mode: 'board' })
  const ui = await $.ui.mount(PANE)
  await ui.post({ ticket: 730 }, { in: 'press-728' })
  expect(engine.view().ticket).toBe(null)
  await ui.post({ ticket: 730 }, { in: 'press-730' })
  expect(engine.view().ticket).toBe(730)
  await ui.unmount()
})
