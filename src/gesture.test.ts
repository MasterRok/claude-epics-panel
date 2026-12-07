import type { ClientPointerEvent } from 'claude-code'
import { expect } from 'claude-code/testing'

import { AREA_IDLE, CHART_IDLE, chartStep, DRAG_START, keyStep, OUTSIDE, pointerStep, shownPan } from './gesture'
import type { AreaGesture, AreaPost, ChartContext, ChartGesture } from './gesture'
import { test } from './test-kit'

const down = (x: number, y: number): ClientPointerEvent => ({ type: 'down', button: 'left', x, y })
const held = (x: number, y: number): ClientPointerEvent => ({ type: 'move', button: 'left', x, y })
const up = (x: number, y: number): ClientPointerEvent => ({ type: 'up', button: 'left', x, y })

// A board card's area: the events in turn, and what it posts.
function onArea(events: ClientPointerEvent[]): { gesture: AreaGesture; posts: AreaPost[] } {
  let gesture = AREA_IDLE
  const posts: AreaPost[] = []
  for (const event of events) {
    const step = pointerStep(gesture, event, 728)
    gesture = step.gesture
    posts.push(...(step.post === undefined ? [] : [step.post]))
  }

  return { gesture, posts }
}

// A chart drawn with its window at (10, 4), free to move 50 cells either way,
// with ticket 726 in the cells from (0, 0) to (30, 3).
const CHART: ChartContext = {
  pan: { x: 10, y: 4 },
  bounds: { minX: -50, maxX: 50, minY: -50, maxY: 50 },
  ticketAt: point => (point.x >= 0 && point.x < 30 && point.y >= 0 && point.y < 3 ? 726 : undefined),
}

// The chart: the events in turn, each against the chart as then drawn; what it posts.
function onChart(events: [ClientPointerEvent, ChartContext?][], from: ChartGesture = CHART_IDLE): { gesture: ChartGesture; posts: AreaPost[] } {
  let gesture = from
  const posts: AreaPost[] = []
  for (const [event, chart] of events) {
    const step = chartStep(gesture, event, chart ?? CHART)
    gesture = step.gesture
    posts.push(...(step.post === undefined ? [] : [step.post]))
  }

  return { gesture, posts }
}

test('on a board card, a click, down and up in place, posts its ticket once, as the button comes up', () => {
  expect(onArea([down(3, 1)]).posts.some(post => post.ticket !== undefined)).toBe(false)
  expect(onArea([down(3, 1), up(3, 1)]).posts.flatMap(post => post.ticket ?? [])).toEqual([728])
})

test('on a board card, a wobble under half a cell is still a click, and a drag is none', () => {
  expect(DRAG_START).toBe(0.5)
  const wobble = onArea([down(3, 1), { type: 'move', button: 'left', x: 3, y: 1, fine: { x: 3.9, y: 1.5 } }, up(3, 1)])
  expect(wobble.posts.at(-1)?.ticket).toBe(728)
  const drag = onArea([down(5, 1), held(1, 1), up(1, 1)])
  expect(drag.posts.some(post => post.ticket !== undefined || post.pan !== undefined)).toBe(false)
})

test('the right button clicks nothing', () => {
  const { posts } = onArea([
    { type: 'down', button: 'right', x: 5, y: 1 },
    { type: 'up', button: 'right', x: 5, y: 1 },
  ])
  expect(posts.some(post => post.ticket !== undefined)).toBe(false)
})

test('an area says when the pointer comes over it and leaves, and whether it saw Shift held, once per change; Ctrl is no news', () => {
  const { posts } = onArea([
    { type: 'enter', x: 0, y: 0 },
    { type: 'move', x: 1, y: 0 },
    { type: 'move', x: 2, y: 0, ctrl: true },
    { type: 'move', x: 3, y: 1, shift: true },
    { type: 'move', x: 3, y: 2, shift: true },
    { type: 'leave', x: 3, y: 1 },
  ])
  expect(posts.map(post => [post.over, post.shift])).toEqual([
    [true, false],
    [true, true],
    [false, true],
  ])
})

test('the chart follows a drag by itself, against the pointer, and posts nothing of it until the button comes up', () => {
  const { gesture, posts } = onChart([[down(20, 10)], [held(14, 7)], [held(12, 6)]])
  expect(shownPan(gesture, CHART.pan)).toEqual({ x: 18, y: 8 })
  expect(posts.some(post => post.pan !== undefined)).toBe(false)
})

test('the button up posts where the drag left the window, and the chart stays there until it is drawn anew', () => {
  const dragged = onChart([[down(20, 10)], [held(14, 7)], [up(14, 7)]])
  expect(dragged.posts.at(-1)?.pan).toEqual({ x: 16, y: 7 })
  // Still drawn from (10, 4): what the drag left is shown.
  expect(shownPan(dragged.gesture, CHART.pan)).toEqual({ x: 16, y: 7 })
  // Drawn anew from where it was left, or from anywhere else: that is shown.
  expect(shownPan(dragged.gesture, { x: 16, y: 7 })).toEqual({ x: 16, y: 7 })
  expect(shownPan(dragged.gesture, { x: 0, y: 0 })).toEqual({ x: 0, y: 0 })
})

test('a drag keeps the chart within its bounds', () => {
  const { gesture } = onChart([[down(20, 10)], [held(-400, 400)]])
  expect(shownPan(gesture, CHART.pan)).toEqual({ x: 50, y: -50 })
})

test('a drag starts where the window is shown, a drag before included', () => {
  const first = onChart([[down(20, 10)], [held(14, 7)], [up(14, 7)]])
  // Not yet drawn anew: the second drag goes on from (16, 7).
  const second = onChart([[down(20, 10)], [held(18, 10)]], first.gesture)
  expect(shownPan(second.gesture, CHART.pan)).toEqual({ x: 18, y: 7 })
})

test('a click on the chart posts the ticket under the pointer, where the window has the chart', () => {
  // The window is at (10, 4): the region's (5, -3) is the chart's (15, 1), on 726.
  expect(onChart([[down(5, -3)], [up(5, -3)]]).posts.at(-1)?.ticket).toBe(726)
  // Off every card: nothing is chosen.
  expect(onChart([[down(5, 5)], [up(5, 5)]]).posts.some(post => post.ticket !== undefined)).toBe(false)
  // A drag is no click.
  expect(onChart([[down(5, -3)], [held(1, -3)], [up(1, -3)]]).posts.some(post => post.ticket !== undefined)).toBe(false)
})

test('after a drag a Button\'s press is not a click until the pointer moves again', () => {
  const dragged = onChart([[down(20, 10)], [held(14, 7)], [up(14, 7)]])
  expect(dragged.gesture.justDragged).toBe(true)
  expect(onChart([[{ type: 'move', x: 15, y: 7 }]], dragged.gesture).gesture.justDragged).toBe(false)
})

test('the chart says what the pointer is over and whether Shift is held, as an area does', () => {
  const { posts } = onChart([[{ type: 'enter', x: 0, y: 0 }], [{ type: 'move', x: 1, y: 0, shift: true }], [{ type: 'leave', x: 1, y: 0 }]])
  expect(posts.map(post => [post.over, post.shift])).toEqual([
    [true, false],
    [true, true],
    [false, true],
  ])
})

test('keys: + and = zoom in, - zooms out, 0 goes back, with Ctrl or without; the arrows move the window from where it is', () => {
  const zoomOf = (key: string, ctrl?: true) => keyStep(OUTSIDE, { key, ctrl }, CHART.pan)?.zoom
  expect([zoomOf('+'), zoomOf('=', true), zoomOf('-'), zoomOf('-', true), zoomOf('0', true)]).toEqual(['in', 'in', 'out', 'out', 'reset'])
  expect(['left', 'right', 'up', 'down'].map(key => keyStep(OUTSIDE, { key }, CHART.pan)?.pan)).toEqual([
    { x: 6, y: 4 },
    { x: 14, y: 4 },
    { x: 10, y: 2 },
    { x: 10, y: 6 },
  ])
  expect(keyStep(OUTSIDE, { key: 'a' }, CHART.pan)).toBeUndefined()
})
