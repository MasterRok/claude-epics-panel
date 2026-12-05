// Test helper: the kit's `test`, with the panel in Russian unless the test
// names another language in its options. The drawing tests were written
// against the Russian words; the language tests choose their own.
import { test as kitTest } from 'claude-code/testing'
import type { TestBody, TestOptions, TestRest } from 'claude-code/testing'

import { localeOf } from './i18n/locale'
import { setLocale } from './text'

export function test(name: string, ...rest: TestRest): void {
  const [given, body]: [TestOptions, TestBody] = rest.length === 1 ? [{}, rest[0]] : [rest[0], rest[1]]
  const options: TestOptions = { ...given, options: { language: 'ru', ...given.options } }

  kitTest(name, options, ($, on) => {
    // The test file's own copy of the words follows the plugin's language too.
    setLocale(localeOf(options.options?.language) ?? 'en')

    return body($, on)
  })
}
