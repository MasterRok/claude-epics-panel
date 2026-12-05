// The flowchart of an epic: where each block sits, in cells, and the lines
// between them, as thin rectangles (`flowLines`).
import type { Chain } from './panel-model'

export type BlockSize = { width: number; height: number; gapX: number; gapY: number }

// A block is a ticket card: a status line and a line of title inside a border
// the desktop draws thinner than a cell. A gap grows with its channels.
export const BLOCK: BlockSize = { width: 30, height: 3, gapX: 2, gapY: 2 }

// A rectangle in cells, whole or part: columns from the left, lines from the top.
export type Rect = { left: number; top: number; width: number; height: number }

// How thick a line is: a share of a column for a vertical one, of a line
// for a horizontal one. A lit line is thicker.
const THICKNESS = { neutral: { width: 0.15, height: 0.12 }, lit: { width: 0.3, height: 0.24 } }

// Where a link stands in the chain of the chosen ticket: `up` among what it
// waits for, `down` among what it holds.
export type Place = 'up' | 'down'

// A line of the chart: a thin rectangle and the place of its link, `null`
// for a link outside the chosen ticket's chain.
export type Line = Rect & { place: Place | null }

// The place of the link `from → to`: `up` when it runs between two tickets
// the chosen one waits for, or from one of them into the chosen one; `down`
// when it runs out of the chosen one, or between two tickets it holds.
export function linkPlace([from, to]: [number, number], chosen: number | null, chain: Chain): Place | null {
  if (chosen === null) {
    return null
  }
  if (chain.up.has(from) && (to === chosen || chain.up.has(to))) {
    return 'up'
  }

  return (from === chosen || chain.down.has(from)) && chain.down.has(to) ? 'down' : null
}

// The chart after folding: each group is a run of tickets, top to bottom, drawn
// as one block and named by its first ticket; `links` and `rows` name groups.
export type Folded = { groups: number[][]; links: [number, number][]; rows: number[][] }

// Folds each single chain into one group. Two tickets fold when the lower one
// has the upper one as its only blocker and the upper one has the lower one
// as its only dependant; a fork or a join ends the run. Only links that go
// down the given rows count. Groups take rows by the longest path to them,
// so the chart closes up where a chain folded.
export function foldChains(rows: number[][], edges: [number, number][]): Folded {
  const rowOf = new Map(rows.flatMap((row, index) => row.map(number => [number, index] as const)))
  const seen = new Set<string>()
  const links = edges.filter(([from, to]) => {
    const [upper, lower] = [rowOf.get(from), rowOf.get(to)]
    const key = `${from},${to}`
    if (upper === undefined || lower === undefined || lower <= upper || seen.has(key)) {
      return false
    }
    seen.add(key)

    return true
  })
  const count = (pick: (link: [number, number]) => number): Map<number, number> => {
    const counts = new Map<number, number>()
    for (const link of links) {
      counts.set(pick(link), (counts.get(pick(link)) ?? 0) + 1)
    }

    return counts
  }
  const blockers = count(([, to]) => to)
  const dependants = count(([from]) => from)
  const nextOf = new Map<number, number>()
  for (const [from, to] of links) {
    if (blockers.get(to) === 1 && dependants.get(from) === 1) {
      nextOf.set(from, to)
    }
  }
  const folded = new Set(nextOf.values())
  const groups: number[][] = []
  const groupOf = new Map<number, number>()
  for (const first of [...rowOf.keys()].filter(number => !folded.has(number)).sort((a, b) => a - b)) {
    const group = [first]
    for (let next = nextOf.get(first); next !== undefined; next = nextOf.get(next)) {
      group.push(next)
    }
    for (const number of group) {
      groupOf.set(number, first)
    }
    groups.push(group)
  }
  const groupLinks = links
    .filter(([from, to]) => nextOf.get(from) !== to)
    .map(([from, to]): [number, number] => [groupOf.get(from) as number, groupOf.get(to) as number])
    .sort((a, b) => a[1] - b[1] || a[0] - b[0])
  // A link leaves a group from its last ticket and enters one at its first, a
  // row further down, so groups taken by their first ticket's row come after
  // every group that links to them.
  const groupRow = new Map<number, number>()
  for (const group of [...groups].sort((a, b) => (rowOf.get(a[0] as number) as number) - (rowOf.get(b[0] as number) as number))) {
    const id = group[0] as number
    const above = groupLinks.filter(([, to]) => to === id).map(([from]) => (groupRow.get(from) as number) + 1)
    groupRow.set(id, Math.max(0, ...above))
  }
  const groupRows: number[][] = []
  for (const [id, row] of [...groupRow].sort((a, b) => a[0] - b[0])) {
    groupRows[row] = [...(groupRows[row] ?? []), id]
  }

  return { groups, links: groupLinks, rows: groupRows }
}

export type FlowLayout = {
  // The start block the chart grows from, above the first row, if one was asked for.
  start: { col: number; row: number; width: number; height: number } | null
  // `col` and `row` are the top-left cell of a block, `height` its lines.
  blocks: { number: number; col: number; row: number; height: number }[]
  // Where a link that skips a row crosses that row: one cell wide, `row` its
  // top line, as tall as the row; `link` the link it is part of.
  passes: { col: number; row: number; height: number; link: [number, number] }[]
  // A piece of a link between two neighbouring rows, in lines and columns:
  // down the column `from` from line `top`, under its blocker, to line
  // `channel`, sideways along `channel`, then down the column `to` to line
  // `bottom`; `link` the link it is part of, `null` for a line from the start.
  segments: { from: number; to: number; top: number; channel: number; bottom: number; link: [number, number] | null }[]
  width: number
  height: number
}

type Item = { id: string; number?: number; link?: [number, number]; rowIndex: number; width: number; height: number; left: number; parents: Item[] }

// A link through the rows: its blocker, a pass point per row it skips, its
// block; `link` is `null` for a line from the start block.
type LinkPath = { link: [number, number] | null; items: Item[] }

function centre(item: Item): number {
  return item.left + Math.floor(item.width / 2)
}

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

// Rows come in as given. A block wants its centre under the mean centre of
// what links to it; a row is packed left to right and then shifted so that
// its blocks sit, as a group, under what they wanted. A block is
// `size.height` tall unless `heights` says otherwise; blocks sit at the top
// of their row, and a row is as tall as its tallest block. A `start` block,
// when given, is a row of its own above the first, linked to each of its
// blocks, so that row sits centred under it.
export function layoutFlow(
  rows: number[][],
  edges: [number, number][],
  size: BlockSize = BLOCK,
  heights: ReadonlyMap<number, number> = new Map(),
  start?: { width: number; height: number },
): FlowLayout {
  const startItem: Item | undefined = start === undefined || rows.length === 0 ? undefined : { id: 's', rowIndex: 0, width: start.width, height: start.height, left: 0, parents: [] }
  const first = startItem === undefined ? 0 : 1
  const items: Item[][] = [
    ...(startItem === undefined ? [] : [[startItem]]),
    ...rows.map((row, index) =>
      row.map(number => ({ id: `b${number}`, number, rowIndex: index + first, width: size.width, height: heights.get(number) ?? size.height, left: 0, parents: [] })),
    ),
  ]
  const rowHeights = items.map(row => (row.length === 0 ? size.height : Math.max(...row.map(item => item.height))))
  const blockOf = new Map(items.flat().flatMap(item => (item.number === undefined ? [] : [[item.number, item] as const])))
  const chains: LinkPath[] = []
  if (startItem !== undefined) {
    for (const block of items[first] ?? []) {
      block.parents.push(startItem)
      chains.push({ link: null, items: [startItem, block] })
    }
  }
  edges.forEach(([from, to], index) => {
    const source = blockOf.get(from)
    const target = blockOf.get(to)
    if (source === undefined || target === undefined || target.rowIndex <= source.rowIndex) {
      return
    }
    // One pass point in every row the link skips.
    const chain = [source]
    for (let rowIndex = source.rowIndex + 1; rowIndex < target.rowIndex; rowIndex += 1) {
      const pass: Item = { id: `p${index}-${rowIndex}`, link: [from, to], rowIndex, width: 1, height: rowHeights[rowIndex] ?? size.height, left: 0, parents: [] }
      items[rowIndex]?.push(pass)
      chain.push(pass)
    }
    chain.push(target)
    let before = source
    for (const item of chain.slice(1)) {
      item.parents.push(before)
      before = item
    }
    chains.push({ link: [from, to], items: chain })
  })
  items.forEach((row, rowIndex) => {
    const wanted = new Map<Item, number>()
    row.forEach((item, index) => {
      const fallback = index * (size.width + size.gapX) + Math.floor(item.width / 2)
      wanted.set(item, rowIndex === 0 || item.parents.length === 0 ? fallback : mean(item.parents.map(centre)))
    })
    const ordered = [...row].sort((a, b) => (wanted.get(a) as number) - (wanted.get(b) as number))
    let nextFree = Number.NEGATIVE_INFINITY
    for (const item of ordered) {
      item.left = Math.max(Math.round((wanted.get(item) as number) - Math.floor(item.width / 2)), nextFree)
      nextFree = item.left + item.width + size.gapX
    }
    if (ordered.length > 0) {
      const shift = Math.round(mean(ordered.map(item => wanted.get(item) as number)) - mean(ordered.map(centre)))
      for (const item of ordered) {
        item.left += shift
      }
    }
    // A pass point takes the column its link comes down, where that column
    // is free in its row, so the link runs straight.
    for (const pass of row.filter(item => item.link !== undefined)) {
      const [above] = pass.parents
      const col = above === undefined ? pass.left : centre(above)
      if (row.every(other => other === pass || col < other.left || col >= other.left + other.width)) {
        pass.left = col
      }
    }
  })
  const all = items.flat()
  if (all.length === 0) {
    return { start: null, blocks: [], passes: [], segments: [], width: 0, height: 0 }
  }
  const leftmost = Math.min(...all.map(item => item.left))
  for (const item of all) {
    item.left -= leftmost
  }
  // The links of each gap between two rows. Blockers that feed the same set
  // of blocks share one channel line; any other blocker gets a line of its
  // own, so that a shared line never claims a link that is not there.
  const tops: number[] = [0]
  const segments: FlowLayout['segments'] = []
  for (let gap = 0; gap < items.length - 1; gap += 1) {
    const links = chains.flatMap(chain =>
      chain.items.slice(1).flatMap((item, step) => (item.rowIndex === gap + 1 ? [{ source: chain.items[step] as Item, target: item, link: chain.link }] : [])),
    )
    const targetsOf = new Map<Item, Item[]>()
    for (const link of links) {
      targetsOf.set(link.source, [...(targetsOf.get(link.source) ?? []), link.target])
    }
    type Group = { sources: Item[]; targets: Item[]; channel: number | null }
    const groups = new Map<string, Group>()
    const groupOf = new Map<Item, Group>()
    for (const source of [...targetsOf.keys()].sort((a, b) => centre(a) - centre(b))) {
      const targets = [...new Set(targetsOf.get(source))].sort((a, b) => centre(a) - centre(b))
      const key = targets.map(target => target.id).join(',')
      const group = groups.get(key) ?? { sources: [], targets, channel: null }
      group.sources.push(source)
      groups.set(key, group)
      groupOf.set(source, group)
    }
    // A lone blocker straight above its only block needs no channel: one line down.
    const isStraight = (group: Group): boolean => group.channel === null
    let channels = 0
    for (const group of groups.values()) {
      const [source, target] = [group.sources[0], group.targets[0]]
      const isOneLine = group.sources.length === 1 && group.targets.length === 1 && source !== undefined && target !== undefined && centre(source) === centre(target)
      if (!isOneLine) {
        group.channel = channels
        channels += 1
      }
    }
    // Where each line leaves its blocker and enters its block: the centre,
    // unless that would run it into a line of another group.
    type End = { item: Item; group: Group; isExit: boolean; col: number }
    const ends: End[] = []
    for (const group of groups.values()) {
      ends.push(...group.sources.map(item => ({ item, group, isExit: true, col: centre(item) })))
      ends.push(...group.targets.map(item => ({ item, group, isExit: false, col: centre(item) })))
    }
    // Does the line of `end` run through channel line `line` on its way, rather than end on it?
    const passes = (end: End, line: number): boolean => {
      if (end.group.channel === null) {
        return true
      }

      return end.isExit ? end.group.channel > line : end.group.channel < line
    }
    const isBad = (end: End, col: number): boolean =>
      ends.some(other => {
        // Lines of one group belong together, and so do the lines into one block.
        if (other.group === end.group || other.item === end.item || other.col !== col) {
          return false
        }
        const meetsAsEnd = end.group.channel !== null && passes(other, end.group.channel)
        const meetsAsPasser = other.group.channel !== null && passes(end, other.group.channel)

        return meetsAsEnd || meetsAsPasser
      })
    for (let round = 0; round < 3; round += 1) {
      for (const end of ends) {
        // A pass point is one cell wide and a one-line link must stay one line: neither can step aside.
        if (end.item.width === 1 || isStraight(end.group) || !isBad(end, end.col)) {
          continue
        }
        const inside = Array.from({ length: end.item.width - 2 }, (_, index) => end.item.left + 1 + index)
        const free = inside.sort((a, b) => Math.abs(a - centre(end.item)) - Math.abs(b - centre(end.item))).find(col => !isBad(end, col))
        if (free !== undefined) {
          end.col = free
        }
      }
    }
    const colOf = (item: Item, group: Group | undefined, isExit: boolean): number =>
      ends.find(end => end.item === item && end.group === group && end.isExit === isExit)?.col ?? centre(item)
    const rowTop = tops[gap] ?? 0
    const top = rowTop + (rowHeights[gap] ?? size.height)
    const height = Math.max(size.gapY, channels + 2)
    tops.push(top + height)
    for (const link of links) {
      const group = groupOf.get(link.source)
      segments.push({
        from: colOf(link.source, group, true),
        to: colOf(link.target, group, false),
        top: rowTop + link.source.height,
        channel: top + 1 + (group?.channel ?? 0),
        bottom: top + height - 1,
        link: link.link,
      })
    }
  }
  const byPlace = (a: { row: number; col: number }, b: { row: number; col: number }): number => a.row - b.row || a.col - b.col

  return {
    start: startItem === undefined ? null : { col: startItem.left, row: 0, width: startItem.width, height: startItem.height },
    blocks: all
      .filter(item => item.number !== undefined)
      .map(item => ({ number: item.number as number, col: item.left, row: tops[item.rowIndex] ?? 0, height: item.height }))
      .sort(byPlace),
    passes: all
      .filter(item => item.link !== undefined)
      .map(item => ({ col: item.left, row: tops[item.rowIndex] ?? 0, height: item.height, link: item.link as [number, number] }))
      .sort(byPlace),
    segments,
    width: Math.max(...all.map(item => item.left + item.width)),
    height: (tops[items.length - 1] ?? 0) + (rowHeights[items.length - 1] ?? size.height),
  }
}

// The lines of the chart as thin rectangles. A link runs down its blocker's
// column from under the blocker to the middle of its channel line, along the
// channel, then down its block's column onto the block; a link with no turn
// is one rectangle. A pass is a line through its row. `placeOf` gives each
// link its place in the chosen ticket's chain. The links of one place and one
// channel share one line along it, and a piece two links of one place share is
// one rectangle; a piece links of several places share is drawn once per
// place. Neutral lines come first, so the lit ones are drawn over them.
export function flowLines(layout: FlowLayout, placeOf: (link: [number, number]) => Place | null = () => null): Line[] {
  // Drawn in this order: the neutral lines, then the lit ones over them.
  const order: (Place | null)[] = [null, 'up', 'down']
  const lines = new Map(order.map(place => [place, new Map<string, Line>()]))
  // The extent of the line along each channel, by place and line number.
  const channels = new Map(order.map(place => [place, new Map<number, { from: number; to: number }>()]))
  const put = (line: Line): void => {
    lines.get(line.place)?.set([line.left, line.top, line.width, line.height].join(','), line)
  }
  const thickness = (place: Place | null) => (place === null ? THICKNESS.neutral : THICKNESS.lit)
  const down = (place: Place | null, col: number, from: number, to: number): void => {
    const { width } = thickness(place)
    put({ left: col + (1 - width) / 2, top: from, width, height: to - from, place })
  }
  for (const segment of layout.segments) {
    const place = segment.link === null ? null : placeOf(segment.link)
    if (segment.from === segment.to) {
      down(place, segment.from, segment.top, segment.bottom + 1)
      continue
    }
    const middle = segment.channel + 0.5
    down(place, segment.from, segment.top, middle)
    down(place, segment.to, middle, segment.bottom + 1)
    const spans = channels.get(place)
    const span = spans?.get(segment.channel)
    const ends = [segment.from, segment.to, ...(span === undefined ? [] : [span.from, span.to])]
    spans?.set(segment.channel, { from: Math.min(...ends), to: Math.max(...ends) })
  }
  for (const place of order) {
    const { width, height } = thickness(place)
    for (const [channel, span] of channels.get(place) ?? []) {
      put({ left: span.from + (1 - width) / 2, top: channel + (1 - height) / 2, width: span.to - span.from + width, height, place })
    }
  }
  for (const pass of layout.passes) {
    down(placeOf(pass.link), pass.col, pass.row, pass.row + pass.height)
  }

  return order.flatMap(place => [...(lines.get(place)?.values() ?? [])])
}
