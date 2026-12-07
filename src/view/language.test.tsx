import { expect } from 'claude-code/testing'

import { test } from '../test-kit'
import { epic723, sessions723 } from '../fixtures'
import { DICTIONARIES, LOCALES } from '../i18n/locale'
import type { Epic, SessionRow, ViewMode } from '../model'
import { find, findAll, PANE, stage } from '../stage'

const SHOP = 'acme/shop'
const ascii = (text: string): string => text.replace(/[^\x00-\x7F]+/g, 'x')

// The fixture with its Russian titles made Latin, so every Russian letter
// left on the pane is one of the panel's own words.
const latin = () => {
  const epic: Epic = epic723()
  const sessions: SessionRow[] = sessions723()

  return {
    epics: [{ ...epic, title: ascii(epic.title), tickets: epic.tickets.map(ticket => ({ ...ticket, title: ascii(ticket.title) })) }],
    sessions: sessions.map(session => ({ ...session, title: ascii(session.title) })),
    repoOfCwd: { '/w/shop': SHOP },
    githubAt: 0,
  }
}

// Every text of the pane: its Texts, and the labels of its Buttons and Links.
async function drawn(ui: any): Promise<string> {
  const found = (await Promise.all(['Text', 'Button', 'Link'].map(type => findAll(ui, { type })))).flat()

  return found.map((one: any) => String(one.text ?? '')).join('\n')
}

for (const locale of LOCALES.filter(each => each !== 'ru')) {
  const words = DICTIONARIES[locale]
  for (const mode of ['flow', 'board'] as ViewMode[]) {
    test(`in ${locale} the ${mode} pane with a ticket's card open shows no Russian word`, { options: { language: locale } }, async ($, on) => {
      stage(on, { loaded: latin(), view: { mode, ticket: 727 } })
      const ui = await $.ui.mount(PANE)
      const text = await drawn(ui)
      expect([locale, mode, text.match(/[А-Яа-яЁё]+/g) ?? []]).toEqual([locale, mode, []])
      for (const word of [words.mode.flow, words.mode.board, words.fact.status, words.openGithub, words.status.needs]) {
        expect([locale, word, text.includes(word)]).toEqual([locale, word, true])
      }
      await ui.unmount()
    })
  }
}
