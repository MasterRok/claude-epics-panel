import { expect, mock } from 'claude-code/testing'

import { test } from '../test-kit'
import { epic723, sessions723 } from '../fixtures'
import { BAND, stage } from '../stage'

// Stands for the engine's own drawing of a band row the mod passes on.
function engineRow(on: any): void {
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })
}

test('the band above the prompt has an «Эпики» button on the desktop app', async ($, on) => {
  stage(on)
  engineRow(on)
  const ui = await $.ui.mount(BAND)
  expect((await ui.find({ type: 'Button', key: 'open-epics' }))?.text).toBe('▦ Эпики')
  await ui.unmount()
})

test('the button opens the panel beside the chat and loads it', async ($, on) => {
  mock.clock(on, { now: Date.parse('2026-12-05T12:00:00.000Z') })
  const staged = stage(on)
  engineRow(on)
  const ui = await $.ui.mount(BAND)
  await ui.press({ key: 'open-epics' })
  expect(staged.calls.opened).toEqual([{ id: 'epics', placement: undefined }])
  expect(staged.calls.mcp.map(call => call.tool)).toEqual(['list_sessions', 'get_session'])
  await ui.unmount()
})

test('no button while a survey is in the band', async ($, on) => {
  stage(on)
  engineRow(on)
  const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, hasSurvey: true } })
  expect(await ui.find({ type: 'Button', key: 'open-epics' })).toBeUndefined()
  await ui.unmount()
})

test('no button off the desktop app', async ($, on) => {
  stage(on)
  engineRow(on)
  for (const surface of ['terminal', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Button', key: 'open-epics' })).toBeUndefined()
    await ui.unmount()
  }
})

test('the button opens the panel on the epic of the session it is pressed in', async ($, on) => {
  const now = Date.parse('2026-12-05T12:00:00.000Z')
  mock.clock(on, { now })
  const SHOP = 'acme/shop'
  const wiki = { repo: 'acme/wiki', number: 21, title: 'MVP', labels: [], tickets: [{ number: 22, title: 'Спайк', isOpen: true, labels: [], blockers: [] }] }
  // This session (`local_self`, in `/w/self`) lives in the wiki repository; the view was left on another epic.
  const staged = stage(on, {
    loaded: { sessions: sessions723() },
    view: { epicKey: `${SHOP}#723`, ticket: 727 },
    store: {
      'repo-of-cwd': { '/w/shop': SHOP, '/w/self': 'acme/wiki' },
      [`epics:${SHOP}`]: { at: now, epics: [epic723()] },
      'epics:acme/wiki': { at: now, epics: [wiki] },
    },
  })
  engineRow(on)
  const ui = await $.ui.mount(BAND)
  await ui.press({ key: 'open-epics' })
  expect([staged.view().epicKey, staged.view().ticket]).toEqual(['acme/wiki#21', null])
  await ui.unmount()
})
