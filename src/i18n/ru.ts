import type { Strings } from './strings'

// "3 тикета": the number with the Russian form that fits it.
export function pluralRu(n: number, one: string, few: string, many: string): string {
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

export const ru: Strings = {
  title: 'Эпики',
  loading: 'Загрузка…',
  desktopOnly: 'Панель эпиков работает только в десктопном приложении Claude.',
  opened: 'Панель эпиков открыта.',
  status: {
    done: 'сделано',
    needs: 'ждёт вас',
    failed: 'ошибка',
    working: 'работает',
    unread: 'закончила, не прочитано',
    idle: 'сессия простаивает',
    blocked: 'заблокирован',
    human: 'ваш шаг',
    ready: 'готов к запуску',
  },
  rule: { brief: 'по ссылке в брифе', title: 'по названию', branch: 'по ветке' },
  viaStartedBy: 'запустила сессии тикетов',
  type: { human: 'для вас', agent: 'для агента', none: '—' },
  waits: blockers => `ждёт ${blockers}`,
  note: {
    unreadable: repo => `Не удалось прочитать ${repo}`,
    failed: repo => `Не удалось обновить ${repo}`,
    cut: (repo, read) => `В ${repo} больше ${read} открытых тикетов: прочитаны первые ${read}`,
    foreign: (repo, epic, names) => `#${epic} в ${repo}: подзадачи из других репозиториев не показаны — ${names.join(', ')}`,
  },
  gh: {
    missing: 'Не найден gh. Установите GitHub CLI: brew install gh',
    'signed-out': 'gh не вошёл в GitHub. Выполните: gh auth login',
    'rate-limited': 'Лимит запросов GitHub исчерпан. Данные обновятся после его сброса.',
    failed: 'Не удалось прочитать GitHub. Следующая попытка — через минуту.',
  },
  sessions: 'Сессии',
  expand: 'На всё окно',
  collapse: 'Сбоку',
  sessionsFailed: 'Не удалось получить список сессий: статусы сессий могут быть устаревшими.',
  mode: { flow: 'Схема', board: 'Доска волн' },
  hideDone: 'скрывать сделанное',
  updated: time => `обновлено ${time}`,
  stale: time => `данные устарели, последнее обновление ${time}`,
  closable: 'можно закрывать',
  openSession: 'Открыть сессию',
  orchestrator: 'Оркестратор',
  noOrchestrator: 'Оркестратора нет',
  empty: 'Открытых эпиков нет. Эпик — это открытый тикет с подзадачами в репозитории, где недавно работала сессия.',
  wave: n => `Волна ${n}`,
  waveState: { now: 'сейчас', later: 'впереди', done: 'сделана' },
  allDone: 'Все тикеты сделаны — эпик можно закрывать.',
  openGithub: 'Открыть в GitHub',
  openRefused: 'Приложение не открыло сессию. Откройте её из боковой панели или по ссылке:',
  fact: { epic: 'Эпик', type: 'Тип', status: 'Статус', waits: 'Ждёт', holds: 'Держит', session: 'Сессия' },
  noSession: 'нет',
  tickets: n => pluralRu(n, 'тикет', 'тикета', 'тикетов'),
}
