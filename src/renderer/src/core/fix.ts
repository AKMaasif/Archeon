import { Box3, Vector3 } from 'three'
import { detectClashes, clashKey, type Prepared } from './clash'
import { add, arr, elementBox, sweepFrame, translateGeometry, v3 } from './geometry'
import { diffTakeoff, takeoff } from './quantities'
import type {
  Clash,
  ClashGroup,
  ClashRules,
  Edit,
  Element,
  Level,
  Proposal,
  RateCard,
  Vec3,
  VerifiedProposal
} from './types'
import { DISCIPLINE } from './types'

const STEP = 0.025 // proposals snap to 25 mm, as a coordinator would
const ceilStep = (n: number) => Math.ceil(n / STEP - 1e-9) * STEP

/** Structural and locked elements are never moved by the fixer. */
export function isMovable(el: Element | undefined): boolean {
  return !!el && !el.locked && DISCIPLINE[el.category] !== 'structure' && el.category !== 'wall'
}

/** Prefer moving the smaller, cheaper-to-move service. */
const MOVE_PRIORITY: Record<string, number> = { pipe: 0, tray: 1, duct: 2, equipment: 3, generic: 4 }

export interface FixContext {
  elements: Element[]
  byId: Map<string, Element>
  clashes: Clash[]
  rules: ClashRules
  levels: Level[]
  rateCard: RateCard
  cache?: Map<string, Prepared>
}

// ---------- Apply edits ----------

export function applyEdits(elements: Element[], edits: Edit[]): Element[] {
  let out = elements.slice()
  for (const e of edits) {
    const i = out.findIndex((x) => x.id === e.elementId)
    if (i < 0) throw new Error(`Unknown element ${e.elementId}`)
    const el = out[i]
    if (e.op === 'move') {
      out[i] = { ...el, geometry: translateGeometry(el.geometry, e.delta) }
    } else if (e.op === 'resize') {
      if (el.geometry.kind !== 'sweep') throw new Error(`${el.tag} cannot be resized`)
      out[i] = { ...el, geometry: { ...el.geometry, profile: e.profile } }
    } else {
      const around = out.find((x) => x.id === e.around)
      if (!around) throw new Error(`Unknown element ${e.around}`)
      const parts = reroute(el, around, e.offset)
      out = [...out.slice(0, i), ...parts, ...out.slice(i + 1)]
    }
  }
  return out
}

/**
 * Local reroute: replace a straight run by five segments that step around an
 * obstacle by `offset` (start → A → A+off → B+off → B → end).
 */
export function reroute(el: Element, obstacle: Element, offset: Vec3, margin = 0.15): Element[] {
  const g = el.geometry
  if (g.kind !== 'sweep') throw new Error(`${el.tag} is not a linear element and cannot be rerouted`)
  const { x, length } = sweepFrame(g.start, g.end)
  const ob = elementBox(obstacle)
  const s = v3(g.start)
  // Project the obstacle's corners on the run axis to find where it is crossed.
  let t0 = Infinity
  let t1 = -Infinity
  for (const cx of [ob.min.x, ob.max.x])
    for (const cy of [ob.min.y, ob.max.y])
      for (const cz of [ob.min.z, ob.max.z]) {
        const t = new Vector3(cx, cy, cz).sub(s).dot(x)
        t0 = Math.min(t0, t)
        t1 = Math.max(t1, t)
      }
  const half = g.profile.kind === 'rect' ? Math.max(g.profile.width, g.profile.height) / 2 : g.profile.diameter / 2
  t0 = Math.max(0.05, t0 - margin - half)
  t1 = Math.min(length - 0.05, t1 + margin + half)
  if (t1 - t0 < 0.1) throw new Error(`${el.tag}: obstacle is at the end of the run; move it instead`)
  const A = arr(s.clone().addScaledVector(x, t0))
  const B = arr(s.clone().addScaledVector(x, t1))
  const pts: Vec3[] = [g.start, A, add(A, offset), add(B, offset), B, g.end]
  return pts.slice(0, -1).map((p, k) => ({
    ...el,
    id: `${el.id}~${k + 1}`,
    name: k === 0 ? el.name : `${el.name} (reroute ${k + 1})`,
    geometry: { ...g, start: p, end: pts[k + 1] }
  }))
}

// ---------- Propose (rule-based) ----------

function sepUp(m: Box3, o: Box3, c: number) {
  return ceilStep(o.max.z - m.min.z + c)
}
function sepDown(m: Box3, o: Box3, c: number) {
  return -ceilStep(m.max.z - o.min.z + c)
}

function lateralDir(el: Element): Vector3 | undefined {
  const g = el.geometry
  if (g.kind !== 'sweep') return undefined
  const f = sweepFrame(g.start, g.end)
  return Math.abs(f.x.z) > 0.9 ? undefined : f.y
}

function projRange(b: Box3, n: Vector3): [number, number] {
  let lo = Infinity
  let hi = -Infinity
  for (const cx of [b.min.x, b.max.x])
    for (const cy of [b.min.y, b.max.y]) {
      const t = cx * n.x + cy * n.y
      lo = Math.min(lo, t)
      hi = Math.max(hi, t)
    }
  return [lo, hi]
}

let seq = 0
const pid = () => `P${Date.now().toString(36)}${(seq++).toString(36)}`

const fmt = (m: number) => `${m > 0 ? '+' : ''}${Math.round(m * 1000)} mm`

/**
 * Generate candidate fixes for a clash group. Candidates are deliberately cheap to
 * produce; every one of them is then verified on a copy of the model.
 */
export function proposeFixes(group: ClashGroup, ctx: FixContext): Proposal[] {
  const clashes = group.clashIds.map((id) => ctx.clashes.find((c) => c.id === id)!).filter(Boolean)
  if (!clashes.length) return []
  const out: Proposal[] = []
  const req = Math.max(...clashes.map((c) => c.required))

  // Pick the element to move: the hub if movable, otherwise per-clash movers.
  const hub = group.hubId ? ctx.byId.get(group.hubId) : undefined
  const pairs = clashes.map((c) => {
    const a = ctx.byId.get(c.aId)!
    const b = ctx.byId.get(c.bId)!
    if (hub) return { mover: hub.id === a.id ? a : b, other: hub.id === a.id ? b : a, clash: c }
    const pa = isMovable(a) ? (MOVE_PRIORITY[a.category] ?? 9) : 99
    const pb = isMovable(b) ? (MOVE_PRIORITY[b.category] ?? 9) : 99
    return pa <= pb ? { mover: a, other: b, clash: c } : { mover: b, other: a, clash: c }
  })

  const mover = pairs[0].mover
  const sameMover = pairs.every((p) => p.mover.id === mover.id)

  if (sameMover && isMovable(mover)) {
    const mb = elementBox(mover)
    const others = pairs.map((p) => elementBox(p.other))
    const up = Math.max(...others.map((o) => sepUp(mb, o, req)))
    const down = Math.min(...others.map((o) => sepDown(mb, o, req)))
    const n = clashes.length
    const label = n > 1 ? `clears all ${n} conflicts` : 'clears the conflict'
    out.push({
      id: pid(),
      groupId: group.id,
      source: 'rules',
      summary: `Raise ${mover.tag} by ${fmt(up)}`,
      rationale: `Lifting ${mover.tag} above the highest obstruction plus ${Math.round(req * 1000)} mm clearance ${label}.`,
      edits: [{ op: 'move', elementId: mover.id, delta: [0, 0, up] }]
    })
    out.push({
      id: pid(),
      groupId: group.id,
      source: 'rules',
      summary: `Lower ${mover.tag} by ${fmt(-down).replace('+', '')}`,
      rationale: `Dropping ${mover.tag} below the lowest obstruction plus clearance ${label}.`,
      edits: [{ op: 'move', elementId: mover.id, delta: [0, 0, down] }]
    })
    const n2 = lateralDir(mover)
    if (n2) {
      const [mlo, mhi] = projRange(mb, n2)
      for (const sign of [1, -1]) {
        const shift =
          sign > 0
            ? Math.max(...others.map((o) => ceilStep(projRange(o, n2)[1] - mlo + req)))
            : -Math.max(...others.map((o) => ceilStep(mhi - projRange(o, n2)[0] + req)))
        if (Math.abs(shift) > 1.5) continue // lateral shifts over 1.5 m are not local fixes
        const d: Vec3 = [n2.x * shift, n2.y * shift, 0]
        out.push({
          id: pid(),
          groupId: group.id,
          source: 'rules',
          summary: `Shift ${mover.tag} sideways by ${fmt(Math.abs(shift)).replace('+', '')}`,
          rationale: `A lateral offset keeps ${mover.tag} at its level and avoids a change of elevation.`,
          edits: [{ op: 'move', elementId: mover.id, delta: [round3(d[0]), round3(d[1]), 0] }]
        })
      }
    }
    // Local reroute when a single obstacle blocks a linear run.
    if (n === 1 && mover.geometry.kind === 'sweep') {
      const ob = others[0]
      for (const dir of [1, -1]) {
        const dz = dir > 0 ? sepUp(mb, ob, req) : sepDown(mb, ob, req)
        out.push({
          id: pid(),
          groupId: group.id,
          source: 'rules',
          summary: `Reroute ${mover.tag} ${dir > 0 ? 'over' : 'under'} ${pairs[0].other.tag}`,
          rationale: `A local dog-leg (${fmt(dz)}) keeps the rest of the run where it is.`,
          edits: [{ op: 'reroute', elementId: mover.id, around: pairs[0].other.id, offset: [0, 0, dz] }]
        })
      }
    }
  }

  // Alternative for groups: move every crossing element instead of the hub.
  if (hub && clashes.length > 1) {
    const movable = pairs.filter((p) => isMovable(p.other))
    if (movable.length === pairs.length) {
      const hb = elementBox(hub)
      out.push({
        id: pid(),
        groupId: group.id,
        source: 'rules',
        summary: `Drop the ${movable.length} crossing elements below ${hub.tag}`,
        rationale: `Leaves ${hub.tag} in place and lowers each crossing element under it.`,
        edits: movable.map((p) => ({
          op: 'move' as const,
          elementId: p.other.id,
          delta: [0, 0, sepDown(elementBox(p.other), hb, req)] as Vec3
        }))
      })
    }
  }
  return out
}

const round3 = (n: number) => Math.round(n * 1000) / 1000

// ---------- Verify ----------

function levelBand(el: Element, levels: Level[]): [number, number] | undefined {
  const sorted = [...levels].sort((a, b) => a.elevation - b.elevation)
  const i = sorted.findIndex((l) => l.id === el.level || l.name === el.level)
  if (i < 0) return undefined
  const lo = sorted[i].elevation
  const hi = i + 1 < sorted.length ? sorted[i + 1].elevation : Infinity
  return [lo, hi]
}

export function verifyProposal(p: Proposal, group: ClashGroup, ctx: FixContext): VerifiedProposal {
  const failures: string[] = []
  let after: Element[]
  try {
    after = applyEdits(ctx.elements, p.edits)
  } catch (err) {
    return { ...p, passed: false, failures: [(err as Error).message], resolves: 0, changedElements: 0, costDelta: { low: 0, high: 0 }, quantityDelta: [] }
  }

  // Validate edits against the fixed tool rules.
  for (const e of p.edits) {
    const el = ctx.byId.get(e.elementId)
    if (!el) failures.push(`Unknown element ${e.elementId}`)
    else if (!isMovable(el)) failures.push(`${el.tag} is ${el.locked ? 'locked' : 'structural'} and may not be changed`)
    if (e.op === 'move' && Math.hypot(...e.delta) > 3) failures.push(`Move of ${Math.hypot(...e.delta).toFixed(2)} m exceeds the 3 m limit for a local fix`)
  }

  const beforeIds = new Set(ctx.elements.map((e) => e.id))
  const afterById = new Map(after.map((e) => [e.id, e]))
  const changed = new Set<string>()
  for (const e of after) if (!beforeIds.has(e.id) || ctx.byId.get(e.id) !== e) changed.add(e.id)
  const removed = [...beforeIds].filter((id) => !afterById.has(id))

  // Rerun the clash check on changed elements and their neighbours only.
  const local = detectClashes(after, ctx.rules, { only: changed, cache: ctx.cache })
  const baseId = (id: string) => id.split('~')[0]
  const beforeKeys = new Set(ctx.clashes.map((c) => clashKey(c.aId, c.bId, c.type)))
  const beforePairs = new Set(ctx.clashes.map((c) => clashKey(c.aId, c.bId, '')))
  const groupPairs = new Set(
    group.clashIds.map((id) => ctx.clashes.find((c) => c.id === id)!).filter(Boolean).map((c) => clashKey(c.aId, c.bId, ''))
  )
  const stillPairs = new Set<string>()
  for (const c of local) {
    const a = baseId(c.aId)
    const b = baseId(c.bId)
    if (a === b) continue
    const pair = clashKey(a, b, '')
    if (groupPairs.has(pair)) {
      stillPairs.add(pair)
      continue
    }
    if (beforeKeys.has(clashKey(a, b, c.type)) || beforePairs.has(pair)) continue
    const ea = ctx.byId.get(a) ?? afterById.get(c.aId)
    const eb = ctx.byId.get(b) ?? afterById.get(c.bId)
    failures.push(
      c.type === 'hard'
        ? `Creates a new clash between ${ea?.tag} and ${eb?.tag}`
        : `Breaks the ${Math.round(c.required * 1000)} mm clearance between ${ea?.tag} and ${eb?.tag} (${Math.round(c.distance * 1000)} mm)`
    )
  }
  for (const pair of stillPairs) {
    const [a, b] = pair.split('|')
    failures.push(`Still clashes: ${ctx.byId.get(a)?.tag} × ${ctx.byId.get(b)?.tag}`)
  }

  // Storey rule: a service must stay between its floor and the floor above.
  for (const id of changed) {
    const el = afterById.get(id)!
    const band = levelBand(el, ctx.levels)
    if (!band) continue
    const b = elementBox(el)
    if (b.min.z < band[0] - 1e-6 || b.max.z > band[1] + 1e-6) {
      failures.push(`${el.tag} would leave its storey (${el.level})`)
    }
  }

  // Cost of the change, priced with the project's rate card.
  const beforeAffected = ctx.elements.filter((e) => changed.has(e.id) || removed.includes(e.id))
  const afterAffected = after.filter((e) => changed.has(e.id))
  const d = diffTakeoff(takeoff(beforeAffected, ctx.rateCard), takeoff(afterAffected, ctx.rateCard))

  const resolves = groupPairs.size - stillPairs.size
  const unique = [...new Set(failures)]
  return {
    ...p,
    passed: unique.length === 0 && resolves === groupPairs.size,
    failures: unique,
    resolves,
    changedElements: new Set([...changed].map(baseId)).size,
    costDelta: { low: d.low, high: d.high },
    quantityDelta: d.lines
  }
}

/** Rank: passing first, then fewest changed elements, then smallest cost change. */
export function rankProposals(list: VerifiedProposal[]): VerifiedProposal[] {
  return [...list].sort(
    (a, b) =>
      Number(b.passed) - Number(a.passed) ||
      a.changedElements - b.changedElements ||
      Math.abs(a.costDelta.high) - Math.abs(b.costDelta.high) ||
      b.resolves - a.resolves
  )
}

// ---------- AI proposer loop ----------

export interface AIFeedback {
  proposal: Proposal
  failures: string[]
}

export type AIProposer = (args: {
  group: ClashGroup
  context: unknown
  feedback: AIFeedback[]
  round: number
}) => Promise<Proposal[]>

/** Compact, model-friendly description of a clash group and its neighbourhood. */
export function describeGroup(group: ClashGroup, ctx: FixContext) {
  const clashes = group.clashIds.map((id) => ctx.clashes.find((c) => c.id === id)!).filter(Boolean)
  const ids = new Set(clashes.flatMap((c) => [c.aId, c.bId]))
  const zone = new Box3()
  for (const id of ids) zone.union(elementBox(ctx.byId.get(id)!))
  zone.expandByScalar(1.5)
  const near = ctx.elements.filter((e) => ids.has(e.id) || zone.intersectsBox(elementBox(e))).slice(0, 60)
  const box = (e: Element) => {
    const b = elementBox(e)
    return { min: arr(b.min).map(round3), max: arr(b.max).map(round3) }
  }
  return {
    group: { id: group.id, title: group.title, cause: group.cause },
    clashes: clashes.map((c) => ({ a: c.aId, b: c.bId, type: c.type, gap_mm: Math.round(c.distance * 1000), required_mm: Math.round(c.required * 1000) })),
    elements: near.map((e) => ({
      id: e.id,
      tag: e.tag,
      category: e.category,
      system: e.system,
      level: e.level,
      movable: isMovable(e),
      involved: ids.has(e.id),
      bounds: box(e),
      axis: e.geometry.kind === 'sweep' ? { start: e.geometry.start.map(round3), end: e.geometry.end.map(round3) } : undefined
    })),
    levels: ctx.levels,
    rules: { clearances_mm: ctx.rules.tests.filter((t) => t.enabled).map((t) => ({ test: t.name, clearance: Math.round(t.clearance * 1000) })), max_move_m: 3 }
  }
}

/**
 * Propose → verify loop with a language model. Failed candidates are returned to the
 * model with their reasons, up to `maxRounds`; whatever passes is shown to the engineer.
 */
export async function aiProposeLoop(group: ClashGroup, ctx: FixContext, proposer: AIProposer, maxRounds = 3): Promise<{ verified: VerifiedProposal[]; rounds: number }> {
  const verified: VerifiedProposal[] = []
  let feedback: AIFeedback[] = []
  const context = describeGroup(group, ctx)
  let round = 0
  while (round < maxRounds) {
    round++
    const props = await proposer({ group, context, feedback, round })
    const results = props.map((p) => verifyProposal({ ...p, groupId: group.id, source: 'ai' }, group, ctx))
    verified.push(...results)
    if (results.some((r) => r.passed)) break
    feedback = results.map((r) => ({ proposal: r, failures: r.failures }))
    if (!props.length) break
  }
  return { verified: rankProposals(verified), rounds: round }
}
