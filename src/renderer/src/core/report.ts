import { formatMoney } from './quantities'
import type { AuditEntry, Clash, ClashGroup, Element, ProjectDoc, QuantityReport } from './types'

export interface ReportFacts {
  project: { name: string; number: string; client: string }
  generated: string
  elements: number
  clashes: { open: number; hard: number; clearance: number; resolved: number; ignored: number }
  groups: { title: string; clashes: number; cause: string }[]
  decisions: { time: string; user: string; action: string; detail: string; reason?: string; cost?: string }[]
  cost: { currency: string; low: number; high: number; gaps: number }
}

export function collectFacts(doc: ProjectDoc, clashes: Clash[], groups: ClashGroup[], audit: AuditEntry[], qto: QuantityReport, elements: Element[]): ReportFacts {
  const open = clashes.filter((c) => c.status === 'open')
  const cur = doc.rateCard.currency
  return {
    project: { name: doc.info.name, number: doc.info.number, client: doc.info.client },
    generated: new Date().toISOString().slice(0, 16).replace('T', ' '),
    elements: elements.length,
    clashes: {
      open: open.length,
      hard: open.filter((c) => c.type === 'hard').length,
      clearance: open.filter((c) => c.type === 'clearance').length,
      resolved: clashes.filter((c) => c.status === 'resolved').length,
      ignored: clashes.filter((c) => c.status === 'ignored').length
    },
    groups: groups.map((g) => ({ title: g.title, clashes: g.clashIds.length, cause: g.cause })),
    decisions: audit
      .filter((a) => a.action.startsWith('fix.'))
      .map((a) => ({
        time: a.time.slice(0, 16).replace('T', ' '),
        user: a.user,
        action: a.action === 'fix.accepted' ? 'accepted' : 'rejected',
        detail: a.detail,
        reason: a.reason,
        cost: a.costDelta ? `${formatMoney(a.costDelta.low, cur)} – ${formatMoney(a.costDelta.high, cur)}` : undefined
      })),
    cost: { currency: cur, low: qto.totalLow, high: qto.totalHigh, gaps: qto.gaps.length }
  }
}

/** Template report used offline; the AI writes a fuller one when a model is configured. */
export function templateReport(f: ReportFacts, lang: 'en' | 'ar'): string {
  const m = (n: number) => formatMoney(n, f.cost.currency, lang)
  if (lang === 'ar') {
    return [
      `# تقرير التنسيق — ${f.project.name}`,
      `رقم المشروع: ${f.project.number || '—'} · العميل: ${f.project.client || '—'} · التاريخ: ${f.generated}`,
      `## الملخص`,
      `يحتوي النموذج على ${f.elements} عنصراً. توجد ${f.clashes.open} تعارضات مفتوحة (${f.clashes.hard} تعارض صلب و${f.clashes.clearance} تعارض خلوص)، مجمّعة في ${f.groups.length} مشكلة. تم حل ${f.clashes.resolved} وتجاهل ${f.clashes.ignored}.`,
      `## المشكلات المفتوحة`,
      ...(f.groups.length ? f.groups.map((g) => `- **${g.title}** (${g.clashes}): ${g.cause}`) : ['- لا توجد مشكلات مفتوحة.']),
      `## القرارات`,
      ...(f.decisions.length ? f.decisions.map((d) => `- ${d.time} · ${d.user} · ${d.action === 'accepted' ? 'قبول' : 'رفض'}: ${d.detail}${d.reason ? ` — السبب: ${d.reason}` : ''}${d.cost ? ` — أثر التكلفة: ${d.cost}` : ''}`) : ['- لم تُتخذ قرارات بعد.']),
      `## التكلفة`,
      `التكلفة التقديرية للنموذج بين ${m(f.cost.low)} و${m(f.cost.high)}. هناك ${f.cost.gaps} بند غير مغطى في جدول الأسعار، وهي مدرجة دون تخمين.`
    ].join('\n\n')
  }
  return [
    `# Coordination report — ${f.project.name}`,
    `Project ${f.project.number || '—'} · Client ${f.project.client || '—'} · ${f.generated}`,
    `## Summary`,
    `The model has ${f.elements} elements. There are ${f.clashes.open} open clashes (${f.clashes.hard} hard, ${f.clashes.clearance} clearance), grouped into ${f.groups.length} problems. ${f.clashes.resolved} have been resolved and ${f.clashes.ignored} ignored.`,
    `## Open problems`,
    ...(f.groups.length ? f.groups.map((g) => `- **${g.title}** (${g.clashes}): ${g.cause}`) : ['- No open problems.']),
    `## Decisions`,
    ...(f.decisions.length ? f.decisions.map((d) => `- ${d.time} · ${d.user} · ${d.action}: ${d.detail}${d.reason ? ` — reason: ${d.reason}` : ''}${d.cost ? ` — cost impact: ${d.cost}` : ''}`) : ['- No decisions recorded yet.']),
    `## Cost`,
    `Estimated model cost is ${m(f.cost.low)} to ${m(f.cost.high)}. ${f.cost.gaps} lines are not covered by the rate card and are listed rather than guessed.`
  ].join('\n\n')
}
