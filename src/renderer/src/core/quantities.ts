import { elementArea, elementVolume, sizeKey, sweepLength } from './geometry'
import type { Category, Element, QuantityLine, QuantityReport, RateCard, RateItem, Unit } from './types'

/** How each category is measured, following common BOQ practice. */
export const MEASURE: Record<Category, Unit> = {
  wall: 'm2',
  slab: 'm3',
  column: 'm3',
  beam: 'm3',
  pipe: 'm',
  duct: 'm2',
  tray: 'm',
  equipment: 'nr',
  generic: 'nr'
}

export function measure(el: Element, unit: Unit): number {
  switch (unit) {
    case 'm':
      return el.geometry.kind === 'sweep' ? sweepLength(el.geometry) : 0
    case 'm2':
      return elementArea(el)
    case 'm3':
      return elementVolume(el)
    case 'nr':
      return 1
  }
}

const norm = (s?: string) => (s ?? '').trim().toLowerCase()

export function findRate(card: RateCard, line: Pick<QuantityLine, 'category' | 'size' | 'material' | 'unit'>): RateItem | undefined {
  // Most specific match wins: category + size + material, then fewer matchers.
  const candidates = card.items.filter(
    (r) =>
      r.category === line.category &&
      r.unit === line.unit &&
      (!r.size || norm(r.size) === norm(line.size)) &&
      (!r.material || norm(r.material) === norm(line.material))
  )
  return candidates.sort((a, b) => Number(!!b.size) + Number(!!b.material) - (Number(!!a.size) + Number(!!a.material)))[0]
}

export function takeoff(elements: Element[], card: RateCard): QuantityReport {
  const lines = new Map<string, QuantityLine>()
  for (const el of elements) {
    const unit = MEASURE[el.category]
    const size = sizeKey(el)
    const material = el.material || '-'
    const key = `${el.category}|${size}|${material}|${unit}`
    let line = lines.get(key)
    if (!line) {
      line = {
        key,
        category: el.category,
        description: `${el.category[0].toUpperCase()}${el.category.slice(1)} ${size}, ${material}`,
        size,
        material,
        unit,
        quantity: 0,
        elementIds: []
      }
      lines.set(key, line)
    }
    line.quantity += measure(el, unit)
    line.elementIds.push(el.id)
  }
  let totalLow = 0
  let totalHigh = 0
  const gaps: QuantityLine[] = []
  const out = [...lines.values()].sort((a, b) => a.key.localeCompare(b.key))
  for (const line of out) {
    line.quantity = Math.round(line.quantity * 1000) / 1000
    const rate = findRate(card, line)
    if (rate) {
      line.rateCode = rate.code
      line.costLow = line.quantity * rate.rateLow
      line.costHigh = line.quantity * rate.rateHigh
      totalLow += line.costLow
      totalHigh += line.costHigh
    } else gaps.push(line)
  }
  return { lines: out, totalLow, totalHigh, gaps, currency: card.currency }
}

/** Difference between two takeoffs, keyed by line. Positive = more. */
export function diffTakeoff(before: QuantityReport, after: QuantityReport): { lines: QuantityLine[]; low: number; high: number } {
  const keys = new Set([...before.lines.map((l) => l.key), ...after.lines.map((l) => l.key)])
  const b = new Map(before.lines.map((l) => [l.key, l]))
  const a = new Map(after.lines.map((l) => [l.key, l]))
  const lines: QuantityLine[] = []
  for (const k of keys) {
    const x = b.get(k)
    const y = a.get(k)
    const dq = (y?.quantity ?? 0) - (x?.quantity ?? 0)
    if (Math.abs(dq) < 1e-6) continue
    const base = (y ?? x)!
    lines.push({
      ...base,
      quantity: Math.round(dq * 1000) / 1000,
      costLow: (y?.costLow ?? 0) - (x?.costLow ?? 0),
      costHigh: (y?.costHigh ?? 0) - (x?.costHigh ?? 0),
      elementIds: base.elementIds
    })
  }
  return { lines, low: after.totalLow - before.totalLow, high: after.totalHigh - before.totalHigh }
}

export function formatMoney(n: number, currency: string, lang: 'en' | 'ar' = 'en'): string {
  return new Intl.NumberFormat(lang === 'ar' ? 'ar-AE' : 'en-AE', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0
  }).format(n)
}
