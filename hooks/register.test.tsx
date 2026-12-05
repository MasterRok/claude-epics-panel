import type { RenderSurface } from 'claude-code'
import { expect, mock } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

import { test } from '../src/test-kit'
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

// A desktop session, `language` answering Claude Code's setting of that name;
// resolves with the titles of the panes `/epics` opened and its answer.
async function runEpics($: Parameters<TestBody>[0], on: Parameters<TestBody>[1], language: unknown) {
  const titles: string[] = []
  on('command.register', () => ({ value: { command: 'epics' } }))
  on('ui.open', (_, e) => {
    titles.push(e.title ?? '')

    return { value: { isPlaced: true } }
  })
  on('settings.read', () => ({ value: { language } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.panes', () => ({ value: [] }))
  on('mcp.call', () => ({ value: { content: [{ type: 'text', text: '[]' }], isError: false } }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  mock.clock(on)
  mock.store(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ran = await $.command.run({ command: 'epics', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 206 } })

  return { titles, text: ran?.text }
}

test('the language option turns the panel English', { options: { language: 'en' } }, async $ => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /^Epics$/ }))?.text).toBe('Epics')
  await ui.unmount()
  const elsewhere = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await elsewhere.find({ type: 'Text' }))?.text).toBe('The epics panel works only in the Claude desktop app.')
  await elsewhere.unmount()
})

test('on auto the panel speaks the language of Claude Code\'s own setting', { options: { language: 'auto' } }, async ($, on) => {
  expect(await runEpics($, on, 'Español')).toEqual({ titles: ['Épicas'], text: 'El panel de épicas está abierto.' })
})

test('a language the option names wins over Claude Code\'s setting', { options: { language: 'fr' } }, async ($, on) => {
  expect(await runEpics($, on, 'russian')).toEqual({ titles: ['Épopées'], text: 'Le panneau des épopées est ouvert.' })
})
