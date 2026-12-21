import { Box3, BufferGeometry, DoubleSide, Matrix4, Ray, Vector3 } from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { buildGeometry, v3 } from './geometry'
import type { Clash, ClashRules, ClashTest, Element, Vec3 } from './types'
import { DISCIPLINE } from './types'

export const DEFAULT_RULES: ClashRules = {
  tolerance: 0.005,
  tests: [
    { id: 't-mep-str', name: 'MEP vs Structure', a: ['mep'], b: ['structure'], clearance: 0.025, enabled: true },
    { id: 't-mep-mep', name: 'MEP vs MEP', a: ['mep'], b: ['mep'], clearance: 0.05, enabled: true },
    { id: 't-mep-arc', name: 'MEP vs Walls', a: ['mep'], b: ['architecture'], clearance: 0, enabled: false },
    { id: 't-str-arc', name: 'Structure vs Walls', a: ['structure'], b: ['architecture'], clearance: 0, enabled: false },
    { id: 't-other', name: 'Generic vs All', a: ['other'], b: ['mep', 'structure', 'architecture', 'other'], clearance: 0, enabled: true }
  ]
}

const IDENTITY = new Matrix4()

/** Prepared element: world geometry + BVH + bounds. Reused across checks. */
export interface Prepared {
  el: Element
  geo: BufferGeometry
  bvh: MeshBVH
  box: Box3
}

export function prepare(el: Element): Prepared {
  const geo = buildGeometry(el.geometry)
  const bvh = new MeshBVH(geo)
  geo.computeBoundingBox()
  return { el, geo, bvh, box: geo.boundingBox!.clone() }
}

export function disposePrepared(list: Iterable<Prepared>) {
  for (const p of list) p.geo.dispose()
}

/** Which test (if any) applies to a pair; the first enabled matching test wins. */
export function testFor(a: Element, b: Element, rules: ClashRules): ClashTest | undefined {
  const da = DISCIPLINE[a.category]
  const db = DISCIPLINE[b.category]
  return rules.tests.find(
    (t) => t.enabled && ((t.a.includes(da) && t.b.includes(db)) || (t.a.includes(db) && t.b.includes(da)))
  )
}

/** Same-system linear elements that share an endpoint are connected, not clashing. */
function connected(a: Element, b: Element): boolean {
  if (a.system !== b.system || !a.system) return false
  const ga = a.geometry
  const gb = b.geometry
  if (ga.kind !== 'sweep' || gb.kind !== 'sweep') return false
  const ends = [ga.start, ga.end]
  const others = [gb.start, gb.end]
  return ends.some((p) => others.some((q) => v3(p).distanceTo(v3(q)) < 0.02))
}

/** One element sits on top of the other (equipment on a slab): support, not a clash. */
function resting(a: Box3, b: Box3, tol: number): boolean {
  const plan = a.min.x < b.max.x && a.max.x > b.min.x && a.min.y < b.max.y && a.max.y > b.min.y
  return plan && (Math.abs(a.min.z - b.max.z) <= tol || Math.abs(b.min.z - a.max.z) <= tol)
}

function overlapDepth(a: Box3, b: Box3): number {
  return Math.min(
    Math.min(a.max.x, b.max.x) - Math.max(a.min.x, b.min.x),
    Math.min(a.max.y, b.max.y) - Math.max(a.min.y, b.min.y),
    Math.min(a.max.z, b.max.z) - Math.max(a.min.z, b.min.z)
  )
}

const RAY_DIR = new Vector3(1, 0.0137, 0.0071).normalize() // off-axis to avoid grazing edges

/** Point-in-closed-mesh by ray parity. */
function inside(p: Prepared, point: Vector3): boolean {
  if (!p.box.containsPoint(point)) return false
  const hits = p.bvh.raycast(new Ray(point.clone(), RAY_DIR), DoubleSide)
  return hits.length % 2 === 1
}

/** One element fully inside another has no intersecting triangles; test a vertex. */
function containsAny(outer: Prepared, inner: Prepared): boolean {
  const pos = inner.geo.getAttribute('position')
  if (!pos || !pos.count) return false
  const c = inner.box.getCenter(new Vector3())
  return inside(outer, c) || inside(outer, new Vector3().fromBufferAttribute(pos, 0))
}

export const clashKey = (aId: string, bId: string, type: string) =>
  aId < bId ? `${aId}|${bId}|${type}` : `${bId}|${aId}|${type}`

export interface ClashOptions {
  /** Only check pairs where at least one element is in this set (incremental check). */
  only?: Set<string>
  /** Re-use prepared geometry (keyed by element id). */
  cache?: Map<string, Prepared>
}

/**
 * Detect hard and clearance clashes.
 * Broad phase: sort-and-sweep on X over bounds grown by the largest clearance.
 * Narrow phase: BVH triangle intersection (hard) and BVH closest distance (clearance).
 */
export function detectClashes(elements: Element[], rules: ClashRules, opts: ClashOptions = {}): Clash[] {
  const maxClear = Math.max(0, ...rules.tests.filter((t) => t.enabled).map((t) => t.clearance))
  const prepared: Prepared[] = elements.map((el) => {
    const cached = opts.cache?.get(el.id)
    if (cached && cached.el === el) return cached
    const p = prepare(el)
    opts.cache?.set(el.id, p)
    return p
  })
  const order = prepared
    .map((p, i) => ({ i, min: p.box.min.x - maxClear, max: p.box.max.x + maxClear }))
    .sort((a, b) => a.min - b.min)

  const out: Clash[] = []
  const grownA = new Box3()
  const t1 = { point: new Vector3(), distance: 0, faceIndex: 0 }
  const t2 = { point: new Vector3(), distance: 0, faceIndex: 0 }

  for (let s = 0; s < order.length; s++) {
    const A = prepared[order[s].i]
    for (let k = s + 1; k < order.length && order[k].min <= order[s].max; k++) {
      const B = prepared[order[k].i]
      if (opts.only && !opts.only.has(A.el.id) && !opts.only.has(B.el.id)) continue
      const test = testFor(A.el, B.el, rules)
      if (!test) continue
      grownA.copy(A.box).expandByScalar(test.clearance)
      if (!grownA.intersectsBox(B.box)) continue
      if (connected(A.el, B.el)) continue
      if (resting(A.box, B.box, rules.tolerance)) continue

      const overlap = A.box.intersectsBox(B.box)
      const hard = overlap && (A.bvh.intersectsGeometry(B.geo, IDENTITY) || containsAny(A, B) || containsAny(B, A))
      if (hard && overlapDepth(A.box, B.box) > rules.tolerance) {
        const inter = A.box.clone().intersect(B.box)
        const c = inter.getCenter(new Vector3())
        out.push(makeClash(A.el.id, B.el.id, 'hard', [c.x, c.y, c.z], 0, test.clearance))
        continue
      }
      if (hard || test.clearance <= 0) continue
      const hit = A.bvh.closestPointToGeometry(B.geo, IDENTITY, t1, t2, 0, test.clearance)
      if (hit && t1.distance < test.clearance) {
        const mid = t1.point.clone().add(t2.point).multiplyScalar(0.5)
        out.push(makeClash(A.el.id, B.el.id, 'clearance', [mid.x, mid.y, mid.z], t1.distance, test.clearance))
      }
    }
  }
  return out
}

function makeClash(aId: string, bId: string, type: Clash['type'], point: Vec3, distance: number, required: number): Clash {
  // Stable ids so that a clash keeps its identity (and status) across re-runs.
  const [x, y] = aId < bId ? [aId, bId] : [bId, aId]
  return { id: `C:${x}:${y}:${type}`, aId: x, bId: y, type, point, distance, required, status: 'open' }
}
