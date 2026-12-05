import type { RenderSurface } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { T } from '../src/text'

const PANE = {
  plugin: 'epics',
  component: 'Pane',
  requestId: 'epics',
  props: {
    title: 'Эпики',
    isFocused: false,
    bodyColumns: 206,
    placement: 'full',
    scroll: { offset: 0, bodyRows: 56 },
    view: {},
  },
} as const

test('the pane is headed «Эпики» on the desktop app', async $ => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /^Эпики$/ }))?.text).toBe('Эпики')
  await ui.unmount()
})

test('other surfaces get one line and no controls', async $ => {
  for (const surface of ['terminal', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text' }))?.text).toBe(T.desktopOnly)
    expect(await ui.find({ type: 'Button' })).toBeUndefined()
    await ui.unmount()
  }
})

test('/epics opens the pane beside the chat', async ($, on) => {
  const opened: { id?: string; placement?: string }[] = []
  on('command.register', () => ({ value: { command: 'epics' } }))
  on('ui.open', (_, e) => {
    opened.push(e)

    return { value: { isPlaced: true } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.panes', () => ({ value: [] }))
  on('mcp.call', () => ({ value: { content: [{ type: 'text', text: '[]' }], isError: false } }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  mock.clock(on)
  mock.store(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ran = await $.command.run({
    command: 'epics',
    args: '',
    origin: { kind: 'composer' },
    presentation: { isFullscreen: true, columns: 206 },
  })
  expect(opened.map(pane => [pane.id, pane.placement])).toEqual([['epics', undefined]])
  expect(ran?.text).toBe(T.opened)
})

test('/epics off the desktop app answers one line and opens nothing', async ($, on) => {
  const opened: unknown[] = []
  const asked: string[] = []
  on('command.register', () => ({ value: { command: 'epics' } }))
  on('ui.open', (_, e) => {
    opened.push(e)

    return { value: { isPlaced: true } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.panes', () => ({ value: [] }))
  on('mcp.call', (_, e) => {
    asked.push(e.tool)

    return { value: { content: [{ type: 'text', text: '[]' }], isError: false } }
  })
  let surfaces: RenderSurface[] = []
  on('session.surfaces', () => ({ value: surfaces }))
  mock.clock(on)
  mock.store(on)
  const elsewhere: RenderSurface[][] = [['terminal'], ['vscode'], ['terminal', 'mobile']]
  for (surfaces of elsewhere) {
    await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
    const ran = await $.command.run({
      command: 'epics',
      args: '',
      origin: { kind: 'composer' },
      presentation: { isFullscreen: true, columns: 120 },
    })
    expect(ran?.text).toBe(T.desktopOnly)
  }
  expect(opened).toEqual([])
  expect(asked).toEqual([])
})

test('/epics in a session that names no surface yet still opens the pane', async ($, on) => {
  const opened: unknown[] = []
  on('command.register', () => ({ value: { command: 'epics' } }))
  on('ui.open', (_, e) => {
    opened.push(e)

    return { value: { isPlaced: true } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.surfaces', () => ({ value: [] }))
  on('ui.panes', () => ({ value: [] }))
  on('mcp.call', () => ({ value: { content: [{ type: 'text', text: '[]' }], isError: false } }))
  mock.clock(on)
  mock.store(on)
  await $.session.start({ cwd: '/', surface: null, isInteractive: false })
  const ran = await $.command.run({ command: 'epics', args: '', origin: { kind: 'sdk' }, presentation: { isFullscreen: false, columns: 80 } })
  expect([opened.length, ran?.text]).toEqual([1, T.opened])
})
