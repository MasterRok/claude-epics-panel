import { expect } from 'claude-code/testing'

import { test } from './test-kit'
import { blockerName, fitTitle } from './text'

test('a long title is cut to the width with an ellipsis', () => {
  expect(fitTitle('Каталог уведомлений: типы, категории, важность', 12)).toBe('Каталог уве…')
  expect(fitTitle('Короткий', 12)).toBe('Короткий')
  expect(fitTitle('Ровно двенадцать', 16)).toBe('Ровно двенадцать')
})

test('a blocker is named by number in its epic\'s repository, with its repository elsewhere', () => {
  expect(blockerName({ repo: 'o/r', number: 7, isOpen: true }, 'o/r')).toBe('#7')
  expect(blockerName({ repo: 'o/other', number: 7, isOpen: true }, 'o/r')).toBe('o/other#7')
})
