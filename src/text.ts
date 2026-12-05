// Every string the panel shows. The UI is Russian; identifiers are English.
import type { BindingRule, Blocker, TicketStatus } from './model'

const status: Record<TicketStatus, string> = {
  done: 'сделано',
  needs: 'ждёт вас',
  failed: 'ошибка',
  working: 'работает',
  unread: 'закончила, не прочитано',
  idle: 'сессия простаивает',
  blocked: 'заблокирован',
  human: 'ваш шаг',
  ready: 'готов к запуску',
}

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

// How a session was matched to its ticket.
const rule: Record<BindingRule, string> = {
  brief: 'по ссылке в брифе',
  title: 'по названию',
  branch: 'по ветке',
}

export const T = {
  title: 'Эпики',
  loading: 'Загрузка…',
  desktopOnly: 'Панель эпиков работает только в десктопном приложении Claude.',
  opened: 'Панель эпиков открыта.',
  status,
  mark,
  color,
  isDim,
  rule,
  viaStartedBy: 'запустила сессии тикетов',
  type: { human: 'для вас', agent: 'для агента', none: '—' },
  waits: (blockers: string): string => `ждёт ${blockers}`,
  note: {
    unreadable: (repo: string): string => `Не удалось прочитать ${repo}`,
    failed: (repo: string): string => `Не удалось обновить ${repo}`,
    cut: (repo: string, read: number): string => `В ${repo} больше ${read} открытых тикетов: прочитаны первые ${read}`,
    foreign: (repo: string, epic: number, names: string[]): string =>
      `#${epic} в ${repo}: подзадачи из других репозиториев не показаны — ${names.join(', ')}`,
  },
  gh: {
    missing: 'Не найден gh. Установите GitHub CLI: brew install gh',
    'signed-out': 'gh не вошёл в GitHub. Выполните: gh auth login',
    'rate-limited': 'Лимит запросов GitHub исчерпан. Данные обновятся после его сброса.',
    failed: 'Не удалось прочитать GitHub. Следующая попытка — через минуту.',
  },
  sessions: 'Сессии',
  openPanel: '▦ Эпики',
  expand: 'На всё окно',
  collapse: 'Сбоку',
  sessionsFailed: 'Не удалось получить список сессий: статусы сессий могут быть устаревшими.',
  mode: { flow: 'Схема', board: 'Доска волн' },
  hideDone: 'скрывать сделанное',
  refresh: '⟳',
  updated: (time: string): string => `обновлено ${time}`,
  stale: (time: string): string => `данные устарели, последнее обновление ${time}`,
  closable: 'можно закрывать',
  openSession: 'Открыть сессию',
  orchestrator: 'Оркестратор',
  noOrchestrator: 'Оркестратора нет',
  empty: 'Открытых эпиков нет. Эпик — это открытый тикет с подзадачами в репозитории, где недавно работала сессия.',
  wave: (n: number): string => `Волна ${n}`,
  waveState: { now: 'сейчас', later: 'впереди', done: 'сделана' },
  allDone: 'Все тикеты сделаны — эпик можно закрывать.',
  // The start block of the flowchart: the epic and what is done of it.
  start: (number: number, title: string, done: number, total: number): string => `#${number} ${title} · ${mark.done} ${done}/${total}`,
  openGithub: 'Открыть в GitHub',
  openRefused: 'Приложение не открыло сессию. Откройте её из боковой панели или по ссылке:',
  close: '×',
  fact: { epic: 'Эпик', type: 'Тип', status: 'Статус', waits: 'Ждёт', holds: 'Держит', session: 'Сессия' },
  noSession: 'нет',
  // Marks of the chosen ticket, of what it waits for and of what it holds.
  chain: { chosen: '▸', up: '↑', down: '↓' },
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

// "3 тикета": the number with the Russian form that fits it.
export function plural(n: number, one: string, few: string, many: string): string {
  const lastTwo = Math.abs(n) % 100
  const last = lastTwo % 10
  if (last === 1 && lastTwo !== 11) {
    return `${n} ${one}`
  }
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) {
    return `${n} ${few}`
  }

  return `${n} ${many}`
}
