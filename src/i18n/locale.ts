// Which language the panel speaks. English, Russian, and the ten most spoken
// languages after them: Mandarin Chinese, Hindi, Spanish, Arabic, French,
// Bengali, Portuguese, Urdu, Indonesian, German.
import { ar } from './ar'
import { bn } from './bn'
import { de } from './de'
import { en } from './en'
import { es } from './es'
import { fr } from './fr'
import { hi } from './hi'
import { id } from './id'
import { pt } from './pt'
import { ru } from './ru'
import type { Strings } from './strings'
import { ur } from './ur'
import { zh } from './zh'

export const DICTIONARIES = { en, ru, zh, hi, es, ar, fr, bn, pt, ur, id, de } satisfies Record<string, Strings>

export type Locale = keyof typeof DICTIONARIES

export const LOCALES = Object.keys(DICTIONARIES) as Locale[]

// The value of the mod's `language` option that follows the person's
// languages instead of naming one.
export const AUTO = 'auto'

// Language names as people write them in Claude Code's `language` setting
// ("russian", "Español", "中文"), in English and in the language itself.
const NAMES: Record<string, Locale> = {
  english: 'en',
  russian: 'ru',
  русский: 'ru',
  chinese: 'zh',
  mandarin: 'zh',
  'simplified chinese': 'zh',
  中文: 'zh',
  简体中文: 'zh',
  汉语: 'zh',
  普通话: 'zh',
  hindi: 'hi',
  हिन्दी: 'hi',
  हिंदी: 'hi',
  spanish: 'es',
  español: 'es',
  espanol: 'es',
  arabic: 'ar',
  العربية: 'ar',
  french: 'fr',
  français: 'fr',
  francais: 'fr',
  bengali: 'bn',
  bangla: 'bn',
  বাংলা: 'bn',
  portuguese: 'pt',
  português: 'pt',
  portugues: 'pt',
  urdu: 'ur',
  اردو: 'ur',
  indonesian: 'id',
  'bahasa indonesia': 'id',
  german: 'de',
  deutsch: 'de',
}

function isLocale(value: string): value is Locale {
  return (LOCALES as string[]).includes(value)
}

// The panel's language for a language tag ("pt-BR", "zh_Hans_CN", "en-PL") or
// a language's name ("Russian", "中文"); `undefined` for one it does not speak.
export function localeOf(value: unknown): Locale | undefined {
  if (typeof value !== 'string') {
    return undefined
  }
  const said = value.trim().toLowerCase()
  if (said === '') {
    return undefined
  }
  const named = NAMES[said]
  if (named !== undefined) {
    return named
  }
  const primary = said.split(/[-_.@]/)[0] ?? ''

  return isLocale(primary) ? primary : undefined
}

export type LocaleSources = {
  // The mod's own `language` option: a locale, or `auto`.
  option?: unknown
  // Claude Code's `language` setting, the language Claude answers in.
  setting?: unknown
  // The operating system's locale.
  system?: unknown
}

// First match wins: the mod's option when it names a language, then Claude
// Code's `language` setting, then the system's locale, then English.
export function pickLocale(sources: LocaleSources): Locale {
  if (sources.option !== AUTO) {
    const chosen = localeOf(sources.option)
    if (chosen !== undefined) {
      return chosen
    }
  }

  return localeOf(sources.setting) ?? localeOf(sources.system) ?? 'en'
}

// The operating system's locale as the engine's `Intl` reports it.
export function systemLocale(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale
  } catch {
    return undefined
  }
}
