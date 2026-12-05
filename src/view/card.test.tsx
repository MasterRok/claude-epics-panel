import { expect } from 'claude-code/testing'

import { test } from '../test-kit'
import { epic723, sessions723 } from '../fixtures'
import { PANE, stage } from '../stage'

const SHOP = 'acme/shop'
const seeded = () => ({ epics: [epic723()], sessions: sessions723(), repoOfCwd: { '/w/shop': SHOP }, githubAt: 0 })
const has = async (ui: any, text: string): Promise<boolean> =>
  (await ui.findAll({ type: 'Text' })).some((found: any) => found.text === text)
const keys = async (ui: any): Promise<string[]> =>
  (await ui.findAll({ type: 'Button' })).map((found: any) => String(found.key)).filter((key: string) => key.startsWith('ticket-'))

test('the card shows the facts of the chosen ticket', async ($, on) => {
  stage(on, { loaded: seeded(), view: { mode: 'board', ticket: 727 } })
  const ui = await $.ui.mount(PANE)
  const wanted = [
    '#727 Живое обновление корзины',
    'Эпик',
    'Тип',
    'wayfinder:grilling',
    'Статус',
    '◆ ждёт вас',
    'Держит',
    '1 тикет',
    'Сессия',
    '◆ «#727 Живое обновление корзины» — ждёт вас · по названию',
  ]
  expect(await Promise.all(wanted.map(text => has(ui, text)))).toEqual(wanted.map(() => true))
  await ui.unmount()
})

test('a blocked ticket lists what it waits for and has no session to open', async ($, on) => {
  stage(on, { loaded: seeded(), view: { mode: 'board', ticket: 730 } })
  const ui = await $.ui.mount(PANE)
  expect([await has(ui, 'Ждёт'), await has(ui, '#726, #728'), await has(ui, 'нет')]).toEqual([true, true, true])
  const open = (await ui.findAll({ type: 'Button' })).filter((found: any) => String(found.key).startsWith('card-open-'))
  expect(open).toEqual([])
  await ui.unmount()
})

test('with no ticket chosen there is no card', async ($, on) => {
  stage(on, { loaded: seeded(), view: { mode: 'board' } })
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Button', key: 'card-close' })).toBeUndefined()
  await ui.unmount()
})

test('the card sits outside the flow, so the tickets under it stay', async ($, on) => {
  stage(on, { loaded: seeded(), view: { mode: 'board', ticket: 727 } })
  const withCard = await $.ui.mount(PANE)
  // The press areas laid over the cards are absolute too, with no border: the floating card has one.
  const floating = (await withCard.findAll({ type: 'Box' })).filter((box: any) => box.props.position === 'absolute' && box.props.borderStyle === 'round')
  expect(floating.length).toBe(1)
  expect(floating[0]?.text).toContain('#727 Живое обновление корзины')
  const under = await keys(withCard)
  await withCard.press({ key: 'card-close' })
  await withCard.unmount()
  const without = await $.ui.mount(PANE)
  expect(await keys(without)).toEqual(under)
  await without.unmount()
})

test('«Открыть сессию» focuses the session', async ($, on) => {
  const staged = stage(on, { loaded: seeded(), view: { mode: 'board', ticket: 727 } })
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'card-open-s727' })
  expect(staged.calls.mcp).toEqual([{ server: 'ccd_window', tool: 'open_session_in', args: { session_id: 's727', target: 'focus' } }])
  expect(staged.view().refusedOpen).toBe(null)
  await ui.unmount()
})

test('a refused open says so and shows the session link as text', async ($, on) => {
  const staged = stage(on, { loaded: seeded(), view: { mode: 'board', ticket: 727 }, isOpenRefused: true })
  const first = await $.ui.mount(PANE)
  await first.press({ key: 'card-open-s727' })
  await first.unmount()
  expect(staged.view().refusedOpen).toBe('s727')
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ type: 'Button', key: 'card-open-s727' })).toBeUndefined()
  expect(await has(ui, 'Приложение не открыло сессию. Откройте её из боковой панели или по ссылке:')).toBe(true)
  expect(await has(ui, 'claude://claude.ai/epitaxy/s727')).toBe(true)
  await ui.unmount()
})

test('«Открыть в GitHub» links the issue', async ($, on) => {
  stage(on, { loaded: seeded(), view: { mode: 'board', ticket: 727 } })
  const ui = await $.ui.mount(PANE)
  const link = await ui.find({ type: 'Link', text: /Открыть в GitHub/ })
  expect(link?.props.href).toBe('https://github.com/acme/shop/issues/727')
  await ui.unmount()
})

test('the close control lets go of the ticket', async ($, on) => {
  const staged = stage(on, { loaded: seeded(), view: { mode: 'board', ticket: 727 } })
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'card-close' })
  expect(staged.view().ticket).toBe(null)
  await ui.unmount()
})
