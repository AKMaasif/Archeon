import { detectClashes } from './clash'
import { proposeFixes, rankProposals, verifyProposal, isMovable, type FixContext } from './fix'
import { translateGeometry } from './geometry'
import { groupClashes } from './grouping'
import type { ProjectDoc } from './types'

/** Small deterministic PRNG so evaluation runs are repeatable. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface EvalResult {
  cases: number
  groups: number
  /** Groups where at least one proposal passed verification. */
  solvable: number
  passRate: number
  proposals: number
  passedProposals: number
}

/**
 * Synthetic clash set (Phase 0 exit test): start from a coordinated model, displace
 * one movable service at random to create conflicts, and measure how often the
 * proposer finds at least one verified fix per clash group.
 */
export function evaluateProposer(base: ProjectDoc, cases = 40, seed = 7): EvalResult {
  const rnd = mulberry32(seed)
  const movable = base.elements.filter((e) => isMovable(e) && e.geometry.kind === 'sweep')
  let groupsN = 0
  let solvable = 0
  let proposalsN = 0
  let passedN = 0
  let used = 0
  for (let i = 0; i < cases; i++) {
    const victim = movable[Math.floor(rnd() * movable.length)]
    const delta: [number, number, number] = [0, (rnd() - 0.5) * 1.2, (rnd() - 0.5) * 0.8]
    const elements = base.elements.map((e) => (e.id === victim.id ? { ...e, geometry: translateGeometry(e.geometry, delta) } : e))
    const byId = new Map(elements.map((e) => [e.id, e]))
    const clashes = detectClashes(elements, base.rules)
    const involving = clashes.filter((c) => c.aId === victim.id || c.bId === victim.id)
    if (!involving.length) continue
    used++
    const groups = groupClashes(involving, byId)
    const ctx: FixContext = { elements, byId, clashes, rules: base.rules, levels: base.levels, rateCard: base.rateCard, cache: new Map() }
    for (const g of groups) {
      groupsN++
      const v = rankProposals(proposeFixes(g, ctx).map((p) => verifyProposal(p, g, ctx)))
      proposalsN += v.length
      passedN += v.filter((x) => x.passed).length
      if (v.some((x) => x.passed)) solvable++
    }
  }
  return { cases: used, groups: groupsN, solvable, passRate: groupsN ? solvable / groupsN : 0, proposals: proposalsN, passedProposals: passedN }
}
