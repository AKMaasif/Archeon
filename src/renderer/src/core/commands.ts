import { z } from 'zod'
import type { Category, Element, Level } from './types'
import { CATEGORIES } from './types'

/**
 * Structured command schema. Both the offline parser and the language model must
 * produce one of these; it is validated, previewed to the user, and run only after
 * confirmation.
 */
export const FilterSchema = z.object({
  categories: z.array(z.enum(CATEGORIES as [Category, ...Category[]])).optional(),
  system: z.string().optional(),
  level: z.string().optional(),
  tags: z.array(z.string()).optional()
})
export type Filter = z.infer<typeof FilterSchema>

export const CommandSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('select'), filter: FilterSchema }),
  z.object({ action: z.literal('isolate'), filter: FilterSchema }),
  z.object({ action: z.literal('hide'), filter: FilterSchema }),
  z.object({ action: z.literal('show_all') }),
  z.object({ action: z.literal('zoom'), filter: FilterSchema }),
  z.object({ action: z.literal('run_clash') }),
  z.object({ action: z.literal('show_clashes'), a: FilterSchema.optional(), b: FilterSchema.optional() }),
  z.object({ action: z.literal('move'), filter: FilterSchema, delta: z.tuple([z.number(), z.number(), z.number()]) }),
  z.object({ action: z.literal('set_property'), filter: FilterSchema, property: z.enum(['material', 'system', 'name']), value: z.string() }),
  z.object({ action: z.literal('quantities'), filter: FilterSchema.optional() }),
  z.object({ action: z.literal('report'), language: z.enum(['en', 'ar']) }),
  z.object({ action: z.literal('view'), view: z.enum(['top', 'front', 'right', 'iso']) })
])
export type Command = z.infer<typeof CommandSchema>

/** Commands that change the model need an explicit confirmation. */
export const MUTATING = new Set<Command['action']>(['move', 'set_property'])

// ---------- Offline bilingual parser ----------

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩'
export function normalise(text: string): string {
  return text
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
    .replace(/[إأآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة(\s|$)/g, 'ه$1')
    .replace(/[\u064B-\u0652]/g, '') // diacritics
    .toLowerCase()
    .trim()
}

const CAT_WORDS: [Category, string[]][] = [
  ['pipe', ['pipe', 'pipes', 'piping', 'branch', 'branches', 'انبوب', 'انابيب', 'مواسير', 'ماسوره', 'انابيب']],
  ['duct', ['duct', 'ducts', 'ductwork', 'مجري', 'مجاري', 'دكت', 'قناه', 'قنوات']],
  ['tray', ['tray', 'trays', 'cable tray', 'cable trays', 'حامل', 'حوامل', 'حوامل الكابلات', 'مسار كابلات']],
  ['beam', ['beam', 'beams', 'كمره', 'كمرات', 'جسر', 'جسور']],
  ['column', ['column', 'columns', 'عمود', 'اعمده']],
  ['slab', ['slab', 'slabs', 'floor slab', 'بلاطه', 'بلاطات', 'سقف']],
  ['wall', ['wall', 'walls', 'جدار', 'جدران', 'حائط']],
  ['equipment', ['equipment', 'unit', 'units', 'pump', 'pumps', 'ahu', 'معدات', 'معده', 'مضخه', 'وحده']]
]

/** Engineering glossary: Arabic terms → system names used in the model. Tags are never translated. */
export const SYSTEM_GLOSSARY: [string, string[]][] = [
  ['Drainage', ['drainage', 'drain', 'تصريف', 'صرف']],
  ['Chilled water', ['chilled water', 'chw', 'مياه مبرده', 'ماء مبرد', 'تبريد']],
  ['Fire sprinkler', ['sprinkler', 'sprinklers', 'fire', 'رشاش', 'رشاشات', 'مرشات', 'حريق', 'اطفاء']],
  ['Supply air', ['supply air', 'supply', 'هواء الامداد', 'تغذيه هواء', 'امداد']],
  ['Extract air', ['extract air', 'exhaust', 'extract', 'هواء العادم', 'شفط', 'طرد']],
  ['LV power', ['power', 'lv', 'electrical', 'كهرباء', 'قوي']],
  ['Structure', ['structure', 'structural', 'انشائي', 'خرسانه']]
]

const ACTIONS: [Command['action'], string[]][] = [
  ['run_clash', ['run clash', 'detect clash', 'check clash', 'find clash', 'run check', 'افحص التعارض', 'شغل فحص', 'اكتشف التعارض', 'فحص التعارضات', 'تشغيل فحص']],
  ['show_clashes', ['clash', 'clashes', 'conflict', 'conflicts', 'collision', 'تعارض', 'تعارضات', 'تصادم', 'تداخل', 'تداخلات']],
  ['show_all', ['show all', 'show everything', 'unhide', 'reset view', 'اظهر الكل', 'اظهار الكل', 'عرض الكل']],
  ['isolate', ['isolate', 'only show', 'show only', 'عزل', 'اعزل', 'اظهر فقط']],
  ['hide', ['hide', 'اخف', 'اخفاء', 'اخفي']],
  ['move', ['move', 'shift', 'raise', 'lower', 'lift', 'drop', 'حرك', 'تحريك', 'انقل', 'ارفع', 'اخفض', 'انزل']],
  ['zoom', ['zoom', 'go to', 'find', 'locate', 'focus', 'كبر', 'انتقل', 'اذهب', 'ابحث', 'حدد موقع']],
  ['quantities', ['quantity', 'quantities', 'takeoff', 'take-off', 'boq', 'cost', 'price', 'كميات', 'الكميات', 'حصر', 'تكلفه', 'التكلفه', 'سعر']],
  ['report', ['report', 'summary', 'تقرير', 'ملخص']],
  ['view', ['top view', 'plan view', 'front view', 'side view', 'right view', 'iso', '3d view', 'منظر علوي', 'مسقط', 'منظر امامي', 'منظر جانبي', 'منظور']],
  ['set_property', ['set material', 'change material', 'set system', 'rename', 'غير الماده', 'غير النظام']],
  ['select', ['select', 'pick', 'highlight', 'show', 'اختر', 'حدد', 'اظهر', 'اعرض']]
]

const TAG_RE = /\b[a-z]{1,4}-\d{1,3}[a-z]?(?:-[a-z0-9]{1,3})?\b/gi

function matchCategories(t: string): Category[] {
  const found = new Set<Category>()
  for (const [cat, words] of CAT_WORDS) if (words.some((w) => hasWord(t, w))) found.add(cat)
  return [...found]
}

function hasWord(t: string, w: string): boolean {
  // Arabic words may carry the article "ال" or prefixes "و/ب/ل"; match by inclusion.
  if (/[\u0600-\u06FF]/.test(w)) return t.includes(w)
  return new RegExp(`(^|[^a-z])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z])`).test(t)
}

function matchSystem(t: string, elements: Element[]): string | undefined {
  for (const [sys, words] of SYSTEM_GLOSSARY) if (words.some((w) => hasWord(t, w))) return sys
  const systems = [...new Set(elements.map((e) => e.system))]
  return systems.find((s) => s && t.includes(s.toLowerCase()))
}

function matchLevel(t: string, levels: Level[]): string | undefined {
  for (const l of levels) if (t.includes(l.name.toLowerCase()) || t.includes(l.id.toLowerCase())) return l.id
  if (/ground|الارضي/.test(t)) return levels.find((l) => l.elevation === 0)?.id
  const m = t.match(/(?:level|lvl|floor|المستوي|الطابق|طابق|مستوي)\s*(\d+)/)
  if (m) {
    const n = Number(m[1])
    const sorted = [...levels].sort((a, b) => a.elevation - b.elevation)
    return (sorted.find((l) => l.id.endsWith(String(n).padStart(2, '0'))) ?? sorted[n])?.id
  }
  return undefined
}

function matchTags(raw: string, elements: Element[]): string[] {
  const tags = new Set(elements.map((e) => e.tag.toLowerCase()))
  return [...raw.matchAll(TAG_RE)].map((m) => m[0].toLowerCase()).filter((x) => tags.has(x))
}

/** Remove element tags so that "CHW-01" is not read as a system or a distance. */
const stripTags = (t: string) => t.replace(TAG_RE, ' ')

function filterFrom(tIn: string, raw: string, elements: Element[], levels: Level[]): Filter {
  const f: Filter = {}
  const tags = matchTags(raw, elements)
  if (tags.length) f.tags = tags.map((x) => elements.find((e) => e.tag.toLowerCase() === x)!.tag)
  const t = stripTags(tIn)
  const cats = matchCategories(t)
  if (cats.length) f.categories = cats
  const sys = matchSystem(t, elements)
  if (sys) f.system = sys
  const lvl = matchLevel(t, levels)
  if (lvl) f.level = lvl
  return f
}

function parseDelta(t: string): [number, number, number] | undefined {
  const m = t.match(/(-?\d+(?:\.\d+)?)\s*(mm|مم|ملم|cm|سم|m|م)?(?![a-z])/)
  if (!m) return undefined
  let v = Number(m[1])
  const unit = m[2] ?? 'mm'
  if (unit === 'mm' || unit === 'مم' || unit === 'ملم') v /= 1000
  else if (unit === 'cm' || unit === 'سم') v /= 100
  const down = /\b(down|lower|drop)\b|اسفل|للاسفل|اخفض|انزل/.test(t)
  const east = /\b(east|right|\+x)\b|شرق|يمين/.test(t)
  const west = /\b(west|left|-x)\b|غرب|يسار/.test(t)
  const north = /\b(north|\+y)\b|شمال/.test(t)
  const south = /\b(south|-y)\b|جنوب/.test(t)
  if (east) return [v, 0, 0]
  if (west) return [-v, 0, 0]
  if (north) return [0, v, 0]
  if (south) return [0, -v, 0]
  return [0, 0, down ? -Math.abs(v) : v]
}

export interface ParseResult {
  command?: Command
  language: 'en' | 'ar'
  confidence: number
  error?: string
}

export function detectLanguage(text: string): 'en' | 'ar' {
  return /[\u0600-\u06FF]/.test(text) ? 'ar' : 'en'
}

/** Rule-based parser, used offline and as a fallback when no AI model is configured. */
export function parseCommand(text: string, elements: Element[], levels: Level[]): ParseResult {
  const language = detectLanguage(text)
  const t = normalise(text)
  if (!t) return { language, confidence: 0, error: 'empty' }
  let action: Command['action'] | undefined
  const bare = stripTags(t)
  for (const [a, words] of ACTIONS) {
    if (words.some((w) => hasWord(bare, normalise(w)))) {
      action = a
      break
    }
  }
  if (!action) {
    if (matchTags(text, elements).length) action = 'zoom'
    else return { language, confidence: 0, error: 'unknown' }
  }

  const ar = language === 'ar'
  let cmd: Command
  switch (action) {
    case 'show_clashes': {
      // "between X and Y" / "بين X و Y"
      const m = t.match(/between (.+?) and (.+)$/) ?? t.match(/بين (.+?) و\s*(.+)$/)
      if (m) cmd = { action, a: filterFrom(m[1], m[1], elements, levels), b: filterFrom(m[2], m[2], elements, levels) }
      else {
        const f = filterFrom(t, text, elements, levels)
        cmd = Object.keys(f).length ? { action, a: f } : { action }
      }
      const lvl = matchLevel(t, levels)
      if (lvl && cmd.a) cmd.a.level = lvl
      if (lvl && cmd.b) cmd.b.level = lvl
      break
    }
    case 'run_clash':
    case 'show_all':
      cmd = { action }
      break
    case 'quantities': {
      const f = filterFrom(t, text, elements, levels)
      cmd = Object.keys(f).length ? { action, filter: f } : { action }
      break
    }
    case 'report':
      cmd = { action, language: /arabic|عربي|بالعربيه/.test(t) || ar ? 'ar' : 'en' }
      break
    case 'view': {
      const view = /top|plan|علوي|مسقط/.test(t) ? 'top' : /front|امامي/.test(t) ? 'front' : /side|right|جانبي/.test(t) ? 'right' : 'iso'
      cmd = { action, view }
      break
    }
    case 'move': {
      const delta = parseDelta(stripTags(t))
      const filter = filterFrom(t, text, elements, levels)
      if (!delta) return { language, confidence: 0.2, error: 'distance' }
      cmd = { action, filter, delta }
      break
    }
    case 'set_property': {
      const m = text.match(/(?:to|الي|إلى|الى)\s+(.+)$/i)
      const property = /system|النظام/.test(t) ? 'system' : /rename|name|اسم/.test(t) ? 'name' : 'material'
      if (!m) return { language, confidence: 0.2, error: 'value' }
      cmd = { action, filter: filterFrom(t, text, elements, levels), property, value: m[1].trim() }
      break
    }
    default:
      cmd = { action, filter: filterFrom(t, text, elements, levels) } as Command
  }
  const parsed = CommandSchema.safeParse(cmd)
  if (!parsed.success) return { language, confidence: 0, error: 'schema' }
  // Commands acting on elements need at least one filter term.
  if ('filter' in cmd && cmd.filter && !Object.keys(cmd.filter).length && action !== 'quantities') {
    return { language, confidence: 0.3, command: parsed.data, error: 'nofilter' }
  }
  return { language, command: parsed.data, confidence: 0.8 }
}

export function matchFilter(el: Element, f: Filter | undefined): boolean {
  if (!f) return true
  if (f.tags?.length && !f.tags.some((t) => t.toLowerCase() === el.tag.toLowerCase())) return false
  if (f.categories?.length && !f.categories.includes(el.category)) return false
  if (f.system && el.system.toLowerCase() !== f.system.toLowerCase()) return false
  if (f.level && el.level !== f.level) return false
  return true
}

/** Human-readable preview of a command, shown before it runs. */
export function describeCommand(c: Command, lang: 'en' | 'ar', levels: Level[]): string {
  const lv = (id?: string) => levels.find((l) => l.id === id)?.name ?? id
  const f = (x?: Filter) => {
    if (!x) return lang === 'ar' ? 'كل العناصر' : 'all elements'
    const parts: string[] = []
    if (x.tags?.length) parts.push(x.tags.join(', '))
    if (x.system) parts.push(x.system)
    if (x.categories?.length) parts.push(x.categories.map((c2) => (lang === 'ar' ? CAT_AR[c2] : c2 + 's')).join('/'))
    if (x.level) parts.push((lang === 'ar' ? 'في ' : 'on ') + lv(x.level))
    return parts.join(' ') || (lang === 'ar' ? 'كل العناصر' : 'all elements')
  }
  const mm = (v: number) => `${Math.round(v * 1000)} mm`
  if (lang === 'ar') {
    switch (c.action) {
      case 'select': return `تحديد ${f(c.filter)}`
      case 'isolate': return `عزل ${f(c.filter)}`
      case 'hide': return `إخفاء ${f(c.filter)}`
      case 'show_all': return 'إظهار كل العناصر'
      case 'zoom': return `الانتقال إلى ${f(c.filter)}`
      case 'run_clash': return 'تشغيل فحص التعارضات'
      case 'show_clashes': return `عرض التعارضات بين ${f(c.a)} و ${f(c.b)}`
      case 'move': return `تحريك ${f(c.filter)} بمقدار (${c.delta.map(mm).join('، ')})`
      case 'set_property': return `تغيير ${c.property} لـ ${f(c.filter)} إلى «${c.value}»`
      case 'quantities': return `حصر الكميات والتكلفة لـ ${f(c.filter)}`
      case 'report': return `إعداد تقرير ${c.language === 'ar' ? 'بالعربية' : 'بالإنجليزية'}`
      case 'view': return `تغيير المنظر إلى ${c.view}`
    }
  }
  switch (c.action) {
    case 'select': return `Select ${f(c.filter)}`
    case 'isolate': return `Isolate ${f(c.filter)}`
    case 'hide': return `Hide ${f(c.filter)}`
    case 'show_all': return 'Show all elements'
    case 'zoom': return `Zoom to ${f(c.filter)}`
    case 'run_clash': return 'Run clash detection'
    case 'show_clashes': return `Show clashes between ${f(c.a)} and ${f(c.b)}`
    case 'move': return `Move ${f(c.filter)} by (${c.delta.map(mm).join(', ')})`
    case 'set_property': return `Set ${c.property} of ${f(c.filter)} to “${c.value}”`
    case 'quantities': return `Quantities and cost for ${f(c.filter)}`
    case 'report': return `Write a coordination report in ${c.language === 'ar' ? 'Arabic' : 'English'}`
    case 'view': return `Switch to ${c.view} view`
  }
}

export const CAT_AR: Record<Category, string> = {
  wall: 'الجدران',
  slab: 'البلاطات',
  column: 'الأعمدة',
  beam: 'الكمرات',
  pipe: 'الأنابيب',
  duct: 'مجاري الهواء',
  tray: 'حوامل الكابلات',
  equipment: 'المعدات',
  generic: 'العناصر'
}
