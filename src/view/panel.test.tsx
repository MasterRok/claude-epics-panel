import { expect, mock } from 'claude-code/testing'

import { test } from '../test-kit'
import { epic723, sessions723 } from '../fixtures'
import type { Epic } from '../model'
import { holds, PANE, stage, textOf, walk } from '../stage'
import { hhmm } from '../text'
import type { Elements } from './panel'

const SHOP = 'acme/shop'
const KEY = `${SHOP}#723`
const AT = new Date(2026, 11, 5, 14, 2).getTime()
const seeded = () => ({ epics: [epic723()], sessions: sessions723(), repoOfCwd: { '/w/shop': SHOP }, githubAt: AT })
const other = (): Epic => ({ repo: 'acme/wiki', number: 21, title: 'MVP', labels: [], tickets: [{ number: 22, title: 'Спайк', isOpen: false, labels: [], blockers: [] }] })

// The test kit hands a Progress on as a Box holding a Text of its label and figure.
const PROGRESS_723 = 'Уведомления о заказах 2/8'

test('the left column groups epics by project, each a row: its name to press, a progress, its marks', async ($, on) => {
  stage(on, { loaded: { ...seeded(), epics: [epic723(), other()] }, view: { epicKey: KEY } })
  const ui = await $.ui.mount(PANE)
  expect((await ui.find({ type: 'Text', text: /^shop$/ }))?.text).toBe('shop')
  const chosen = await ui.find({ type: 'Button', key: `epic-${KEY}` })
  expect(chosen?.text).toBe('#723 Уведомления о заказах')
  expect(chosen?.props.plain).toBe(true)
  expect((chosen?.children[0] as any)?.props?.bold).toBe(true)
  const another = await ui.find({ type: 'Button', key: 'epic-acme/wiki#21' })
  expect(another?.text).toBe('#21 MVP')
  expect(another?.children.some((child: any) => child?.type === 'Text')).toBe(false)
  const row = (await ui.findAll({ type: 'Box' })).filter((box: any) => holds(box, `epic-${KEY}`)).at(-1)
  expect(row?.text).toBe(`#723 Уведомления о заказах${PROGRESS_723}◆1 ●1 ○1`)
  await ui.unmount()
})

test('an epic row draws its marks with counts, each in its status colour', async ($, on) => {
  stage(on, { loaded: seeded() })
  const ui = await $.ui.mount(PANE)
  const marks = await ui.find({ type: 'Text', text: '◆1 ●1 ○1' })
  const runs = (marks?.children ?? []).map((run: any) => [textOf(run), run.props.color])
  expect(runs).toEqual([['◆1', 'warning'], [' ●1', 'suggestion'], [' ○1', 'planMode']])
  await ui.unmount()
})

test('no bar is drawn in characters: the rows have a progress, and so has the heading, named by its project', async ($, on) => {
  stage(on, { loaded: seeded() })
  const ui = await $.ui.mount(PANE)
  expect((await texts(ui)).some(text => /[▓░]/.test(text))).toBe(false)
  const shown = await texts(ui)
  expect(shown.filter(text => text === PROGRESS_723).length).toBe(1)
  // The heading's title is right above its progress: the progress names the project, not the title again.
  expect(shown.filter(text => text === 'shop 2/8').length).toBe(1)
  await ui.unmount()
})

test('the heading names the orchestrator and can open it', async ($, on) => {
  const staged = stage(on, { loaded: seeded() })
  const ui = await $.ui.mount(PANE)
  const line = (await ui.find({ type: 'Text', text: /^Оркестратор:/ }))?.text
  expect(line).toBe('Оркестратор: ◎ «Оркестратор: уведомления» — сессия простаивает · запустила сессии тикетов')
  await ui.press({ key: 'open-orchestrator' })
  expect(staged.calls.mcp).toEqual([{ server: 'ccd_window', tool: 'open_session_in', args: { session_id: 'orch', target: 'focus' } }])
  await ui.unmount()
})

test('a refused open of the orchestrator says so and shows its link as text', async ($, on) => {
  const sessions = sessions723().map(row => (row.id === 'orch' ? { ...row, link: 'claude://claude.ai/epitaxy/orch' } : row))
  const staged = stage(on, { loaded: { ...seeded(), sessions }, isOpenRefused: true })
  const first = await $.ui.mount(PANE)
  await first.press({ key: 'open-orchestrator' })
  await first.unmount()
  expect(staged.view().refusedOpen).toBe('orch')
  const ui = await $.ui.mount(PANE)
  const texts = (await ui.findAll({ type: 'Text' })).map(found => found.text)
  expect(texts).toContain('Приложение не открыло сессию. Откройте её из боковой панели или по ссылке:')
  expect(texts).toContain('claude://claude.ai/epitaxy/orch')
  expect(await ui.find({ type: 'Button', key: 'open-orchestrator' })).toBeUndefined()
  await ui.unmount()
})

test('with gh missing the sessions the panel knows are still listed', async ($, on) => {
  const sessions = [
    ...sessions723(),
    { id: 'gone', title: 'Старая', cwd: '/w/shop', state: 'idle', isArchived: true, lastActivityAt: '2026-12-05T11:00:00.000Z' } as const,
  ]
  stage(on, { loaded: { sessions, ghProblem: 'missing' } })
  const ui = await $.ui.mount(PANE)
  const texts = (await ui.findAll({ type: 'Text' })).map(found => found.text)
  expect(texts).toContain('Не найден gh. Установите GitHub CLI: brew install gh')
  expect(texts).toContain('Сессии')
  expect(texts).toContain('◆ «#727 Живое обновление корзины» — ждёт вас')
  expect(texts).toContain('● «#726 Каталог уведомлений» — работает')
  expect(texts).toContain('◎ «Оркестратор: уведомления» — сессия простаивает')
  expect(texts.some(text => text.includes('Старая'))).toBe(false)
  await ui.unmount()
})

test('the switch changes the view and keeps the chosen epic and ticket', async ($, on) => {
  const staged = stage(on, { loaded: seeded(), view: { epicKey: KEY, ticket: 727 } })
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'mode-board' })
  expect(staged.view()).toEqual({ mode: 'board', hideDone: true, epicKey: KEY, ticket: 727, openWaves: [], refusedOpen: null, zoom: 100, pan: { x: 0, y: 0 } })
  expect(staged.store.get('prefs').value).toEqual({ mode: 'board', hideDone: true, zoom: 100 })
  await ui.unmount()
})

test('hiding done is a switch too, and is remembered', async ($, on) => {
  const staged = stage(on, { loaded: seeded() })
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'hide-done' })
  expect(staged.view().hideDone).toBe(false)
  expect(staged.store.get('prefs').value).toEqual({ mode: 'flow', hideDone: false, zoom: 100 })
  await ui.unmount()
})

test('the remembered view is put back when a session starts', async ($, on) => {
  const staged = stage(on, { store: { prefs: { mode: 'board', hideDone: false } } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect([staged.view().mode, staged.view().hideDone]).toEqual(['board', false])
})

test('choosing another epic clears the chosen ticket', async ($, on) => {
  const staged = stage(on, { loaded: { ...seeded(), epics: [epic723(), other()] }, view: { epicKey: KEY, ticket: 727 } })
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'epic-acme/wiki#21' })
  expect([staged.view().epicKey, staged.view().ticket]).toEqual(['acme/wiki#21', null])
  await ui.unmount()
})

test('an epic with every ticket closed is listed as «можно закрывать», in the success colour', async ($, on) => {
  stage(on, { loaded: { ...seeded(), epics: [other()] } })
  const ui = await $.ui.mount(PANE)
  expect((await ui.find({ type: 'Button', key: 'epic-acme/wiki#21' }))?.text).toBe('#21 MVP')
  expect((await ui.find({ type: 'Text', text: 'можно закрывать' }))?.props.color).toBe('success')
  await ui.unmount()
})

test('the header is one row of controls, with when data was refreshed in a small dim line under it', async ($, on) => {
  stage(on, { loaded: seeded() })
  const ui = await $.ui.mount(PANE)
  const header = (await ui.findAll({ type: 'Box' })).filter((box: any) => box.props.flexDirection === 'row' && holds(box, 'mode-flow')).at(-1)
  const keys = ['mode-flow', 'mode-board', 'hide-done', 'refresh', 'collapse']
  expect(keys.map(key => holds(header, key))).toEqual(keys.map(() => true))
  expect(header?.text).not.toContain('обновлено')
  expect(hhmm(AT)).toBe('14:02')
  const fresh = await ui.find({ type: 'Text', text: /^обновлено/ })
  expect([fresh?.text, fresh?.props.size, fresh?.props.dimColor]).toEqual(['обновлено 14:02', 'caption', true])
  await ui.unmount()
})

test('stale data says when it was last refreshed, on the same small line', async ($, on) => {
  stage(on, { loaded: { ...seeded(), staleSince: AT } })
  const ui = await $.ui.mount(PANE)
  const stale = await ui.find({ type: 'Text', text: /^данные устарели/ })
  expect([stale?.text, stale?.props.size]).toEqual(['данные устарели, последнее обновление 14:02', 'caption'])
  await ui.unmount()
})

test('refresh reads sessions and GitHub at once, forced', async ($, on) => {
  mock.clock(on, { now: AT + 5_000 })
  const staged = stage(on, { loaded: seeded(), store: { 'repo-of-cwd': { '/w/shop': SHOP }, [`epics:${SHOP}`]: { at: AT, epics: [epic723()] } } })
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'refresh' })
  expect(staged.calls.mcp.map(call => call.tool)).toEqual(['list_sessions', 'get_session'])
  expect(staged.calls.gh.length).toBe(1)
  expect(staged.loaded().githubAt).toBe(AT + 5_000)
  await ui.unmount()
})

test('refresh asks again about a folder that had no GitHub remote', async ($, on) => {
  mock.clock(on, { now: AT + 5_000 })
  const wiki = { id: 'swiki', title: 'MVP', cwd: '/w/wiki', state: 'idle', isArchived: false, lastActivityAt: '2026-12-05T10:00:00.000Z' } as const
  const staged = stage(on, {
    loaded: { ...seeded(), sessions: [...sessions723(), wiki] },
    store: { 'repo-of-cwd': { '/w/shop': SHOP, '/w/wiki': null } },
    remotes: { '/w/shop': 'git@github.com:acme/shop.git', '/w/wiki': 'git@github.com:acme/wiki.git' },
  })
  const ui = await $.ui.mount(PANE)
  await ui.press({ key: 'refresh' })
  expect(staged.loaded().repoOfCwd).toEqual({ '/w/shop': SHOP, '/w/wiki': 'acme/wiki' })
  expect((staged.store.get('repo-of-cwd').value as Record<string, unknown>)['/w/wiki']).toBe('acme/wiki')
  await ui.unmount()
})

test('no epics shows the empty state', async ($, on) => {
  stage(on, { loaded: { githubAt: AT } })
  const ui = await $.ui.mount(PANE)
  expect((await ui.find({ type: 'Text', text: /^Открытых эпиков нет/ }))?.text).toBe(
    'Открытых эпиков нет. Эпик — это открытый тикет с подзадачами в репозитории, где недавно работала сессия.',
  )
  await ui.unmount()
})

test('gh signed out shows the fix and keeps the header', async ($, on) => {
  stage(on, { loaded: { ghProblem: 'signed-out' } })
  const ui = await $.ui.mount(PANE)
  expect((await ui.find({ type: 'Text', text: /^gh не вошёл/ }))?.text).toBe('gh не вошёл в GitHub. Выполните: gh auth login')
  expect((await ui.find({ type: 'Text', text: /^Эпики$/ }))?.text).toBe('Эпики')
  await ui.unmount()
})

test('an unreadable repository is named under the left column', async ($, on) => {
  stage(on, { loaded: { ...seeded(), notes: ['Не удалось прочитать o/secret'] } })
  const ui = await $.ui.mount(PANE)
  expect((await ui.find({ type: 'Text', text: /^Не удалось прочитать/ }))?.text).toBe('Не удалось прочитать o/secret')
  await ui.unmount()
})

const texts = async (ui: any): Promise<string[]> => (await ui.findAll({ type: 'Text' })).map((found: any) => found.text)

test('a first read that failed shows the reason, not «Загрузка…»', async ($, on) => {
  stage(on, { loaded: { ghProblem: 'failed', notes: ['Не удалось обновить o/r'] } })
  const ui = await $.ui.mount(PANE)
  const shown = await texts(ui)
  expect(shown).toContain('Не удалось прочитать GitHub. Следующая попытка — через минуту.')
  expect(shown).toContain('Не удалось обновить o/r')
  expect(shown).not.toContain('Загрузка…')
  await ui.unmount()
})

test('a spent GitHub quota is named', async ($, on) => {
  stage(on, { loaded: { ...seeded(), ghProblem: 'rate-limited', staleSince: AT } })
  const ui = await $.ui.mount(PANE)
  expect(await texts(ui)).toContain('Лимит запросов GitHub исчерпан. Данные обновятся после его сброса.')
  await ui.unmount()
})

test('a session list that could not be read is said', async ($, on) => {
  stage(on, { loaded: { ...seeded(), sessionsFailed: true } })
  const ui = await $.ui.mount(PANE)
  expect(await texts(ui)).toContain('Не удалось получить список сессий: статусы сессий могут быть устаревшими.')
  await ui.unmount()
})

test('two presses of refresh at once make one GitHub read', async ($, on) => {
  mock.clock(on, { now: AT + 5_000 })
  const staged = stage(on, { loaded: seeded(), store: { 'repo-of-cwd': { '/w/shop': SHOP } } })
  const ui = await $.ui.mount(PANE)
  await Promise.all([ui.press({ key: 'refresh' }), ui.press({ key: 'refresh' })])
  expect(staged.calls.gh.length).toBe(1)
  await ui.unmount()
})

// Checked by the type-checker, never run: drawing code is held to the props
// of the surface's elements, so a prop no element has is an error.
export function propsAreChecked(el: Elements): unknown {
  // @ts-expect-error `colour` is not a prop of Text
  return <el.Text colour="red">x</el.Text>
}

const placed = (placement: 'dock' | 'full' | 'widget', bodyColumns: number) => ({ ...PANE, props: { ...PANE.props, placement, bodyColumns } })

test('beside the chat, the header offers the whole window', async ($, on) => {
  const staged = stage(on, { loaded: seeded() })
  const ui = await $.ui.mount(placed('dock', 80))
  expect((await ui.find({ type: 'Button', key: 'expand' }))?.text).toBe('На всё окно')
  await ui.press({ key: 'expand' })
  expect(staged.calls.opened).toEqual([{ id: 'epics', placement: 'full' }])
  await ui.unmount()
})

test('on the whole window, the header offers to go back beside the chat', async ($, on) => {
  const staged = stage(on, { loaded: seeded() })
  const ui = await $.ui.mount(placed('full', 206))
  expect(await ui.find({ type: 'Button', key: 'expand' })).toBeUndefined()
  await ui.press({ key: 'collapse' })
  expect(staged.calls.opened).toEqual([{ id: 'epics', placement: undefined }])
  await ui.unmount()
})

test('beside the chat, the epics are one Select, and choosing in it chooses the epic', async ($, on) => {
  const staged = stage(on, { loaded: { ...seeded(), epics: [epic723(), other()] }, view: { epicKey: KEY, ticket: 727 } })
  const ui = await $.ui.mount(placed('dock', 80))
  expect((await ui.findAll({ type: 'Button' })).filter((found: any) => String(found.key).startsWith('epic-'))).toEqual([])
  const select = await ui.find({ type: 'Select', key: 'epic-select' })
  expect(select?.props.value).toBe(KEY)
  expect(select?.props.options).toEqual([
    { value: KEY, label: 'shop · #723 Уведомления о заказах · 2/8' },
    { value: 'acme/wiki#21', label: 'wiki · #21 MVP · 1/1' },
  ])
  await ui.select({ key: 'epic-select', value: 'acme/wiki#21' })
  expect([staged.view().epicKey, staged.view().ticket]).toEqual(['acme/wiki#21', null])
  await ui.unmount()
})

test('beside the chat, a long title is cut in the Select', async ($, on) => {
  const long = { ...epic723(), title: 'Spec: control the Desktop App from a mod, end to end' }
  stage(on, { loaded: { ...seeded(), epics: [long] } })
  const ui = await $.ui.mount(placed('dock', 80))
  const select = await ui.find({ type: 'Select', key: 'epic-select' })
  expect((select?.props.options as { label: string }[])[0]?.label).toBe('shop · #723 Spec: control the Desktop App… · 2/8')
  await ui.unmount()
})

test('beside the chat, the chart comes right after the Select, and notes go under the chart', async ($, on) => {
  stage(on, { loaded: { ...seeded(), notes: ['Не удалось прочитать o/secret'] } })
  const ui = await $.ui.mount(placed('dock', 80))
  const order = walk(await ui.drawn())
  const at = (test: (node: any) => boolean): number => order.findIndex(test)
  const select = at(node => node.type === 'Select')
  const chart = at(node => node.type === 'Client' && node.props?.key === 'chart')
  const note = at(node => node.type === 'Text' && textOf(node) === 'Не удалось прочитать o/secret')
  expect(select >= 0 && select < chart && chart < note).toBe(true)
  // The Select names the epic, so no heading repeats it between the Select and the chart.
  expect(order.slice(select, chart).some(node => node.type === 'Text' && textOf(node).startsWith('#723'))).toBe(false)
  await ui.unmount()
})

test('minimized to a widget, the pane is a glance with no controls', async ($, on) => {
  stage(on, { loaded: seeded() })
  const ui = await $.ui.mount(placed('widget', 40))
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  const lines = (await ui.findAll({ type: 'Text' })).map((found: any) => found.text)
  expect(lines).toContain('Эпики')
  expect(lines.some((line: string) => line.startsWith('#723') && line.includes('2/8') && line.includes('◆1'))).toBe(true)
  await ui.unmount()
})
