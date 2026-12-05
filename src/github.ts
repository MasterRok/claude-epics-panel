// Reading epics through the `gh` CLI: the call to make and what its answer means.
import type { Blocker, Ticket } from './model'

// GitHub prices a query by the `first:` numbers it names, not by what comes
// back. Asking for sub-issues inside a page of issues costs about a hundred
// points a page; these two queries cost about one each.
// Open issues asked for in one page of the list.
export const ISSUES_PER_PAGE = 100

const LIST_QUERY =
  'query($owner:String!,$name:String!,$cursor:String){repository(owner:$owner,name:$name){' +
  `issues(first:${ISSUES_PER_PAGE},after:$cursor,states:OPEN,orderBy:{field:UPDATED_AT,direction:DESC}){` +
  'pageInfo{hasNextPage endCursor} nodes{number title labels(first:10){nodes{name}} subIssuesSummary{total}}}}}'

const TICKET_FIELDS = 'nodes{number title state repository{nameWithOwner} labels(first:10){nodes{name}} blockedBy(first:20){nodes{number state repository{nameWithOwner}}}}'
// The spec reads the first 100 sub-issues of an epic.
const MAX_TICKETS = 100

// "owner/name" of a git remote on github.com; any other host is not ours.
export function repoFromRemote(url: string): string | undefined {
  const match = /(?:^|@|\/\/)github\.com[:/]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(url.trim())
  if (match === null) {
    return undefined
  }

  return `${match[1]}/${match[2]}`
}

function variables(repo: string): string[] {
  const [owner, name] = repo.split('/')

  return ['-f', `owner=${owner}`, '-f', `name=${name}`]
}

// The arguments after "gh" for one page of a repository's open issues.
export function listArgv(repo: string, cursor?: string): string[] {
  const argv = ['api', 'graphql', '-f', `query=${LIST_QUERY}`, ...variables(repo)]
  if (cursor !== undefined) {
    argv.push('-f', `cursor=${cursor}`)
  }

  return argv
}

// The arguments after "gh" for the sub-issues of some epics, each asked for
// only as many as it has.
export function ticketsArgv(repo: string, epics: { number: number; subIssues: number }[]): string[] {
  const parts = epics.map(epic => {
    const number = Math.trunc(epic.number)
    const first = Math.max(1, Math.min(MAX_TICKETS, Math.trunc(epic.subIssues)))

    return `e${number}:issue(number:${number}){subIssues(first:${first}){${TICKET_FIELDS}}}`
  })
  const query = `query($owner:String!,$name:String!){repository(owner:$owner,name:$name){${parts.join(' ')}}}`

  return ['api', 'graphql', '-f', `query=${query}`, ...variables(repo)]
}

type LabelNodes = { nodes?: ({ name: string } | null)[] }
type BlockerNode = { number: number; state: string; repository?: { nameWithOwner?: string } }
type SubIssueNode = { number: number; title: string; state: string; repository?: { nameWithOwner?: string }; labels?: LabelNodes; blockedBy?: { nodes?: (BlockerNode | null)[] } }
type IssueNode = { number: number; title: string; labels?: LabelNodes; subIssuesSummary?: { total?: number } }

function present<T>(nodes: (T | null)[] | undefined): T[] {
  return (nodes ?? []).filter((node): node is T => node !== null && node !== undefined)
}

function labelsOf(labels: LabelNodes | undefined): string[] {
  return present(labels?.nodes).map(label => label.name)
}

export type ListedIssue = { number: number; title: string; labels: string[]; subIssues: number }

// One page of the list: every open issue with the number of its sub-issues.
export function parseListPage(json: string): { issues: ListedIssue[]; nextCursor?: string } {
  const page = JSON.parse(json)?.data?.repository?.issues
  const issues = present<IssueNode>(page?.nodes).map(node => ({
    number: node.number,
    title: node.title,
    labels: labelsOf(node.labels),
    subIssues: node.subIssuesSummary?.total ?? 0,
  }))
  if (page?.pageInfo?.hasNextPage === true && typeof page.pageInfo.endCursor === 'string') {
    return { issues, nextCursor: page.pageInfo.endCursor }
  }

  return { issues }
}

export type ParsedTickets = { byEpic: Map<number, Ticket[]>; foreign: Map<number, string[]> }

// The answer to a tickets request: the sub-issues of each epic it named.
// A ticket is a sub-issue in the epic's own repository; one that lives in
// another is left out (`foreign`, "owner/name#n"), since the panel places
// every ticket, its sessions and its links in the epic's repository.
export function parseTickets(repo: string, json: string): ParsedTickets {
  const repository: Record<string, { subIssues?: { nodes?: (SubIssueNode | null)[] } } | null> = JSON.parse(json)?.data?.repository ?? {}
  const byEpic = new Map<number, Ticket[]>()
  const foreign = new Map<number, string[]>()
  for (const [alias, issue] of Object.entries(repository)) {
    if (issue === null || !/^e\d+$/.test(alias)) {
      continue
    }
    const subs = present(issue.subIssues?.nodes)
    const elsewhere = subs.filter(sub => (sub.repository?.nameWithOwner ?? repo) !== repo)
    if (elsewhere.length > 0) {
      foreign.set(Number(alias.slice(1)), elsewhere.map(sub => `${sub.repository?.nameWithOwner}#${sub.number}`))
    }
    const tickets = subs
      .filter(sub => !elsewhere.includes(sub))
      .map(
      (sub): Ticket => ({
        number: sub.number,
        title: sub.title,
        isOpen: sub.state === 'OPEN',
        labels: labelsOf(sub.labels),
        blockers: present(sub.blockedBy?.nodes).map(
          (blocker): Blocker => ({ repo: blocker.repository?.nameWithOwner ?? repo, number: blocker.number, isOpen: blocker.state === 'OPEN' }),
        ),
      }),
    )
    byEpic.set(Number(alias.slice(1)), tickets)
  }

  return { byEpic, foreign }
}

// The program `gh` is started through: `env` exits 127 when there is no `gh`,
// which a caller can tell from any failure of `gh` itself.
export const GH = ['/usr/bin/env', 'gh']
const NO_SUCH_PROGRAM = 127

// Why a `gh` call failed: the program is not there, it is not signed in, the
// hourly quota is spent, or something about this one call.
export function ghProblem(failure: { exitCode?: number; thrown?: string; stderr?: string }): 'missing' | 'signed-out' | 'rate-limited' | 'other' {
  if (failure.exitCode === NO_SUCH_PROGRAM || (failure.thrown !== undefined && failure.thrown.includes('ENOENT'))) {
    return 'missing'
  }
  if (/gh auth login|not logged in|authentication required/i.test(failure.stderr ?? '')) {
    return 'signed-out'
  }
  if (/rate limit|RATE_LIMITED/i.test(failure.stderr ?? '')) {
    return 'rate-limited'
  }

  return 'other'
}

// True when `gh` says this one repository is not there or not ours to read,
// as opposed to a call that failed for every repository alike.
export function isUnreadableRepo(stderr: string): boolean {
  return /Could not resolve to a Repository|NOT_FOUND|FORBIDDEN|not accessible/i.test(stderr)
}
