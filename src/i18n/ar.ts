import type { Strings } from './strings'

// "3 تذاكر": Arabic counts take one form for 1, the dual for 2, a plural for
// 3–10 and the singular again from 11 (by the last two digits).
function ticketsAr(n: number): string {
  if (n === 1) {
    return 'تذكرة واحدة'
  }
  if (n === 2) {
    return 'تذكرتان'
  }
  const lastTwo = n % 100
  if (lastTwo >= 3 && lastTwo <= 10) {
    return `${n} تذاكر`
  }

  return `${n} تذكرة`
}

export const ar: Strings = {
  title: 'الملاحم',
  loading: 'جارٍ التحميل…',
  desktopOnly: 'لوحة الملاحم تعمل فقط في تطبيق Claude لسطح المكتب.',
  opened: 'لوحة الملاحم مفتوحة.',
  status: {
    done: 'منجز',
    needs: 'بانتظارك',
    failed: 'خطأ',
    working: 'قيد العمل',
    unread: 'انتهت، غير مقروءة',
    idle: 'الجلسة خاملة',
    blocked: 'محظور',
    human: 'خطوتك',
    ready: 'جاهز للبدء',
  },
  rule: { brief: 'برابط الموجز', title: 'بالعنوان', branch: 'بالفرع' },
  viaStartedBy: 'بدأت جلسات التذاكر',
  type: { human: 'لك', agent: 'لوكيل', none: '—' },
  waits: blockers => `ينتظر ${blockers}`,
  note: {
    unreadable: repo => `تعذّرت قراءة ${repo}`,
    failed: repo => `تعذّر تحديث ${repo}`,
    cut: (repo, read) => `في ${repo} أكثر من ${read} قضية مفتوحة: قُرئت أول ${read}`,
    foreign: (repo, epic, names) => `#${epic} في ${repo}: لا تُعرض القضايا الفرعية من مستودعات أخرى — ${names.join('، ')}`,
  },
  gh: {
    missing: 'لم يُعثر على gh. ثبّت GitHub CLI: brew install gh',
    'signed-out': 'gh غير مسجّل الدخول إلى GitHub. نفّذ: gh auth login',
    'rate-limited': 'نفد حد طلبات GitHub. ستُحدَّث البيانات بعد إعادة ضبطه.',
    failed: 'تعذّرت قراءة GitHub. المحاولة التالية بعد دقيقة.',
  },
  sessions: 'الجلسات',
  expand: 'ملء النافذة',
  collapse: 'بجانب المحادثة',
  sessionsFailed: 'تعذّر الحصول على قائمة الجلسات: قد تكون حالات الجلسات قديمة.',
  mode: { flow: 'مخطط', board: 'لوحة الموجات' },
  hideDone: 'إخفاء المنجز',
  updated: time => `حُدِّث ${time}`,
  stale: time => `البيانات قديمة، آخر تحديث ${time}`,
  closable: 'يمكن إغلاقها',
  openSession: 'فتح الجلسة',
  orchestrator: 'المنسّق',
  noOrchestrator: 'لا يوجد منسّق',
  empty: 'لا توجد ملاحم مفتوحة. الملحمة قضية مفتوحة لها قضايا فرعية، في مستودع عملت فيه جلسة مؤخرًا.',
  wave: n => `الموجة ${n}`,
  waveState: { now: 'الآن', later: 'لاحقًا', done: 'منجزة' },
  allDone: 'كل التذاكر منجزة — يمكن إغلاق الملحمة.',
  openGithub: 'فتح في GitHub',
  openRefused: 'لم يفتح التطبيق الجلسة. افتحها من الشريط الجانبي أو عبر رابطها:',
  fact: { epic: 'الملحمة', type: 'النوع', status: 'الحالة', waits: 'ينتظر', holds: 'يعيق', session: 'الجلسة' },
  noSession: 'لا يوجد',
  tickets: ticketsAr,
}
