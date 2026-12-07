// The flowchart as a canvas: a window over the chart that the person moves by
// dragging, the wheel or the arrow keys, and a zoom that sizes the cards. The
// surface counts in cells and cannot scale what it draws, so a zoom level is a
// card size and a level of detail: zoomed out a card is a narrow line, zoomed
// in it is wider and shows more of its title.
import type { BlockSize } from './flow'

export type Point = { x: number; y: number }

// How far the window may move from the chart's top left corner, either way:
// as on a canvas in Figma the chart may be pushed anywhere, the window past
// its edges too, so long as some of it stays in view (KEEP).
export type Bounds = { minX: number; maxX: number; minY: number; maxY: number }

// How much of the chart, in cells, stays in the window however far it is pushed.
export const KEEP = { columns: 10, rows: 3 }

// The room the window takes, in cells.
export type Room = { columns: number; rows: number }

// A zoom level: its percentage, the card's width in cells, how many lines
// of title it shows (none: the card is one line, the title after the
// status mark) and the text size its words take.
export type Zoom = { percent: number; width: number; titleLines: 0 | 1 | 2 | 3; size: 'footnote' | 'body' }

export const ZOOMS: readonly Zoom[] = [
  { percent: 50, width: 16, titleLines: 0, size: 'footnote' },
  { percent: 75, width: 23, titleLines: 1, size: 'footnote' },
  { percent: 100, width: 30, titleLines: 1, size: 'body' },
  { percent: 125, width: 38, titleLines: 2, size: 'body' },
  { percent: 150, width: 46, titleLines: 3, size: 'body' },
]

export const DEFAULT_ZOOM = 100

// What a card needs around its lines, in cells: the border, which the
// desktop draws thinner than a cell.
export const CARD_FRAME = 1

// The gaps between blocks of the chart, the same at every zoom: the lines run in them.
const GAP = { x: 2, y: 2 }

export type ZoomStep = 'in' | 'out' | 'reset'

// The level of a stored percentage: an unknown one is read as the default.
export function zoomOf(percent: number): Zoom {
  return ZOOMS.find(zoom => zoom.percent === percent) ?? (ZOOMS.find(zoom => zoom.percent === DEFAULT_ZOOM) as Zoom)
}

// The percentage one step in, one out, or back to the default; the ends stay.
export function stepZoom(percent: number, step: ZoomStep): number {
  if (step === 'reset') {
    return DEFAULT_ZOOM
  }
  const index = ZOOMS.indexOf(zoomOf(percent))
  const next = ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, index + (step === 'in' ? 1 : -1)))]

  return next?.percent ?? DEFAULT_ZOOM
}

// How tall a single ticket's card is at a zoom: the status line, the title's
// lines and the frame. With no title line the title shares the status line.
export function cardHeight(zoom: Zoom): number {
  return 1 + zoom.titleLines + CARD_FRAME
}

// The size of a block of the chart at a zoom.
export function blockAt(zoom: Zoom): BlockSize {
  return { width: zoom.width, height: cardHeight(zoom), gapX: GAP.x, gapY: GAP.y }
}

// How many title lines a card of the wave board shows at a zoom: one more
// than in the chart, three at most; a one-line card stays one line.
export function boardTitleLines(zoom: Zoom): 0 | 1 | 2 | 3 {
  return zoom.titleLines === 0 ? 0 : (Math.min(3, zoom.titleLines + 1) as 1 | 2 | 3)
}

// The chart keeps KEEP in view, or all of itself when it is smaller: its far
// edge may come no nearer the window's near edge, nor its near edge nearer
// the window's far edge.
export function boundsOf(content: { width: number; height: number }, room: Room): Bounds {
  const keepX = Math.min(KEEP.columns, content.width, room.columns)
  const keepY = Math.min(KEEP.rows, content.height, room.rows)

  return { minX: keepX - room.columns, maxX: content.width - keepX, minY: keepY - room.rows, maxY: content.height - keepY }
}

// A cell's hundredth is as fine as the surface places anything.
function fine(value: number): number {
  return Math.round(value * 100) / 100
}

// Keeps some of the chart in the window (`boundsOf`).
export function clampPan(pan: Point, bounds: Bounds): Point {
  return { x: fine(Math.min(bounds.maxX, Math.max(bounds.minX, pan.x))), y: fine(Math.min(bounds.maxY, Math.max(bounds.minY, pan.y))) }
}

// Where the window goes when the zoom changes, so what was at its middle
// stays there: the chart grows or shrinks by its blocks' pitch, gaps
// included. The bounds of the new zoom clamp it once it is drawn.
export function rescalePan(pan: Point, from: Zoom, to: Zoom, room: Room): Point {
  const scale = (old: number, now: number, gap: number) => (now + gap) / (old + gap)
  const along = (at: number, half: number, factor: number) => fine((at + half) * factor - half)

  return {
    x: along(pan.x, room.columns / 2, scale(from.width, to.width, GAP.x)),
    y: along(pan.y, room.rows / 2, scale(cardHeight(from), cardHeight(to), GAP.y)),
  }
}
