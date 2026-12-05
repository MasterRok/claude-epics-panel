import { expect, mock } from 'claude-code/testing'

import { test } from '../test-kit'
import { BLOCK, flowLines, foldChains, layoutFlow, linkPlace } from '../flow'
import type { Place } from '../flow'
import { epic723, sessions723 } from '../fixtures'
import { reducedEdges, shownRows } from '../graph'
import type { Epic, Ticket } from '../model'
import { buildPanel, chainOf } from '../panel-model'
import { cardOf, holds, nodes, PANE, stage, textOf, walk } from '../stage'

const SHOP = 'acme/shop'
const seeded = () => ({ epics: [epic723()], sessions: sessions723(), repoOfCwd: { '/w/shop': SHOP }, githubAt: 0 })
const button = async (ui: any, key: string): Promise<string | undefined> => (await ui.find({ type: 'Button', key }))?.text
const hasText = async (ui: any, text: string): Promise<boolean> =>
  (await ui.findAll({ type: 'Text' })).some((found: any) => found.text === text)

const START_723 = '#723 Уведомления о заказах · ✓ 2/8'
// The chart of epic 723 with done hidden, as the view lays it out: nothing in
// it folds. The start block is as wide as its line, plus a cell of border and
// one of padding either side, and two lines tall: its line and the border.
const START_WIDTH = [...START_723].length + 4
const layout723 = () => {
  const rows = shownRows(epic723(), true)

  return layoutFlow(rows, reducedEdges(epic723(), new Set(rows.flat())), BLOCK, new Map(), { width: START_WIDTH, height: 2 })
}
const COLOR: Record<Place, string> = { up: 'warning', down: 'suggestion' }
// The lines of epic 723's chart with `chosen` chosen, as the view should draw them.
const lines723 = (chosen: number | null) => {
  const epic = buildPanel({ epics: [epic723()], sessions: sessions723(), stored: [], repoOfCwd: { '/w/shop': SHOP } }).projects[0]?.epics[0]
  const chain = epic === undefined ? { up: new Set<number>(), down: new Set<number>() } : chainOf(epic, chosen)

  return flowLines(layout723(), link => linkPlace(link, chosen, chain)).map(line => ({
    left: line.left,
    top: line.top,
    width: line.width,
    height: line.height,
    color: line.place === null ? 'inactive' : COLOR[line.place],
  }))
}
// The lines as drawn: the absolutely placed Boxes with nothing in them, in drawing order.
const drawnLines = async (ui: any) =>
  (await ui.findAll({ type: 'Box' }))
    .filter((box: any) => box.props.position === 'absolute' && walk(box).length === 1)
    .map((box: any) => ({ left: box.props.left, top: box.props.top, width: box.props.width, height: box.props.height, color: box.props.backgroundColor }))

// An epic whose chart starts with a single chain, 30 → 31 → 32 → 33, that forks into 34 and 35.
// 30 is closed, so with done shown the chain reads done, ready, blocked, blocked.
const chainEpic = (): Epic => {
  const ticket = (number: number, title: string, blockedBy: number[]): Ticket => ({
    number,
    title,
    isOpen: number !== 30,
    labels: [],
    blockers: blockedBy.map(blocker => ({ repo: SHOP, number: blocker, isOpen: blocker !== 30 })),
  })

  return {
    repo: SHOP,
    number: 29,
    title: 'Установщик',
    labels: [],
    tickets: [
      ticket(30, 'Собрать образ', []),
      ticket(31, 'Установить агент на хосте и проверить службу', [30]),
      ticket(32, 'Второй шаг', [31]),
      ticket(33, 'Третий шаг', [32]),
      ticket(34, 'Ветка А', [33]),
      ticket(35, 'Ветка Б', [33]),
    ],
  }
}
const chained = () => ({ epics: [chainEpic()], sessions: [], repoOfCwd: { '/w/shop': SHOP }, githubAt: 0 })
// The cards as placed in the chart: the first ticket number in each, where it sits and how tall it is.
const placedCards = async (ui: any): Promise<{ number: number; col: number; row: number; height: number }[]> =>
  (await ui.findAll({ type: 'Box' }))
    .filter((box: any) => box.props.position === 'absolute' && walk(box).some(node => node.type === 'Button'))
    .map((box: any) => ({ number: Number(/#(\d+)/.exec(box.text)?.[1]), col: box.props.left, row: box.props.top, height: box.props.height }))
const chartOf = async (ui: any): Promise<any> => (await ui.findAll({ type: 'Box' })).find((box: any) => box.props.overflowX === 'scroll')
const firstText = (node: any): any => walk(node).slice(1).find(one => one.type === 'Text')

test('the chart grows from a start block: the epic and what is done of it, bold on a rounded pill above the first row', async ($, on) => {
  stage(on, { loaded: seeded() })
  const ui = await $.ui.mount(PANE)
  const chart = await chartOf(ui)
  const label = firstText(chart)
  expect([textOf(label), label?.props.bold]).toEqual([START_723, true])
  const pill = walk(chart).find(node => node.type === 'Box' && node.props.borderStyle === 'round' && walk(node).includes(label))
  expect([pill?.props.backgroundColor, pill?.props.width, pill?.props.height]).toEqual(['inverseText', START_WIDTH, 2])
  const placed = walk(chart).find(node => node.type === 'Box' && node.props.position === 'absolute' && walk(node).includes(label))
  expect(placed?.props).toMatchObject({ left: layout723().start?.col, top: 0, width: START_WIDTH, height: 2 })
  // It is no ticket: nothing in it can be pressed.
  expect(walk(placed).some(node => node.type === 'Button')).toBe(false)
  await ui.unmount()
})

test('the start block is joined by neutral lines to each block of the first row', async ($, on) => {
  stage(on, { loaded: seeded(), view: { ticket: 726 } })
  const ui = await $.ui.mount(PANE)
  const layout = layout723()
  const fromStart = layout.segments.filter(segment => segment.link === null)
  // 726, 727 and 728 run now.
  expect(fromStart.length).toBe(3)
  expect(fromStart.every(segment => segment.top === 2)).toBe(true)
  const startLines = (await drawnLines(ui)).filter((line: any) => line.top < (layout.blocks[0]?.row ?? 0))
  expect(startLines.length > 0 && startLines.every((line: any) => line.color === 'inactive')).toBe(true)
  await ui.unmount()
})

test('the start block is there beside the chat too', async ($, on) => {
  stage(on, { loaded: seeded() })
  const ui = await $.ui.mount({ ...PANE, props: { ...PANE.props, placement: 'dock', bodyColumns: 120 } })
  expect(await hasText(ui, START_723)).toBe(true)
  await ui.unmount()
})

test('with done hidden, the first row is what can run now', async ($, on) => {
  stage(on, { loaded: seeded() })
  const ui = await $.ui.mount(PANE)
  const found = await Promise.all([726, 727, 728, 724].map(async n => (await button(ui, `ticket-${n}`)) !== undefined))
  expect(found).toEqual([true, true, true, false])
  await ui.unmount()
})

test('with done shown, closed tickets are blocks too', async ($, on) => {
  stage(on, { loaded: seeded(), view: { hideDone: false } })
  const ui = await $.ui.mount(PANE)
  expect(await button(ui, 'ticket-724')).toBe('#724 ✓ сделано')
  await ui.unmount()
})

test('lines are thin Boxes, with no monospaced grid and no character art', async ($, on) => {
  stage(on, { loaded: seeded() })
  const ui = await $.ui.mount(PANE)
  expect((await ui.findAll({ type: 'Box' })).some((box: any) => box.props.mono === true)).toBe(false)
  expect(await ui.findAll({ type: 'Text', text: /^[ │─┌┐└┘├┤┬┴┼]+$/ })).toEqual([])
  // With no ticket chosen every line is neutral.
  const lines = await drawnLines(ui)
  expect(lines).toEqual(lines723(null))
  expect(lines.every((line: any) => line.color === 'inactive')).toBe(true)
  await ui.unmount()
})

test('choosing a ticket lights the links of its chain: what it waits for in warning, what it holds in suggestion, over the neutral ones', async ($, on) => {
  stage(on, { loaded: seeded(), view: { ticket: 729 } })
  const ui = await $.ui.mount(PANE)
  const lines = await drawnLines(ui)
  expect(lines).toEqual(lines723(729))
  const colors = lines.map((line: any) => line.color)
  // 729 waits for 726 and holds 731.
  expect(['warning', 'suggestion'].every(color => colors.includes(color))).toBe(true)
  expect(colors.lastIndexOf('inactive') < colors.findIndex((color: string) => color !== 'inactive')).toBe(true)
  await ui.unmount()
})

test('in a folded chart a link between two groups takes the place of the link between tickets it stands for', async ($, on) => {
  // 34 chosen: it waits for 33, the last ticket of the folded card 30–33.
  stage(on, { loaded: chained(), view: { hideDone: false, ticket: 34 } })
  const ui = await $.ui.mount(PANE)
  const colors = (await drawnLines(ui)).map((line: any) => line.color)
  expect(colors.includes('warning')).toBe(true)
  expect(colors.includes('suggestion')).toBe(false)
  await ui.unmount()
})

test('cards sit where the layout puts them, one block in size, in a chart that scrolls sideways', async ($, on) => {
  stage(on, { loaded: seeded() })
  const ui = await $.ui.mount(PANE)
  const layout = layout723()
  const chart = await chartOf(ui)
  // The start two lines tall, a gap of three lines (one channel), three rows of blocks three lines tall,
  // a gap of five lines (three channels) and one of three (one channel), then the scrollbar's row.
  expect([chart?.props.position, chart?.props.width, chart?.props.height]).toEqual(['relative', layout.width, 23])
  expect(await placedCards(ui)).toEqual(layout.blocks)
  // A single card is three cells tall: a status line, a title line and the border.
  expect(BLOCK.height).toBe(3)
  expect(layout.blocks.every(block => block.height === BLOCK.height)).toBe(true)
  expect((await cardOf(ui, 726))?.props.height).toBe(3)
  await ui.unmount()
})

test('the chart keeps a free row under its lowest card, where the sideways scrollbar draws without covering it', async ($, on) => {
  stage(on, { loaded: seeded() })
  const ui = await $.ui.mount(PANE)
  const layout = layout723()
  const chart = await chartOf(ui)
  const lowest = Math.max(...layout.blocks.map(block => block.row + block.height))
  expect(lowest).toBe(layout.height)
  expect(chart?.props.height).toBe(layout.height + 1)
  await ui.unmount()
})

test('pressing a block chooses the ticket', async ($, on) => {
  // A press reads the clock: the same click may be heard twice.
  mock.clock(on)
  const staged = stage(on, { loaded: seeded() })
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'ticket-730' })
  expect(staged.view().ticket).toBe(730)
  await ui.unmount()
})

test('the chain is marked as on the board', async ($, on) => {
  stage(on, { loaded: seeded(), view: { ticket: 729 } })
  const ui = await $.ui.mount(PANE)
  const starts = await Promise.all([726, 731, 729, 728].map(async n => ((await button(ui, `ticket-${n}`)) ?? '').slice(0, 1)))
  expect(starts).toEqual(['↑', '↓', '▸', '#'])
  await ui.unmount()
})

test('an epic with nothing left says so', async ($, on) => {
  const closed = epic723()
  for (const ticket of closed.tickets) {
    ticket.isOpen = false
  }
  stage(on, { loaded: { ...seeded(), epics: [closed] } })
  const ui = await $.ui.mount(PANE)
  expect(await hasText(ui, 'Все тикеты сделаны — эпик можно закрывать.')).toBe(true)
  await ui.unmount()
})

test('a single chain is one card with a line per ticket: number, mark in its colour, title cut to the line', async ($, on) => {
  stage(on, { loaded: chained(), view: { hideDone: false } })
  const ui = await $.ui.mount(PANE)
  const card = await cardOf(ui, 30)
  expect([30, 31, 32, 33, 34].map(n => holds(card, `ticket-${n}`))).toEqual([true, true, true, true, false])
  const lines = await Promise.all([30, 31, 32, 33].map(async n => (await button(ui, `ticket-${n}`)) ?? ''))
  expect(lines).toEqual(['#30 ✓ Собрать образ', '#31 ○ Установить агент н…', '#32 ⊘ Второй шаг', '#33 ⊘ Третий шаг'])
  const marks = walk(card).filter(node => node.type === 'Text' && ['✓', '⊘'].includes(textOf(node)))
  expect(marks.map(mark => [textOf(mark), mark.props.color, mark.props.dimColor])).toEqual([
    ['✓', 'success', false],
    ['⊘', undefined, true],
    ['⊘', undefined, true],
  ])
  expect(card?.props.borderColor).toBe('inactive')
  await ui.unmount()
})

test('a chain card is as tall as its lines and the frame, with its stripe coloured line by line', async ($, on) => {
  stage(on, { loaded: chained(), view: { hideDone: false } })
  const ui = await $.ui.mount(PANE)
  const card = await cardOf(ui, 30)
  const stripes = walk(card).filter(node => node.type === 'Box' && node.props.width === 0.4)
  expect(stripes.map(stripe => [stripe.props.backgroundColor, stripe.props.height])).toEqual([
    ['success', 1],
    ['planMode', 1],
    ['inactive', 1],
    ['inactive', 1],
  ])
  expect(card?.props.height).toBe(5)
  // The start, a straight line down, the chain, a gap with one channel, then the two branches as cards of their own.
  const rows = [[30], [34, 35]]
  const start = { width: [...'#29 Установщик · ✓ 1/6'].length + 4, height: 2 }
  const layout = layoutFlow(rows, [[30, 34], [30, 35]], BLOCK, new Map([[30, 5]]), start)
  expect(await placedCards(ui)).toEqual(layout.blocks)
  expect(layout.blocks.map(block => [block.number, block.row, block.height])).toEqual([[30, 4, 5], [34, 12, 3], [35, 12, 3]])
  // The lowest cards end on line 15, the scrollbar's row is under them.
  expect((await chartOf(ui))?.props.height).toBe(16)
  await ui.unmount()
})

test('each line of a folded chain is a press target across the card', async ($, on) => {
  stage(on, { loaded: chained(), view: { hideDone: false } })
  const ui = await $.ui.mount(PANE)
  const card = await cardOf(ui, 30)
  // The Box right around each line's Button lays it out as a column, so the Button stretches across.
  const around = [30, 31, 32, 33].map(n => walk(card).find(node => node.type === 'Box' && (node.children ?? []).some((child: any) => child?.props?.key === `ticket-${n}`)))
  expect(around.map(box => [box?.props.flexDirection, box?.props.alignItems, box?.props.flexGrow])).toEqual(Array(4).fill(['column', 'stretch', 1]))
  await ui.unmount()
})

test('every ticket of a folded chain can still be pressed', async ($, on) => {
  // A press reads the clock: the same click may be heard twice.
  mock.clock(on)
  const staged = stage(on, { loaded: chained(), view: { hideDone: false } })
  const ui = await $.ui.mount(PANE)
  const chosen: (number | null)[] = []
  for (const n of [30, 31, 32, 33]) {
    await ui.press({ key: `ticket-${n}` })
    chosen.push(staged.view().ticket)
  }
  expect(chosen).toEqual([30, 31, 32, 33])
  await ui.unmount()
})

test('in a folded chain the chain marks, the chosen ticket and the floating card work per ticket', async ($, on) => {
  stage(on, { loaded: chained(), view: { hideDone: false, ticket: 32 } })
  const ui = await $.ui.mount(PANE)
  const starts = await Promise.all([30, 31, 32, 33, 34].map(async n => ((await button(ui, `ticket-${n}`)) ?? '').slice(0, 1)))
  // 30 is closed: the chain runs through open tickets only, as everywhere.
  expect(starts).toEqual(['#', '↑', '▸', '↓', '↓'])
  // The mark takes room from the title: a line holds 25 characters.
  expect(await button(ui, 'ticket-31')).toBe('↑ #31 ○ Установить агент…')
  const card = await cardOf(ui, 32)
  expect(card?.props.borderColor).toBe('text')
  expect(walk(card).find(node => node.type === 'Text' && textOf(node) === '#32')?.props.bold).toBe(true)
  expect(await hasText(ui, '#32 Второй шаг')).toBe(true)
  await ui.unmount()
})

test('a folded chain the chosen ticket waits for takes the chain\'s colour on its border', async ($, on) => {
  // 34 waits for 31, 32 and 33, all in the folded card.
  stage(on, { loaded: chained(), view: { hideDone: false, ticket: 34 } })
  const ui = await $.ui.mount(PANE)
  expect((await cardOf(ui, 30))?.props.borderColor).toBe('warning')
  await ui.unmount()
})

test('the wave board keeps one card per ticket', async ($, on) => {
  stage(on, { loaded: chained(), view: { hideDone: false, mode: 'board' } })
  const ui = await $.ui.mount(PANE)
  const card = await cardOf(ui, 31)
  expect([30, 31, 32].map(n => holds(card, `ticket-${n}`))).toEqual([false, true, false])
  await ui.unmount()
})

test('in a folded chain a left press on a line\'s area chooses that line\'s ticket', async ($, on) => {
  const staged = stage(on, { loaded: chained(), view: { hideDone: false } })
  mock.clock(on)
  const ui = await $.ui.mount(PANE)
  const chosen: (number | null)[] = []
  for (const n of [30, 31, 32, 33]) {
    await ui.pointer({ type: 'down', button: 'left', x: 25, y: 0, in: `press-${n}` })
    chosen.push(staged.view().ticket)
  }
  expect(chosen).toEqual([30, 31, 32, 33])
  await ui.unmount()
})

test('the area of a chain card\'s line lies over that line alone, after what it holds', async ($, on) => {
  stage(on, { loaded: chained(), view: { hideDone: false } })
  const ui = await $.ui.mount(PANE)
  const card = await cardOf(ui, 30)
  const lines = walk(card).filter(node => node.type === 'Box' && node.props.position === 'relative')
  const drawn = lines.map(line => {
    const area = nodes(line).at(-1)
    const client = walk(area).find(node => node.type === 'Client')

    return [line.props.height, area?.props.position, client?.props.key, walk(line).filter(node => node.type === 'Button').map(node => node.props.key)]
  })
  expect(drawn).toEqual([30, 31, 32, 33].map(n => [1, 'absolute', `press-${n}`, [`ticket-${n}`]]))
  await ui.unmount()
})
