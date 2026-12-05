// Every string the panel shows. The words come from the dictionary of the
// chosen language (`./i18n`); marks, colours and the layout of figures are the
// same in every language. Identifiers are English.
import { DICTIONARIES } from './i18n/locale'
import type { Locale } from './i18n/locale'
import type { Strings } from './i18n/strings'
import type { Blocker, TicketStatus } from './model'

const mark: Record<TicketStatus, string> = {
  done: '✓',
  needs: '◆',
  failed: '✗',
  working: '●',
  unread: '◉',
  idle: '◎',
  blocked: '⊘',
  human: '▲',
  ready: '○',
}

// The colour of a status mark and of a block's accent, as theme keys, so they
// follow the owner's theme. `undefined` is the plain text colour: `idle` and
// `blocked` are drawn dim instead (see `isDim`). A ticket that can be started
// has a colour of its own (`planMode`, the theme's teal): in a resting epic
// nearly every open ticket is ready or blocked, and without it the panel is grey.
const color: Record<TicketStatus, string | undefined> = {
  done: 'success',
  needs: 'warning',
  failed: 'error',
  working: 'suggestion',
  unread: 'suggestion',
  idle: undefined,
  blocked: undefined,
  human: 'merged',
  ready: 'planMode',
}

const isDim: Record<TicketStatus, boolean> = {
  done: false,
  needs: false,
  failed: false,
  working: false,
  unread: false,
  idle: true,
  blocked: true,
  human: false,
  ready: false,
}

function build(words: Strings) {
  return {
    ...words,
    mark,
    color,
    isDim,
    openPanel: `▦ ${words.title}`,
    refresh: '⟳',
    close: '×',
    // The start block of the flowchart: the epic and what is done of it.
    start: (number: number, title: string, done: number, total: number): string => `#${number} ${title} · ${mark.done} ${done}/${total}`,
    // Marks of the chosen ticket, of what it waits for and of what it holds.
    chain: { chosen: '▸', up: '↑', down: '↓' },
  }
}

export type Texts = ReturnType<typeof build>

// The panel's words in the chosen language: a live binding, so every module
// that imports `T` reads the language `setLocale` chose last.
export let T: Texts = build(DICTIONARIES.en)
export let locale: Locale = 'en'

export function setLocale(next: Locale): void {
  if (next === locale) {
    return
  }
  locale = next
  T = build(DICTIONARIES[next])
}

// A blocker as the panel names it: "#7" in the epic's repository `repo`,
// "owner/name#7" in another.
export function blockerName(blocker: Blocker, repo: string): string {
  return blocker.repo === repo ? `#${blocker.number}` : `${blocker.repo}#${blocker.number}`
}

// A title cut to `width` characters, the last one an ellipsis when it was cut.
export function fitTitle(title: string, width: number): string {
  const characters = [...title]
  if (characters.length <= width) {
    return title
  }

  return `${characters.slice(0, width - 1).join('')}…`
}

// A time of day as the owner's clock shows it: "14:02".
export function hhmm(ms: number): string {
  const date = new Date(ms)
  const two = (n: number): string => String(n).padStart(2, '0')

  return `${two(date.getHours())}:${two(date.getMinutes())}`
}
