import { expect } from 'claude-code/testing'

import { test } from './test-kit'
import { epic723 } from './fixtures'
import { flowLines, foldChains, layoutFlow, linkPlace } from './flow'
import { reducedEdges, shownRows } from './graph'
import type { Place, Rect } from './flow'

const SMALL = { width: 5, height: 3, gapX: 1, gapY: 3 }

// Rectangles rounded to thousandths and put in reading order, to compare.
const tidy = (rects: Rect[]): Rect[] =>
  rects
    .map(rect => ({ left: round(rect.left), top: round(rect.top), width: round(rect.width), height: round(rect.height) }))
    .sort((a, b) => a.top - b.top || a.left - b.left || a.height - b.height)
const round = (n: number): number => Math.round(n * 1000) / 1000

test('a block sits straight under its only blocker', () => {
  const layout = layoutFlow([[1], [2]], [[1, 2]], SMALL)
  expect(layout.blocks).toEqual([
    { number: 1, col: 0, row: 0, height: 3 },
    { number: 2, col: 0, row: 6, height: 3 },
  ])
  expect(layout.segments).toEqual([{ from: 2, to: 2, top: 3, channel: 4, bottom: 5, link: [1, 2] }])
})

test('two blocks under one blocker share a channel', () => {
  const layout = layoutFlow([[1], [2, 3]], [[1, 2], [1, 3]], SMALL)
  expect(layout.blocks).toEqual([
    { number: 1, col: 3, row: 0, height: 3 },
    { number: 2, col: 0, row: 6, height: 3 },
    { number: 3, col: 6, row: 6, height: 3 },
  ])
})

test('blockers with different targets get channels of their own, so no line claims a link that is not there', () => {
  // 1 blocks 3 and 4, 2 blocks only 4: one shared channel would also read "2 blocks 3".
  const layout = layoutFlow([[1, 2], [3, 4]], [[1, 3], [1, 4], [2, 4]], SMALL)
  expect(layout.blocks).toEqual([
    { number: 1, col: 1, row: 0, height: 3 },
    { number: 2, col: 7, row: 0, height: 3 },
    { number: 3, col: 0, row: 7, height: 3 },
    { number: 4, col: 6, row: 7, height: 3 },
  ])
  expect(layout.segments).toEqual([
    { from: 3, to: 2, top: 3, channel: 4, bottom: 6, link: [1, 3] },
    { from: 3, to: 8, top: 3, channel: 4, bottom: 6, link: [1, 4] },
    { from: 9, to: 8, top: 3, channel: 5, bottom: 6, link: [2, 4] },
  ])
})

test('a block centred under a blocker that is not its own takes its line beside that blocker\'s', () => {
  // 1 and 3 block 5; 2 and 4 block 6. Block 5 sits right under 2, which does not block it.
  const layout = layoutFlow([[1, 2, 3, 4], [5, 6]], [[1, 5], [3, 5], [2, 6], [4, 6]], SMALL)
  // Block 5's centre is column 8, under blocker 2: its line comes in at column 7.
  expect(layout.segments).toEqual([
    { from: 2, to: 7, top: 3, channel: 4, bottom: 6, link: [1, 5] },
    { from: 14, to: 7, top: 3, channel: 4, bottom: 6, link: [3, 5] },
    { from: 8, to: 14, top: 3, channel: 5, bottom: 6, link: [2, 6] },
    { from: 20, to: 14, top: 3, channel: 5, bottom: 6, link: [4, 6] },
  ])
})

test('a link that skips a row passes beside the blocks of that row', () => {
  const layout = layoutFlow([[1, 2], [3], [4]], [[1, 3], [3, 4], [2, 4]], SMALL)
  expect(layout.passes.length).toBe(1)
  const pass = layout.passes[0] ?? { col: -1, row: -1 }
  const three = layout.blocks.find(block => block.number === 3)
  expect(pass.row).toBe(6)
  expect(pass.col < (three?.col ?? 0) || pass.col >= (three?.col ?? 0) + SMALL.width).toBe(true)
})

test('a link that skips a row runs straight down through it where its column is free there', () => {
  // 2 blocks 5 past row [3, 4]: its column, 11, is free in that row, so the pass takes it.
  const layout = layoutFlow([[1, 2], [3, 4], [5]], [[1, 3], [1, 4], [3, 5], [2, 5]], SMALL)
  expect(layout.blocks.find(block => block.number === 2)?.col).toBe(9)
  expect(layout.passes.map(pass => pass.col)).toEqual([11])
  const pieces = layout.segments.filter(segment => segment.link?.[0] === 2)
  // Out of 2 straight onto the pass, and on from the pass's column down to 5.
  expect(pieces.map(piece => piece.from)).toEqual([11, 11])
  expect(pieces[0]?.to).toBe(11)
})

test('a link whose column is taken in the row it skips passes beside the block there', () => {
  // 2's column, 9, falls inside block 5 of the row 2 → 4 skips.
  const layout = layoutFlow([[1, 2], [3, 5], [4]], [[1, 3], [3, 4], [2, 4], [2, 5]], SMALL)
  const five = layout.blocks.find(block => block.number === 5) ?? { col: -1 }
  expect(five.col <= 9 && 9 < five.col + SMALL.width).toBe(true)
  expect(layout.passes.map(pass => pass.col)).toEqual([12])
})

test('a card is three lines tall and two lines part the rows, unless the channels need more', () => {
  const straight = layoutFlow([[1], [2]], [[1, 2]])
  expect(straight.blocks.map(block => block.row)).toEqual([0, 5])
  // Three blockers of three blocks, each with a channel of its own: three channel lines and one on either side.
  const crossed = layoutFlow([[1, 2, 3], [4, 5, 6]], [[1, 4], [1, 5], [2, 5], [2, 6], [3, 4], [3, 6]])
  expect(crossed.blocks.filter(block => block.number > 3).map(block => block.row)).toEqual([8, 8, 8])
})

test('a row is as tall as its tallest block, and each line starts under its own blocker', () => {
  // Block 1 is five lines tall, block 2 three: the row is five, and 2's line starts two lines higher.
  const layout = layoutFlow([[1, 2], [3]], [[1, 3], [2, 3]], SMALL, new Map([[1, 5]]))
  expect(layout.blocks).toEqual([
    { number: 1, col: 0, row: 0, height: 5 },
    { number: 2, col: 6, row: 0, height: 3 },
    { number: 3, col: 3, row: 8, height: 3 },
  ])
  expect(layout.segments).toEqual([
    { from: 2, to: 5, top: 5, channel: 6, bottom: 7, link: [1, 3] },
    { from: 8, to: 5, top: 3, channel: 6, bottom: 7, link: [2, 3] },
  ])
  expect(layout.height).toBe(11)
  expect(tidy(flowLines(layout))).toEqual([
    { left: 8.425, top: 3, width: 0.15, height: 3.5 },
    { left: 2.425, top: 5, width: 0.15, height: 1.5 },
    { left: 2.425, top: 6.44, width: 6.15, height: 0.12 },
    { left: 5.425, top: 6.5, width: 0.15, height: 1.5 },
  ])
})

test('a link that skips a tall row passes through all of it', () => {
  const layout = layoutFlow([[1, 2], [3], [4]], [[1, 3], [3, 4], [2, 4]], SMALL, new Map([[3, 6]]))
  const pass = layout.passes[0] ?? { col: -1, row: -1, height: -1 }
  expect(pass.height).toBe(6)
  expect(tidy(flowLines(layout))).toContainEqual({ left: pass.col + 0.425, top: pass.row, width: 0.15, height: 6 })
  // Under that row, the pass's line starts where block 3's does: six lines down.
  expect(layout.segments.filter(segment => segment.top > pass.row).map(segment => segment.top)).toEqual([pass.row + 6, pass.row + 6])
})

test('a start block sits above the first row, centred over it, joined to each of its blocks', () => {
  const layout = layoutFlow([[1, 2]], [], SMALL, new Map(), { width: 9, height: 2 })
  // The row spans columns 0 to 10; the start, nine wide, centres on column 5.
  expect(layout.start).toEqual({ col: 1, row: 0, width: 9, height: 2 })
  // Under the start a gap with one channel, then the row.
  expect(layout.blocks).toEqual([
    { number: 1, col: 0, row: 5, height: 3 },
    { number: 2, col: 6, row: 5, height: 3 },
  ])
  // Its links are no ticket's: they have no link to light.
  expect(layout.segments).toEqual([
    { from: 5, to: 2, top: 2, channel: 3, bottom: 4, link: null },
    { from: 5, to: 8, top: 2, channel: 3, bottom: 4, link: null },
  ])
  expect([layout.width, layout.height]).toEqual([11, 8])
})

test('over a single block the start\'s line runs straight down', () => {
  const layout = layoutFlow([[1], [2]], [[1, 2]], SMALL, new Map(), { width: 9, height: 2 })
  const one = layout.blocks.find(block => block.number === 1) ?? { col: -1 }
  expect((layout.start?.col ?? 0) + 4).toBe(one.col + 2)
  expect(layout.segments.map(segment => [segment.from, segment.to, segment.link])).toEqual([
    [4, 4, null],
    [4, 4, [1, 2]],
  ])
})

test('the start\'s lines are neutral whatever is chosen', () => {
  const layout = layoutFlow([[1, 2]], [], SMALL, new Map(), { width: 9, height: 2 })
  expect(flowLines(layout, () => 'up').every(line => line.place === null)).toBe(true)
})

test('with no start given there is none', () => {
  expect(layoutFlow([[1], [2]], [[1, 2]], SMALL).start).toBe(null)
})

test('no rows, no chart', () => {
  expect(layoutFlow([], [])).toEqual({ start: null, blocks: [], passes: [], segments: [], width: 0, height: 0 })
})

test('a straight link is one thin line from the bottom of its blocker to the top of its block', () => {
  const layout = layoutFlow([[1], [2]], [[1, 2]], SMALL)
  expect(tidy(flowLines(layout))).toEqual([{ left: 2.425, top: 3, width: 0.15, height: 3 }])
})

test('a fork is a line down from the blocker, one along the channel and one down onto each block', () => {
  const layout = layoutFlow([[1], [2, 3]], [[1, 2], [1, 3]], SMALL)
  // Blocker 1 has its centre in column 5, blocks 2 and 3 in columns 2 and 8; the channel is line 4.
  expect(tidy(flowLines(layout))).toEqual([
    { left: 5.425, top: 3, width: 0.15, height: 1.5 },
    { left: 2.425, top: 4.44, width: 6.15, height: 0.12 },
    { left: 2.425, top: 4.5, width: 0.15, height: 1.5 },
    { left: 8.425, top: 4.5, width: 0.15, height: 1.5 },
  ])
})

test('a join is a line down from each blocker, one along the channel and one down onto the block', () => {
  const layout = layoutFlow([[1, 2], [3]], [[1, 3], [2, 3]], SMALL)
  expect(tidy(flowLines(layout))).toEqual([
    { left: 2.425, top: 3, width: 0.15, height: 1.5 },
    { left: 8.425, top: 3, width: 0.15, height: 1.5 },
    { left: 2.425, top: 4.44, width: 6.15, height: 0.12 },
    { left: 5.425, top: 4.5, width: 0.15, height: 1.5 },
  ])
})

test('a link that skips a row adds a line through that row', () => {
  const layout = layoutFlow([[1, 2], [3], [4]], [[1, 3], [3, 4], [2, 4]], SMALL)
  const pass = layout.passes[0] ?? { col: -1, row: -1 }
  expect(tidy(flowLines(layout))).toContainEqual({ left: pass.col + 0.425, top: pass.row, width: 0.15, height: SMALL.height })
})

test('every line is thin and inside the chart', () => {
  const layout = layoutFlow(
    [[726, 727, 728], [729, 730], [731]],
    [[726, 729], [726, 730], [728, 730], [727, 731], [729, 731], [730, 731]],
  )
  const lines = flowLines(layout)
  expect(lines.length > 0).toBe(true)
  expect(lines.every(line => line.width === 0.15 || line.height === 0.12)).toBe(true)
  expect(lines.every(line => line.left >= 0 && line.top >= 0 && line.left + line.width <= layout.width && line.top + line.height <= layout.height)).toBe(true)
})

test('a link into the chosen ticket, or between two it waits for, is up; out of it, or between two it holds, is down', () => {
  // 1 → 2 → 3 → 4 → 5, ticket 3 chosen; 6 → 4 is a link from outside the chain into it.
  const chain = { up: new Set([1, 2]), down: new Set([4, 5]) }
  const places = ([[1, 2], [2, 3], [3, 4], [4, 5], [6, 4], [2, 6]] as [number, number][]).map(link => linkPlace(link, 3, chain))
  expect(places).toEqual(['up', 'up', 'down', 'down', null, null])
})

test('with no ticket chosen no link has a place', () => {
  expect(linkPlace([1, 2], null, { up: new Set(), down: new Set() })).toBe(null)
})

// The lines of a layout, rounded, with each one's place.
const placed = (lines: (Rect & { place: Place | null })[]): (Rect & { place: Place | null })[] =>
  lines.map(line => ({ left: round(line.left), top: round(line.top), width: round(line.width), height: round(line.height), place: line.place }))

test('with no places given every line is neutral', () => {
  const layout = layoutFlow([[1], [2, 3]], [[1, 2], [1, 3]], SMALL)
  expect(flowLines(layout).every(line => line.place === null)).toBe(true)
})

test('a lit up link is a thicker line with its place', () => {
  const layout = layoutFlow([[1], [2]], [[1, 2]], SMALL)
  expect(placed(flowLines(layout, () => 'up'))).toEqual([{ left: 2.35, top: 3, width: 0.3, height: 3, place: 'up' }])
})

test('a lit down link out of a fork runs lit down, along the channel to its block only, and down onto it', () => {
  const layout = layoutFlow([[1], [2, 3]], [[1, 2], [1, 3]], SMALL)
  const lines = placed(flowLines(layout, link => (link[1] === 2 ? 'down' : null)))
  // The neutral link 1 → 3 first; the lit 1 → 2 on top, its channel line from column 2 to blocker 1's column 5.
  expect(lines).toEqual([
    { left: 5.425, top: 3, width: 0.15, height: 1.5, place: null },
    { left: 8.425, top: 4.5, width: 0.15, height: 1.5, place: null },
    { left: 5.425, top: 4.44, width: 3.15, height: 0.12, place: null },
    { left: 5.35, top: 3, width: 0.3, height: 1.5, place: 'down' },
    { left: 2.35, top: 4.5, width: 0.3, height: 1.5, place: 'down' },
    { left: 2.35, top: 4.38, width: 3.3, height: 0.24, place: 'down' },
  ])
})

test('a piece a lit and a neutral link share is two rectangles, the lit one last', () => {
  // 1 and 2 join into 3; only 1 → 3 is lit: the line down onto 3 is both.
  const layout = layoutFlow([[1, 2], [3]], [[1, 3], [2, 3]], SMALL)
  const lines = placed(flowLines(layout, link => (link[0] === 1 ? 'up' : null)))
  const intoThree = lines.filter(line => line.left + line.width / 2 === 5.5 && line.top === 4.5)
  expect(intoThree).toEqual([
    { left: 5.425, top: 4.5, width: 0.15, height: 1.5, place: null },
    { left: 5.35, top: 4.5, width: 0.3, height: 1.5, place: 'up' },
  ])
  expect(lines.slice(0, 3).every(line => line.place === null) && lines.slice(3).every(line => line.place === 'up')).toBe(true)
})

test('a link that skips a row lights its pass too', () => {
  const layout = layoutFlow([[1, 2], [3], [4]], [[1, 3], [3, 4], [2, 4]], SMALL)
  const pass = layout.passes[0] ?? { col: -1, row: -1, link: null }
  expect(pass.link).toEqual([2, 4])
  const lines = placed(flowLines(layout, link => (link[0] === 2 ? 'down' : null)))
  expect(lines).toContainEqual({ left: pass.col + 0.35, top: pass.row, width: 0.3, height: SMALL.height, place: 'down' })
})

test('no rows, no lines', () => {
  expect(flowLines(layoutFlow([], []))).toEqual([])
})

test('a plain chain of three folds into one group', () => {
  expect(foldChains([[1], [2], [3]], [[1, 2], [2, 3]])).toEqual({ groups: [[1, 2, 3]], links: [], rows: [[1]] })
})

test('at a fork the stem folds and the branches stay apart', () => {
  expect(foldChains([[1], [2], [3, 4]], [[1, 2], [2, 3], [2, 4]])).toEqual({
    groups: [[1, 2], [3], [4]],
    links: [[1, 3], [1, 4]],
    rows: [[1], [3, 4]],
  })
})

test('at a join the blockers stay apart and the rest of the chain folds', () => {
  expect(foldChains([[1, 2], [3], [4]], [[1, 3], [2, 3], [3, 4]])).toEqual({
    groups: [[1], [2], [3, 4]],
    links: [[1, 3], [2, 3]],
    rows: [[1, 2], [3]],
  })
})

test('a link that skips a ticket breaks the chain there, and the rows close up', () => {
  // 5 sits in the first row and blocks 3 past 2: 3 has two blockers, so only 1 and 2 fold.
  expect(foldChains([[1, 5], [2], [3]], [[1, 2], [2, 3], [5, 3]])).toEqual({
    groups: [[1, 2], [3], [5]],
    links: [[1, 3], [5, 3]],
    rows: [[1, 5], [3]],
  })
})

test('epic 723 with done hidden folds nothing: 726 holds two tickets and the others wait for more than one', () => {
  const rows = shownRows(epic723(), true)
  const edges = reducedEdges(epic723(), new Set(rows.flat()))
  expect(foldChains(rows, edges)).toEqual({ groups: rows.flat().sort((a, b) => a - b).map(n => [n]), links: edges, rows })
})

test('links up a row, within a row, twice over or to a ticket not shown take no part', () => {
  expect(foldChains([[1, 3], [2]], [[1, 2], [1, 2], [2, 1], [1, 3], [1, 9]])).toEqual({ groups: [[1, 2], [3]], links: [], rows: [[1, 3]] })
})

test('no rows, no groups', () => {
  expect(foldChains([], [])).toEqual({ groups: [], links: [], rows: [] })
})
