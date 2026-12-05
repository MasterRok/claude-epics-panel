// Made-up test data shaped like a real epic: a wayfinder map, its tickets and the sessions on them.
import type { Epic, SessionRow, Ticket } from './model'

const SHOP = 'acme/shop'
const CLOSED_723 = new Set([724, 725])

function ticket723(number: number, title: string, label: string, blockedBy: number[]): Ticket {
  return {
    number,
    title,
    isOpen: !CLOSED_723.has(number),
    labels: [label, 'notifications'],
    blockers: blockedBy.map(blocker => ({ repo: SHOP, number: blocker, isOpen: !CLOSED_723.has(blocker) })),
  }
}

// acme/shop#723, a wayfinder map with 2 of 8 tickets closed.
export function epic723(): Epic {
  return {
    repo: SHOP,
    number: 723,
    title: 'Уведомления о заказах',
    labels: ['wayfinder:map', 'notifications'],
    tickets: [
      ticket723(724, 'Канал событий: подписка, переподключение', 'wayfinder:research', []),
      ticket723(725, 'Опись событий заказа', 'wayfinder:research', []),
      ticket723(726, 'Каталог уведомлений: типы, категории, важность', 'wayfinder:grilling', [725]),
      ticket723(727, 'Живое обновление корзины', 'wayfinder:grilling', [725, 724]),
      ticket723(728, 'Конфликт правок: версия заказа, ответ 409', 'wayfinder:grilling', [725]),
      ticket723(729, 'Хранение уведомлений: срок и прочтение', 'wayfinder:grilling', [726, 724]),
      ticket723(730, 'Панель уведомлений в профиле', 'wayfinder:prototype', [728, 726]),
      ticket723(731, 'Спека и ADR: уведомления', 'wayfinder:task', [730, 729, 728, 727, 726, 725, 724]),
    ],
  }
}

// An orchestrator and the two ticket sessions it started for epic 723.
export function sessions723(): SessionRow[] {
  const at = '2026-12-05T10:00:00.000Z'

  return [
    { id: 'orch', title: 'Оркестратор: уведомления', cwd: '/w/shop', state: 'idle', isArchived: false, lastActivityAt: at },
    { id: 's726', title: '#726 Каталог уведомлений', cwd: '/w/shop', state: 'working', isArchived: false, startedBy: 'orch', lastActivityAt: at },
    {
      id: 's727',
      title: '#727 Живое обновление корзины',
      cwd: '/w/shop',
      state: 'needs_input',
      isArchived: false,
      startedBy: 'orch',
      link: 'claude://claude.ai/epitaxy/s727',
      lastActivityAt: at,
    },
  ]
}
