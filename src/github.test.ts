import { expect } from 'claude-code/testing'

import { test } from './test-kit'
import { ghProblem, isUnreadableRepo, listArgv, parseListPage, parseTickets, repoFromRemote, ticketsArgv } from './github'

const LIST = JSON.stringify({
  data: {
    repository: {
      issues: {
        pageInfo: { hasNextPage: true, endCursor: 'c1' },
        nodes: [
          { number: 5, title: 'plain issue', labels: { nodes: [] }, subIssuesSummary: { total: 0 } },
          null,
          { number: 19, title: 'Epic', labels: { nodes: [{ name: 'epic' }] }, subIssuesSummary: { total: 2 } },
        ],
      },
    },
  },
})

const TICKETS = JSON.stringify({
  data: {
    repository: {
      e19: {
        subIssues: {
          nodes: [
            { number: 21, title: 'Set up', state: 'CLOSED', labels: { nodes: [{ name: 'ready-for-human' }] }, blockedBy: { nodes: [] } },
            null,
            {
              number: 22,
              title: 'Try',
              state: 'OPEN',
              labels: { nodes: [] },
              blockedBy: {
                nodes: [
                  { number: 21, state: 'CLOSED', repository: { nameWithOwner: 'o/r' } },
                  { number: 7, state: 'OPEN', repository: { nameWithOwner: 'o/other' } },
                ],
              },
            },
          ],
        },
      },
      e30: null,
    },
  },
})

test('a remote URL names its GitHub repository', () => {
  expect(
    [
      'git@github.com:acme/wiki.git',
      'https://github.com/acme/wiki',
      'https://github.com/acme/wiki.git',
      'ssh://git@github.com/acme/wiki.git',
    ].map(repoFromRemote),
  ).toEqual(['acme/wiki', 'acme/wiki', 'acme/wiki', 'acme/wiki'])
  expect(repoFromRemote('git@gitlab.com:a/b.git')).toBeUndefined()
})

test('a list page gives every open issue with its number of sub-issues', () => {
  expect(parseListPage(LIST)).toEqual({
    nextCursor: 'c1',
    issues: [
      { number: 5, title: 'plain issue', labels: [], subIssues: 0 },
      { number: 19, title: 'Epic', labels: ['epic'], subIssues: 2 },
    ],
  })
})

test('the last page has no cursor, and the cursor is passed on', () => {
  const last = LIST.replace('"hasNextPage":true', '"hasNextPage":false')
  expect(parseListPage(last).nextCursor).toBeUndefined()
  expect(listArgv('o/r', 'c1').slice(-2)).toEqual(['-f', 'cursor=c1'])
  expect(listArgv('o/r').slice(0, 2)).toEqual(['api', 'graphql'])
})

test('the list never asks for sub-issues: that is what makes a page cheap', () => {
  expect(listArgv('o/r').join(' ')).not.toContain('subIssues(')
})

test('tickets are asked for epic by epic, only as many as each has and 100 at most', () => {
  const asked = ticketsArgv('o/r', [
    { number: 19, subIssues: 2 },
    { number: 30, subIssues: 250 },
  ]).join(' ')
  expect(asked).toContain('e19:issue(number:19){subIssues(first:2)')
  expect(asked).toContain('e30:issue(number:30){subIssues(first:100)')
})

test('tickets come back per epic, blockers keep their repository, gaps are passed over', () => {
  expect([...parseTickets('o/r', TICKETS).byEpic]).toEqual([
    [
      19,
      [
        { number: 21, title: 'Set up', isOpen: false, labels: ['ready-for-human'], blockers: [] },
        {
          number: 22,
          title: 'Try',
          isOpen: true,
          labels: [],
          blockers: [
            { repo: 'o/r', number: 21, isOpen: false },
            { repo: 'o/other', number: 7, isOpen: true },
          ],
        },
      ],
    ],
  ])
})

test('tickets ask for each sub-issue\'s repository', () => {
  expect(ticketsArgv('o/r', [{ number: 19, subIssues: 2 }]).join(' ')).toMatch(/subIssues\(first:2\)\{nodes\{number title state repository\{nameWithOwner\}/)
})

test('gh failures are told apart', () => {
  expect(ghProblem({ thrown: "failed to start: ENOENT: no such file or directory, posix_spawn 'gh'" })).toBe('missing')
  expect(ghProblem({ exitCode: 127, stderr: 'env: gh: No such file or directory' })).toBe('missing')
  expect(ghProblem({ stderr: 'To get started with GitHub CLI, please run:  gh auth login' })).toBe('signed-out')
  expect(ghProblem({ stderr: 'GraphQL: API rate limit exceeded for user ID 1.' })).toBe('rate-limited')
  expect(ghProblem({ stderr: 'GraphQL: Could not resolve to a Repository' })).toBe('other')
})

test('a repository gh cannot see is told apart from a failed call', () => {
  expect(isUnreadableRepo("GraphQL: Could not resolve to a Repository with the name 'o/secret'. (repository)")).toBe(true)
  expect(isUnreadableRepo('error connecting to api.github.com')).toBe(false)
})
