// Which session works on which ticket, and which session orchestrates an epic.
import type { PromptSubmitInput } from 'claude-code'

import type { Binding, BindingRule, Epic, SessionRow } from './model'

// The commands the owner's orchestrator starts a session with, and which of
// the links in their arguments is the issue the session works on.
const BRIEF_COMMANDS: Record<string, number> = {
  'mattpocock-skills:implement': 0,
  'mattpocock-skills:wayfinder': 1,
  orchestrator: 0,
}

const ISSUE_LINK = /https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/(\d+)/g

// The issue a session's first prompt names in the arguments of its starting
// command. A link anywhere else in the prompt binds nothing.
export function briefLink(promptText: string): { repo: string; issue: number } | undefined {
  const firstLine = (promptText.split('\n')[0] ?? '').trim()
  const [, name, rest] = /^\/(\S+)\s+(.*)$/.exec(firstLine) ?? []
  if (name === undefined || rest === undefined) {
    return undefined
  }
  const position = BRIEF_COMMANDS[name]
  if (position === undefined) {
    return undefined
  }
  const [, repo, issue] = [...rest.matchAll(ISSUE_LINK)][position] ?? []
  if (repo === undefined || issue === undefined) {
    return undefined
  }

  return { repo, issue: Number(issue) }
}

// A message of the app's `list_events` transcript starts a line with who
// spoke; the lines up to the next such line are its text.
const MESSAGE_START = /^\[(user|assistant|result|system)\] /

// The text of the first message the person (or the starting session) sent,
// as the oldest page of `list_events` shows it.
function firstUserMessage(page: string): string | undefined {
  const lines = page.split('\n')
  const start = lines.findIndex(line => line.startsWith('[user] '))
  if (start === -1) {
    return undefined
  }
  const rest = lines.slice(start + 1)
  const end = rest.findIndex(line => MESSAGE_START.test(line))

  return [(lines[start] as string).slice('[user] '.length), ...(end === -1 ? rest : rest.slice(0, end))].join('\n')
}

// How the app opens the first message of a session another one started: the
// starter's background, then «Task:» on a line of its own and the prompt
// the session was started with under it.
const STARTER_BACKGROUND = 'Background (from the session that started this one):'
const TASK = 'Task:'

// The line a brief is read from in a transcript's first message: a typed
// command is kept in tags, its name and its arguments; a started session's
// prompt is under the last «Task:», as the background comes before it.
function transcriptLine(message: string): string {
  const name = /<command-name>([^<]*)<\/command-name>/.exec(message)?.[1]
  const args = /<command-args>([^<]*)<\/command-args>/.exec(message)?.[1]
  if (name !== undefined) {
    return `${name.startsWith('/') ? name : `/${name}`} ${args ?? ''}`
  }
  const lines = message.split('\n')
  const task = lines.lastIndexOf(TASK)
  if (message.includes(STARTER_BACKGROUND) && task !== -1) {
    return lines.slice(task + 1).join('\n')
  }

  return message
}

// The issue the first message of a session's transcript names as its brief,
// by the rule of `briefLink`, for a session the mod did not hear start: null
// when that message names none, undefined when the page holds no message yet.
export function transcriptBrief(page: string): { repo: string; issue: number } | null | undefined {
  const message = firstUserMessage(page)
  if (message === undefined) {
    return undefined
  }

  return briefLink(transcriptLine(message)) ?? null
}

// Where a prompt comes from when it is no one's typing: the app's own
// notices, other sessions' messages, schedules and plugins. Such a prompt
// is never a session's brief. Origins left out (the person's Enter, the
// desktop app as an SDK host, a coordinator's hand-off) may carry one.
const NOT_TYPED: ReadonlySet<string> = new Set([
  'task-notification',
  'scheduled-trigger',
  'peer',
  'peer-send-message',
  'projects-relay',
  'channel',
  'observer',
  'observer-activity',
  'auto-continuation',
  'slack-ping',
  'plugin',
])

// True for a prompt that may be the brief a session was started with.
export function isTypedPrompt(prompt: Pick<PromptSubmitInput, 'isMeta' | 'origin'>): boolean {
  return prompt.isMeta !== true && !NOT_TYPED.has(prompt.origin.kind)
}

// The line a brief is read from: a command's own name and arguments when the
// prompt runs one, else the text as typed.
export function promptLine(prompt: Pick<PromptSubmitInput, 'text' | 'command'>): string {
  return prompt.command === undefined ? prompt.text : `/${prompt.command.name} ${prompt.command.args}`
}

// How long a stored binding outlives its session's leaving the app's list.
const GONE_FOR_MS = 30 * 24 * 60 * 60 * 1000

// The stored bindings to write back: those of sessions in the app's list
// marked seen now, those of sessions gone from it for 30 days dropped. A
// binding never marked counts as seen now. With no list, all stay as they are.
export function keepBindings(list: Binding[], listed: ReadonlySet<string> | null, now: number): Binding[] {
  if (listed === null) {
    return list
  }

  return list
    .map(binding => ({ ...binding, seenAt: listed.has(binding.sessionId) ? now : (binding.seenAt ?? now) }))
    .filter(binding => now - binding.seenAt <= GONE_FOR_MS)
}

function knownNumbers(epics: Epic[]): Map<string, Set<number>> {
  const known = new Map<string, Set<number>>()
  for (const epic of epics) {
    const numbers = known.get(epic.repo) ?? new Set<number>()
    numbers.add(epic.number)
    for (const ticket of epic.tickets) {
      numbers.add(ticket.number)
    }
    known.set(epic.repo, numbers)
  }

  return known
}

function uniqueAscending(numbers: number[]): number[] {
  return [...new Set(numbers)].sort((a, b) => a - b)
}

export function bindSessions(args: {
  sessions: SessionRow[]
  repoOf: (session: SessionRow) => string | undefined
  epics: Epic[]
  stored: Binding[]
}): Binding[] {
  const known = knownNumbers(args.epics)
  const bindings: Binding[] = []
  for (const session of args.sessions) {
    if (session.isArchived) {
      continue
    }
    const fromBrief = args.stored.filter(binding => binding.sessionId === session.id)
    if (fromBrief.length > 0) {
      bindings.push(...fromBrief)
      continue
    }
    const repo = args.repoOf(session)
    const numbers = repo === undefined ? undefined : known.get(repo)
    if (repo === undefined || numbers === undefined) {
      continue
    }
    const bind = (issues: number[], rule: BindingRule): boolean => {
      const matched = uniqueAscending(issues.filter(issue => numbers.has(issue)))
      bindings.push(...matched.map(issue => ({ sessionId: session.id, repo, issue, rule })))

      return matched.length > 0
    }
    const inTitle = [...session.title.matchAll(/#(\d+)/g)].map(match => Number(match[1]))
    if (bind(inTitle, 'title')) {
      continue
    }
    // Only a number that leads the last part of the branch (`claude/22-…`,
    // `claude/wf-140-…`): a date or a phase number further on is not a ticket.
    const leading = /(?:^|\/)(?:wf-)?(\d+)-[^/]*$/.exec(session.branch ?? '')
    bind(leading === null ? [] : [Number(leading[1])], 'branch')
  }

  return bindings
}

function latest(sessions: SessionRow[]): SessionRow | undefined {
  return [...sessions].sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt))[0]
}

export function orchestratorOf(
  epic: Epic,
  bindings: Binding[],
  sessions: SessionRow[],
): { session: SessionRow; via: 'startedBy' | BindingRule } | undefined {
  const alive = new Map(sessions.filter(session => !session.isArchived).map(session => [session.id, session]))
  const ticketNumbers = new Set(epic.tickets.map(ticket => ticket.number))
  const ticketSessions = new Set(
    bindings.filter(binding => binding.repo === epic.repo && ticketNumbers.has(binding.issue)).map(binding => binding.sessionId),
  )
  // Rule 1: the session that started the sessions of the epic's tickets.
  const started = new Map<string, number>()
  for (const id of ticketSessions) {
    const starter = alive.get(id)?.startedBy
    if (starter !== undefined && alive.has(starter)) {
      started.set(starter, (started.get(starter) ?? 0) + 1)
    }
  }
  const most = Math.max(0, ...started.values())
  const starters = [...started].filter(([, count]) => count === most).map(([id]) => alive.get(id) as SessionRow)
  const starter = latest(starters)
  if (starter !== undefined) {
    return { session: starter, via: 'startedBy' }
  }
  // Rule 2: a session bound to the epic's own number.
  const own = bindings.filter(binding => binding.repo === epic.repo && binding.issue === epic.number)
  const candidate = latest(own.map(binding => alive.get(binding.sessionId)).filter((one): one is SessionRow => one !== undefined))
  if (candidate === undefined) {
    return undefined
  }
  const rule = own.find(binding => binding.sessionId === candidate.id)?.rule ?? 'title'

  return { session: candidate, via: rule }
}
