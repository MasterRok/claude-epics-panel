// The flowchart as a canvas, through the mounted pane: a drag moves its
// window, the wheel moves it and zooms with Ctrl, and the zoom sizes the cards.
import { expect, mock } from 'claude-code/testing'

import { blockAt, rescalePan, zoomOf } from '../canvas'
import { layoutFlow } from '../flow'
import { epic723, sessions723 } from '../fixtures'
import { reducedEdges, shownRows } from '../graph'
import { SLACK } from '../../hooks/register'
import { cardOf, chartDrawn, find, findAll, PANE, stage, walk } from '../stage'
import type { Seed } from '../stage'
import { test } from '../test-kit'

const SHOP = 'acme/shop'
const seeded = () => ({ epics: [epic723()], sessions: sessions723(), repoOfCwd: { '/w/shop': SHOP }, githubAt: 0 })
// Beside the chat, in a pane too small for the chart: 60 columns, 20 rows.
const SMALL = { ...PANE, props: { ...PANE.props, placement: 'dock', bodyColumns: 60, scroll: { offset: 0, bodyRows: 20 } } } as const
const START_WIDTH = [...'#723 Уведомления о заказах · ✓ 2/8'].length + 4
// Epic 723's chart with done hidden, at a zoom.
const layoutAt = (percent: number) => {
  const rows = shownRows(epic723(), true)

  return layoutFlow(rows, reducedEdges(epic723(), new Set(rows.flat())), blockAt(zoomOf(percent)), new Map(), { width: START_WIDTH, height: 2 })
}
// The stage keeps `$.state` beneath the mod, so a write does not redraw a
// mounted pane: a test that reads the drawing after one mounts it again.
const remount = async ($: any, ui: any, target: any) => {
  await ui.unmount()

  return $.ui.mount(target)
}
const staged = (on: any, view: Seed['view'] = {}, store?: Seed['store']) => ({ ...stage(on, { loaded: seeded(), view, store }), clock: mock.clock(on, { now: 1_000 }) })
// The chart's window: the Box its module cuts the chart off by.
const windowOf = async (ui: any): Promise<any> => (await findAll(ui, { type: 'Box' })).find((box: any) => box.props.overflow === 'hidden')
// Where ticket `n`'s block is drawn in the window.
const placeOf = async (ui: any, n: number): Promise<{ left: number; top: number } | undefined> => {
  const box = (await findAll(ui, { type: 'Box' })).find(
    (one: any) => one.props.position === 'absolute' && walk(one).some(node => node.props?.key === `ticket-${n}`),
  )

  return box === undefined ? undefined : { left: box.props.left, top: box.props.top }
}
const blockOf = (percent: number, n: number) => layoutAt(percent).blocks.find(block => block.number === n)
// The pointer on the chart, in the cells of its window.
const point = (ui: any, type: 'down' | 'move' | 'up', x: number, y: number) =>
  ui.pointer({ type, x, y, in: 'chart', ...(type === 'down' || type === 'up' ? { button: 'left' } : { button: 'left' }) })
const drag = async (ui: any, from: [number, number], to: [number, number], isLetGo = true) => {
  await point(ui, 'down', ...from)
  await point(ui, 'move', ...to)
  if (isLetGo) {
    await point(ui, 'up', ...to)
  }
}
// The person's wheel, `by` rows, as the desktop raises it: once the pane's own
// scroll has moved from its slack, with no pointer; the pane SLACK rows past its body each way.
const wheel = ($: any, by: number, rows = { body: 20, content: 20 + 2 * SLACK }) =>
  $.ui.scroll({ component: 'Pane', requestId: 'epics', offset: SLACK + by, by, bodyRows: rows.body, contentRows: rows.content, origin: { kind: 'person' } })
// Where the person's turns left the pane: the offsets that reached the engine beneath the mod.
const personScrolls = (engine: any): number[] => engine.calls.scrolls.filter((one: any) => one.origin === 'person').map((one: any) => one.offset)

test('the chart is drawn by a module of its own, in a window of the room left, cutting off the rest', async ($, on) => {
  staged(on)
  const ui = await $.ui.mount(SMALL)
  const client = await ui.find({ type: 'Client', key: 'chart' })
  const view = await windowOf(ui)
  const layout = layoutAt(100)
  // 60 columns less the padding; 20 rows less the header, the freshness line, the Select, the orchestrator line and the gaps.
  expect([client?.props.module, client?.props.width, client?.props.height]).toEqual(['src/view/chart.tsx', 58, 12])
  expect([view?.props.width, view?.props.height, view?.props.position]).toEqual([58, 12, 'relative'])
  expect(layout.width > 58 && layout.height > 12).toBe(true)
  // The cards are in the module's tree, every word in the panel's language.
  expect((await chartDrawn(ui)) !== undefined && (await find(ui, { type: 'Button', key: 'ticket-726' }))?.text).toBe('#726 ● работает')
  await ui.unmount()
})

test('a drag moves the chart under the pointer at once, and the window is kept where the button comes up', async ($, on) => {
  const engine = staged(on)
  const ui = await $.ui.mount(SMALL)
  const block = blockOf(100, 728)
  await drag(ui, [30, 8], [24, 5], false)
  // Drawn moved by the module itself, before the hooks module hears of it.
  expect(await placeOf(ui, 728)).toEqual({ left: (block?.col ?? 0) - 6, top: (block?.row ?? 0) - 3 })
  expect(engine.view().pan).toEqual({ x: 0, y: 0 })
  await point(ui, 'up', 24, 5)
  expect(engine.view().pan).toEqual({ x: 6, y: 3 })
  // A drag is no click: nothing was chosen.
  expect(engine.view().ticket).toBe(null)
  // Drawn again by the hooks module, the chart stands where it was left.
  const again = await remount($, ui, SMALL)
  expect(await placeOf(again, 728)).toEqual({ left: (block?.col ?? 0) - 6, top: (block?.row ?? 0) - 3 })
  await again.unmount()
})

test('the chart may be dragged past the window\'s edges, until ten columns and three rows of it are left in view', async ($, on) => {
  const engine = staged(on)
  const ui = await $.ui.mount(SMALL)
  const layout = layoutAt(100)
  await drag(ui, [50, 10], [-400, -400])
  expect(engine.view().pan).toEqual({ x: layout.width - 10, y: layout.height - 3 })
  // The next drag goes on from where the last one left the chart.
  await drag(ui, [50, 10], [400, 400])
  // The window is 58 by 12: the chart's corner may come 48 columns and 9 rows in.
  expect(engine.view().pan).toEqual({ x: -48, y: -9 })
  await ui.unmount()
})

test('a chart that fits in the window can still be dragged about in it', async ($, on) => {
  const engine = staged(on)
  const ui = await $.ui.mount(PANE)
  await drag(ui, [120, 30], [130, 35])
  expect(engine.view().pan).toEqual({ x: -10, y: -5 })
  await ui.unmount()
})

test('a drag that starts on a card moves the chart, and does not choose the card', async ($, on) => {
  const engine = staged(on)
  const ui = await $.ui.mount(SMALL)
  const block = blockOf(100, 726)
  const at: [number, number] = [(block?.col ?? 0) + 10, (block?.row ?? 0) + 1]
  await drag(ui, at, [at[0] - 4, at[1] - 1])
  expect([engine.view().pan, engine.view().ticket]).toEqual([{ x: 4, y: 1 }, null])
  await ui.unmount()
})

test('a click on a card chooses its ticket, a second lets it go; a click off every card chooses nothing', async ($, on) => {
  const engine = staged(on)
  const ui = await $.ui.mount(PANE)
  const block = blockOf(100, 728)
  const at: [number, number] = [(block?.col ?? 0) + 25, (block?.row ?? 0) + 1]
  await point(ui, 'down', ...at)
  expect(engine.view().ticket).toBe(null)
  await point(ui, 'up', ...at)
  expect(engine.view().ticket).toBe(728)
  await point(ui, 'down', ...at)
  await point(ui, 'up', ...at)
  expect(engine.view().ticket).toBe(null)
  await point(ui, 'down', 150, 40)
  await point(ui, 'up', 150, 40)
  expect(engine.view().ticket).toBe(null)
  await ui.unmount()
})

test('a card\'s line pressed from the keyboard chooses its ticket too', async ($, on) => {
  const engine = staged(on)
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'ticket-730-title' })
  expect(engine.view().ticket).toBe(730)
  await ui.unmount()
})

test('a post from the chart chooses only a ticket the chart shows', async ($, on) => {
  const engine = staged(on)
  const ui = await $.ui.mount(PANE)
  // 724 is done, and done is hidden.
  await ui.post({ ticket: 724, over: true, shift: false }, { in: 'chart' })
  expect(engine.view().ticket).toBe(null)
  await ui.post({ ticket: 726, over: true, shift: false }, { in: 'chart' })
  expect(engine.view().ticket).toBe(726)
  await ui.unmount()
})

test('a stored place past where the chart may go is drawn as far as it may', async ($, on) => {
  staged(on, { pan: { x: 999, y: -5 } })
  const ui = await $.ui.mount(SMALL)
  const layout = layoutAt(100)
  const block = blockOf(100, 726)
  expect(await placeOf(ui, 726)).toEqual({ left: (block?.col ?? 0) - (layout.width - 10), top: (block?.row ?? 0) + 5 })
  await ui.unmount()
})

test('the wheel over the chart moves its window three rows a row of the turn; off the chart it moves nothing', async ($, on) => {
  const engine = staged(on)
  const ui = await $.ui.mount(SMALL)
  // The pointer is not over the chart yet.
  await wheel($, 1)
  expect(engine.view().pan).toEqual({ x: 0, y: 0 })
  await ui.pointer({ type: 'enter', x: 5, y: 5, in: 'chart' })
  await wheel($, 1)
  await wheel($, 2)
  expect(engine.view().pan).toEqual({ x: 0, y: 9 })
  // Out again.
  await ui.pointer({ type: 'leave', x: 5, y: 5, in: 'chart' })
  await wheel($, -1)
  expect(engine.view().pan).toEqual({ x: 0, y: 9 })
  await ui.unmount()
})

test('with the chart on show the pane is held at its slack: every turn puts it back, the person\'s and a plugin\'s', async ($, on) => {
  const engine = staged(on)
  const ui = await $.ui.mount(SMALL)
  await ui.pointer({ type: 'enter', x: 5, y: 5, in: 'chart' })
  await wheel($, 2)
  await wheel($, -1)
  expect(personScrolls(engine)).toEqual([SLACK, SLACK])
  await $.ui.scroll({ component: 'Pane', requestId: 'epics', offset: 0, by: -SLACK, bodyRows: 20, contentRows: 24, origin: { kind: 'plugin', name: 'other' } })
  expect(engine.calls.scrolls.at(-1)?.offset).toBe(SLACK)
  await ui.unmount()
})

test('the chart\'s panel lies between a slack of empty rows', async ($, on) => {
  staged(on)
  const ui = await $.ui.mount(SMALL)
  const root = await ui.drawn()
  const kids = (root as any).children.filter((child: unknown) => typeof child === 'object')
  expect([kids[0]?.props.height, kids.at(-1)?.props.height, kids.length]).toEqual([SLACK, SLACK, 3])
  await ui.unmount()
})

test('the wave board has no slack and is not held: the wheel scrolls its pane', async ($, on) => {
  const engine = staged(on, { mode: 'board' })
  const ui = await $.ui.mount(PANE)
  await ui.pointer({ type: 'move', x: 5, y: 1, in: 'press-726' })
  await wheel($, 1)
  expect(engine.calls.scrolls).toEqual([{ by: 1, offset: SLACK + 1, origin: 'person' }])
  await ui.unmount()
})

test('with Shift held the wheel moves the window sideways', async ($, on) => {
  const engine = staged(on)
  const ui = await $.ui.mount(SMALL)
  await ui.pointer({ type: 'move', x: 5, y: 5, shift: true, in: 'chart' })
  await wheel($, 2)
  expect(engine.view().pan).toEqual({ x: 6, y: 0 })
  await ui.unmount()
})

test('the wheel does not zoom: with Ctrl held it moves the chart as without, and the zoom stays', async ($, on) => {
  const engine = staged(on)
  const ui = await $.ui.mount(SMALL)
  await ui.pointer({ type: 'move', x: 5, y: 5, ctrl: true, in: 'chart' })
  await wheel($, -1)
  await wheel($, 2)
  expect([engine.view().zoom, engine.view().pan]).toEqual([100, { x: 0, y: 3 }])
  await ui.unmount()
})

test('on the board the wheel is the pane\'s, Ctrl held or not', async ($, on) => {
  const engine = staged(on, { mode: 'board' })
  const ui = await $.ui.mount(PANE)
  await ui.pointer({ type: 'move', x: 5, y: 1, ctrl: true, in: 'press-726' })
  await wheel($, -1)
  expect([engine.view().zoom, engine.calls.scrolls]).toEqual([100, [{ by: -1, offset: SLACK - 1, origin: 'person' }]])
  await ui.unmount()
})

test('the zoom buttons step it, the figure between them goes back to 100%, and the ends hold', async ($, on) => {
  const engine = staged(on)
  const ui = await $.ui.mount(PANE)
  expect((await ui.find({ type: 'Button', key: 'zoom-reset' }))?.text).toBe('100%')
  await ui.press({ key: 'zoom-in' })
  await ui.press({ key: 'zoom-in' })
  await ui.press({ key: 'zoom-in' })
  expect(engine.view().zoom).toBe(150)
  const again = await remount($, ui, PANE)
  expect((await again.find({ type: 'Button', key: 'zoom-reset' }))?.text).toBe('150%')
  await again.press({ key: 'zoom-reset' })
  expect(engine.view().zoom).toBe(100)
  for (const _ of [1, 2, 3]) {
    await again.press({ key: 'zoom-out' })
  }
  expect(engine.view().zoom).toBe(50)
  await again.unmount()
})

test('zoomed in, a card is wider, taller and shows more of its title; the chart is laid out for it', async ($, on) => {
  staged(on, { zoom: 150 })
  const ui = await $.ui.mount(PANE)
  const card = await cardOf(ui, 726)
  expect([card?.props.width, card?.props.height]).toEqual([46, 5])
  const title = walk(await find(ui, { type: 'Button', key: 'ticket-726-title' })).find(node => node.type === 'Text')
  expect(title?.props.maxLines).toBe(3)
  const block = blockOf(150, 728)
  expect(await placeOf(ui, 728)).toEqual({ left: block?.col, top: block?.row })
  await ui.unmount()
})

test('zoomed out to 50%, a card is one small line: number, mark and title, in smaller words', async ($, on) => {
  staged(on, { zoom: 50 })
  const ui = await $.ui.mount(PANE)
  const card = await cardOf(ui, 726)
  expect([card?.props.width, card?.props.height]).toEqual([16, 2])
  expect(await find(ui, { type: 'Button', key: 'ticket-726-title' })).toBeUndefined()
  const line = await find(ui, { type: 'Button', key: 'ticket-726' })
  expect(line?.text.startsWith('#726 ')).toBe(true)
  expect(walk(line).find(node => node.type === 'Text')?.props.size).toBe('footnote')
  await ui.unmount()
})

test('on the board the zoom sizes the cards too', async ($, on) => {
  staged(on, { mode: 'board', zoom: 125 })
  const ui = await $.ui.mount(PANE)
  expect((await cardOf(ui, 726))?.props.width).toBe(38)
  // The board scrolls with the pane: its areas move no window.
  expect((await ui.find({ type: 'Client', key: 'press-726' }))?.props.props).toEqual({ ticket: 726 })
  await ui.unmount()
})

test('once a click gave the chart the keys, + and - zoom and the arrows move the window', async ($, on) => {
  const engine = staged(on)
  const ui = await $.ui.mount(SMALL)
  await ui.key({ key: '=', ctrl: true, in: 'chart' })
  expect(engine.view().zoom).toBe(125)
  await ui.key({ key: '-', in: 'chart' })
  expect(engine.view().zoom).toBe(100)
  await ui.key({ key: 'right', in: 'chart' })
  expect(engine.view().pan).toEqual({ x: 4, y: 0 })
  // Drawn again from there, an arrow down moves on from where the window stands.
  const again = await remount($, ui, SMALL)
  await again.key({ key: 'down', in: 'chart' })
  expect(engine.view().pan).toEqual({ x: 4, y: 2 })
  await again.unmount()
})

test('another view or filter starts the window at the chart\'s corner again; the zoom stays', async ($, on) => {
  const engine = staged(on, { pan: { x: 5, y: 2 }, zoom: 75 })
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'hide-done' })
  expect([engine.view().pan, engine.view().zoom]).toEqual([{ x: 0, y: 0 }, 75])
  await ui.press({ key: 'mode-flow' })
  expect(engine.view().pan).toEqual({ x: 0, y: 0 })
  await ui.unmount()
})

test('a zoom keeps what was in the middle of the chart\'s window there', async ($, on) => {
  const engine = staged(on, { pan: { x: 20, y: 0 } })
  const ui = await $.ui.mount(SMALL)
  await ui.press({ key: 'zoom-in' })
  // The window is 58 columns: its middle was at 20 + 29 = 49, a block pitch of 32; at 125% the pitch is 40.
  expect(engine.view().pan.x).toBe(Math.round(((49 * 40) / 32 - 29) * 100) / 100)
  await ui.unmount()
})

test('the zoom left in one session is where the next one starts', async ($, on) => {
  const engine = staged(on, {}, { prefs: { mode: 'flow', hideDone: true, zoom: 125 } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(engine.view().zoom).toBe(125)
})

test('the chart\'s room is learnt from the wheel so that the pane stands its slack past its body each way', async ($, on) => {
  staged(on)
  const ui = await $.ui.mount(SMALL)
  expect((await windowOf(ui))?.props.height).toBe(12)
  // The desktop says the pane holds three rows more than its body and its slack.
  await wheel($, 1, { body: 20, content: 20 + 2 * SLACK + 3 })
  const again = await remount($, ui, SMALL)
  expect((await windowOf(again))?.props.height).toBe(9)
  // A pane that stands its slack teaches nothing more; one two short gives them back.
  await wheel($, 1, { body: 20, content: 20 + 2 * SLACK })
  await wheel($, 1, { body: 20, content: 20 + 2 * SLACK - 2 })
  const third = await remount($, again, SMALL)
  expect((await windowOf(third))?.props.height).toBe(11)
  await third.unmount()
})
