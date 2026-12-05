import { expect } from 'claude-code/testing'

import { test } from '../test-kit'
import { DICTIONARIES, LOCALES, localeOf, pickLocale } from './locale'
import type { Locale } from './locale'

test('the panel speaks English, Russian and the ten most spoken languages after them', () => {
  expect([...LOCALES].sort()).toEqual(['ar', 'bn', 'de', 'en', 'es', 'fr', 'hi', 'id', 'pt', 'ru', 'ur', 'zh'])
})

test('a language tag gives its language, whatever its region, script or separator', () => {
  expect(localeOf('en-PL')).toBe('en')
  expect(localeOf('pt-BR')).toBe('pt')
  expect(localeOf('zh_Hans_CN')).toBe('zh')
  expect(localeOf('ru_RU.UTF-8')).toBe('ru')
  expect(localeOf('DE')).toBe('de')
})

test('a language name gives its language, in English or in the language itself', () => {
  expect(localeOf('russian')).toBe('ru')
  expect(localeOf('Русский')).toBe('ru')
  expect(localeOf(' Español ')).toBe('es')
  expect(localeOf('中文')).toBe('zh')
  expect(localeOf('Bahasa Indonesia')).toBe('id')
  expect(localeOf('العربية')).toBe('ar')
})

test('a language the panel does not speak, or no language at all, gives none', () => {
  expect(localeOf('ja-JP')).toBeUndefined()
  expect(localeOf('klingon')).toBeUndefined()
  expect(localeOf('')).toBeUndefined()
  expect(localeOf(undefined)).toBeUndefined()
  expect(localeOf(42)).toBeUndefined()
})

test('the mod\'s option wins over Claude Code\'s setting and the system', () => {
  expect(pickLocale({ option: 'de', setting: 'russian', system: 'fr-FR' })).toBe('de')
})

test('with the option on auto, Claude Code\'s setting comes first, then the system, then English', () => {
  expect(pickLocale({ option: 'auto', setting: 'russian', system: 'fr-FR' })).toBe('ru')
  expect(pickLocale({ option: 'auto', setting: undefined, system: 'fr-FR' })).toBe('fr')
  expect(pickLocale({ option: 'auto', setting: 'japanese', system: 'es-MX' })).toBe('es')
  expect(pickLocale({ option: 'auto', setting: undefined, system: 'ja-JP' })).toBe('en')
  expect(pickLocale({})).toBe('en')
})

test('an option the panel does not know counts as auto', () => {
  expect(pickLocale({ option: 'xx', setting: 'hindi' })).toBe('hi')
})

// What each word that takes arguments is said with in these tests.
const SAMPLE: Record<string, unknown[]> = {
  waits: ['#7'],
  'note.unreadable': ['o/r'],
  'note.failed': ['o/r'],
  'note.cut': ['o/r', 300],
  'note.foreign': ['o/r', 7, ['x/y#1']],
  updated: ['14:02'],
  stale: ['14:02'],
  wave: [2],
  tickets: [3],
}

// Every leaf of a dictionary keyed by its path ("status.done", "note.cut"),
// a word that takes arguments said with its sample.
function leaves(value: unknown, path = ''): [string, string][] {
  if (typeof value === 'string') {
    return [[path, value]]
  }
  if (typeof value === 'function') {
    const sample = SAMPLE[path]
    if (sample === undefined) {
      throw new Error(`no sample arguments for ${path}`)
    }

    return [[path, String((value as (...args: unknown[]) => unknown)(...sample))]]
  }

  return Object.entries(value as Record<string, unknown>).flatMap(([key, inner]) => leaves(inner, path === '' ? key : `${path}.${key}`))
}

test('every language has every word the English one has, none of them empty', () => {
  const keys = leaves(DICTIONARIES.en).map(([path]) => path)
  for (const locale of LOCALES) {
    const words = leaves(DICTIONARIES[locale])
    expect([locale, words.map(([path]) => path)]).toEqual([locale, keys])
    for (const [path, text] of words) {
      expect([locale, path, text.trim() === '' || text.includes('undefined')]).toEqual([locale, path, false])
    }
  }
})

test('no language but Russian is left with Russian words', () => {
  const cyrillic = /[А-Яа-яЁё]/
  for (const locale of LOCALES.filter(each => each !== 'ru')) {
    const russian = leaves(DICTIONARIES[locale]).filter(([, text]) => cyrillic.test(text))
    expect([locale, russian]).toEqual([locale, []])
  }
})

test('each language says the count of tickets in the form that fits it', () => {
  const tickets = (locale: Locale, counts: number[]): string[] => counts.map(n => DICTIONARIES[locale].tickets(n))
  expect(tickets('en', [1, 2])).toEqual(['1 ticket', '2 tickets'])
  expect(tickets('ru', [1, 3, 11, 22, 25])).toEqual(['1 тикет', '3 тикета', '11 тикетов', '22 тикета', '25 тикетов'])
  expect(tickets('fr', [1, 2])).toEqual(['1 ticket', '2 tickets'])
  expect(tickets('de', [1, 2])).toEqual(['1 Ticket', '2 Tickets'])
  expect(tickets('ar', [1, 2, 3, 10, 11, 103])).toEqual(['تذكرة واحدة', 'تذكرتان', '3 تذاكر', '10 تذاكر', '11 تذكرة', '103 تذاكر'])
  expect(tickets('zh', [4])).toEqual(['4 个工单'])
})
