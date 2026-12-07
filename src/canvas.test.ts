import { expect } from 'claude-code/testing'

import { blockAt, boardTitleLines, boundsOf, cardHeight, clampPan, DEFAULT_ZOOM, KEEP, rescalePan, stepZoom, ZOOMS, zoomOf } from './canvas'
import { BLOCK } from './flow'
import { test } from './test-kit'

test('the zoom runs from 50% to 150% in steps of 25, 100% the default', () => {
  expect(ZOOMS.map(zoom => zoom.percent)).toEqual([50, 75, 100, 125, 150])
  expect(DEFAULT_ZOOM).toBe(100)
})

test('at 100% a block is the chart\'s own block: cards keep the size they had before the zoom', () => {
  expect(blockAt(zoomOf(100))).toEqual(BLOCK)
})

test('cards grow with the zoom, in width and in title lines, and the gaps stay', () => {
  const blocks = ZOOMS.map(blockAt)
  const widths = blocks.map(block => block.width)
  expect(widths).toEqual([...widths].sort((a, b) => a - b))
  expect(new Set(widths).size).toBe(ZOOMS.length)
  expect(ZOOMS.map(cardHeight)).toEqual([2, 3, 3, 4, 5])
  expect(blocks.every(block => block.gapX === BLOCK.gapX && block.gapY === BLOCK.gapY)).toBe(true)
})

test('zoomed out the words are smaller; from 100% they are the surface\'s own', () => {
  expect(ZOOMS.map(zoom => zoom.size)).toEqual(['footnote', 'footnote', 'body', 'body', 'body'])
})

test('a percentage the table does not know is read as 100%', () => {
  expect(zoomOf(110).percent).toBe(100)
  expect(zoomOf(Number.NaN).percent).toBe(100)
})

test('a step goes to the next level and stops at the ends; reset goes back to 100%', () => {
  expect(stepZoom(100, 'in')).toBe(125)
  expect(stepZoom(100, 'out')).toBe(75)
  expect(stepZoom(150, 'in')).toBe(150)
  expect(stepZoom(50, 'out')).toBe(50)
  expect(stepZoom(50, 'reset')).toBe(100)
  // From a percentage it does not know, a step starts at 100%.
  expect(stepZoom(110, 'in')).toBe(125)
})

test('the board shows a title line more than the chart, three at most, and a one-line card stays one line', () => {
  expect(ZOOMS.map(boardTitleLines)).toEqual([0, 2, 2, 3, 3])
})

test('the chart may be pushed anywhere, past the window\'s edges too, so long as ten columns and three rows of it stay in view', () => {
  expect(KEEP).toEqual({ columns: 10, rows: 3 })
  // Its right edge no nearer the window's left than 10 columns, its left edge no nearer the window's right.
  expect(boundsOf({ width: 100, height: 30 }, { columns: 60, rows: 40 })).toEqual({ minX: -50, maxX: 90, minY: -37, maxY: 27 })
  // A chart smaller than that stays whole in view.
  expect(boundsOf({ width: 6, height: 2 }, { columns: 60, rows: 40 })).toEqual({ minX: -54, maxX: 0, minY: -38, maxY: 0 })
  const bounds = { minX: -50, maxX: 90, minY: -37, maxY: 27 }
  expect(clampPan({ x: -60, y: 30 }, bounds)).toEqual({ x: -50, y: 27 })
  expect(clampPan({ x: 12.3456, y: -4 }, bounds)).toEqual({ x: 12.35, y: -4 })
})

test('a zoom keeps what was in the middle of the window there', () => {
  const room = { columns: 60, rows: 20 }
  // At 100% the window's middle is at column 50 + 30 = 80, so 80 / 32 = 2.5 block pitches in.
  const pan = rescalePan({ x: 50, y: 0 }, zoomOf(100), zoomOf(150), room)
  // At 150% a pitch is 48 columns: the middle stays at 2.5 pitches, 120, so the window starts at 90.
  expect(pan.x).toBe(90)
  // Back again, it comes home.
  expect(rescalePan(pan, zoomOf(150), zoomOf(100), room).x).toBe(50)
  // From the corner zoomed out, the chart closes in on the middle: the window starts before it.
  // The middle, 30 columns in, is 30 / 32 pitches; at 50% a pitch is 18: 16.875 columns, so the window starts 13.12 before (13.125, to a hundredth).
  expect(rescalePan({ x: 0, y: 0 }, zoomOf(100), zoomOf(50), room).x).toBe(-13.12)
})
