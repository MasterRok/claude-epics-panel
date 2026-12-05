import { expect, mock } from 'claude-code/testing'

import { test } from '../test-kit'
import { epic723, sessions723 } from '../fixtures'
import { PANE, stage } from '../stage'

const SHOP = 'acme/shop'
const KEY = `${SHOP}#723`
const seeded = () => ({ epics: [epic723()], sessions: sessions723(), repoOfCwd: { '/w/shop': SHOP }, githubAt: 0 })
const texts = async (ui: any, pattern: RegExp): Promise<string[]> => (await ui.findAll({ type: 'Text', text: pattern })).map((found: any) => found.text)
const button = async (ui: any, key: string): Promise<string | undefined> => (await ui.find({ type: 'Button', key }))?.text

test('each wave is a row with its label', async ($, on) => {
  stage(on, { loaded: seeded(), view: { mode: 'board' } })
  const ui = await $.ui.mount(PANE)
  expect(await texts(ui, /^Волна \d · (сейчас|впереди)$/)).toEqual(['Волна 2 · сейчас', 'Волна 3 · впереди', 'Волна 4 · впереди'])
  await ui.unmount()
})

test('a finished wave is one collapsed line while done is hidden', async ($, on) => {
  const staged = stage(on, { loaded: seeded(), view: { mode: 'board' } })
  const ui = await $.ui.mount(PANE)
  expect(await button(ui, `wave-${KEY}/1`)).toBe('Волна 1 · ✓ 2')
  expect(await button(ui, 'ticket-724')).toBeUndefined()
  await ui.press({ key: `wave-${KEY}/1` })
  expect(staged.view().openWaves).toEqual([`${KEY}/1`])
  await ui.unmount()
})

test('an opened finished wave shows its tickets', async ($, on) => {
  stage(on, { loaded: seeded(), view: { mode: 'board', openWaves: [`${KEY}/1`] } })
  const ui = await $.ui.mount(PANE)
  expect(await button(ui, 'ticket-724')).toContain('#724')
  await ui.unmount()
})

test('with done shown, a finished wave is a full row', async ($, on) => {
  stage(on, { loaded: seeded(), view: { mode: 'board', hideDone: false } })
  const ui = await $.ui.mount(PANE)
  expect(await texts(ui, /^Волна 1/)).toEqual(['Волна 1 · сделана'])
  expect(await button(ui, 'ticket-725')).toContain('✓ сделано')
  await ui.unmount()
})

test('a blocked card names its open blockers under the title', async ($, on) => {
  stage(on, { loaded: seeded(), view: { mode: 'board' } })
  const ui = await $.ui.mount(PANE)
  expect(await button(ui, 'ticket-730')).toBe('#730 ⊘ заблокирован')
  // Sorted by number: what 729, 730 and 731 wait for.
  expect(await texts(ui, /^← /)).toEqual(['← #726', '← #726 #728', '← #726 #727 #728 #729 #730'])
  await ui.unmount()
})

test('pressing a card chooses the ticket, pressing it again lets go', async ($, on) => {
  // A press reads the clock: the same click may be heard twice.
  mock.clock(on)
  const staged = stage(on, { loaded: seeded(), view: { mode: 'board' } })
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'ticket-727' })
  expect(staged.view().ticket).toBe(727)
  await ui.unmount()
  const again = await $.ui.mount(PANE)
  await again.press({ key: 'ticket-727' })
  expect(staged.view().ticket).toBe(null)
  await again.unmount()
})

test('a press on a card\'s line of blockers chooses the ticket too', async ($, on) => {
  // A press reads the clock: the same click may be heard twice.
  mock.clock(on)
  const staged = stage(on, { loaded: seeded(), view: { mode: 'board' } })
  const ui = await $.ui.mount(PANE)
  expect(await button(ui, 'ticket-730-blockers')).toBe('← #726 #728')
  await ui.press({ key: 'ticket-730-blockers' })
  expect(staged.view().ticket).toBe(730)
  await ui.unmount()
})

test('the chosen ticket, what it waits for and what it holds are marked', async ($, on) => {
  stage(on, { loaded: seeded(), view: { mode: 'board', ticket: 729 } })
  const ui = await $.ui.mount(PANE)
  const starts = await Promise.all([726, 731, 729, 728].map(async n => ((await button(ui, `ticket-${n}`)) ?? '').slice(0, 1)))
  expect(starts).toEqual(['↑', '↓', '▸', '#'])
  await ui.unmount()
})
