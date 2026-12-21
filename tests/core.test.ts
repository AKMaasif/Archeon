import { describe, expect, it } from 'vitest'
import { detectClashes } from '@/core/clash'
import { applyEdits, aiProposeLoop, proposeFixes, rankProposals, verifyProposal, type FixContext } from '@/core/fix'
import { elementVolume, sizeKey } from '@/core/geometry'
import { groupClashes } from '@/core/grouping'
import { takeoff } from '@/core/quantities'
import { sampleProject } from '@/core/sample'
import type { Element } from '@/core/types'

function setup() {
  const doc = sampleProject()
  const byId = new Map(doc.elements.map((e) => [e.id, e]))
  const clashes = detectClashes(doc.elements, doc.rules)
  const groups = groupClashes(clashes, byId)
  const ctx: FixContext = { elements: doc.elements, byId, clashes, rules: doc.rules, levels: doc.levels, rateCard: doc.rateCard, cache: new Map() }
  const tag = (t: string) => doc.elements.find((e) => e.tag === t)!
  return { doc, byId, clashes, groups, ctx, tag }
}

describe('clash detection', () => {
  it('finds the seeded conflicts in the sample model', () => {
    const { clashes, byId } = setup()
    const pairs = clashes.map((c) => [byId.get(c.aId)!.tag, byId.get(c.bId)!.tag].sort().join(' × ') + ` (${c.type})`)
    expect(pairs.filter((p) => p.includes('SA-01') && p.includes('SP-'))).toHaveLength(7)
    expect(pairs).toContain('DR-01 × SA-01 (hard)')
    expect(pairs).toContain('B-00-Y2 × CHW-01 (hard)')
    expect(pairs).toContain('CT-01 × DR-01 (clearance)')
    expect(pairs).toContain('B-01-Y2 × EA-11 (hard)')
    // Structure-to-structure joints are not reported by default.
    expect(pairs.some((p) => p.startsWith('B-') && p.includes('C-'))).toBe(false)
  })

  it('groups one duct crossing many pipes into a single problem', () => {
    const { groups, tag } = setup()
    const duct = groups.find((g) => g.hubId === tag('SA-01').id)!
    expect(duct.clashIds).toHaveLength(8)
    expect(groups.length).toBe(4)
  })
})

describe('propose, verify, decide', () => {
  it('lowering the duct passes verification and raising it fails on the beam', () => {
    const { groups, ctx, tag } = setup()
    const g = groups.find((x) => x.hubId === tag('SA-01').id)!
    const verified = rankProposals(proposeFixes(g, ctx).map((p) => verifyProposal(p, g, ctx)))
    const best = verified[0]
    expect(best.passed).toBe(true)
    expect(best.summary).toMatch(/Lower SA-01/)
    expect(best.changedElements).toBe(1)
    const raise = verified.find((v) => v.summary.startsWith('Raise SA-01'))!
    expect(raise.passed).toBe(false)
    expect(raise.failures.join(' ')).toMatch(/B-00-Y2/)
  })

  it('reroutes a pipe under a beam with five connected segments', () => {
    const { groups, ctx, tag } = setup()
    const g = groups.find((x) => x.title.includes('CHW-01'))!
    const verified = proposeFixes(g, ctx).map((p) => verifyProposal(p, g, ctx))
    const under = verified.find((v) => v.summary.includes('under'))!
    expect(under.passed).toBe(true)
    const after = applyEdits(ctx.elements, under.edits)
    expect(after.filter((e) => e.id.startsWith(tag('CHW-01').id + '~'))).toHaveLength(5)
    expect(under.costDelta.high).toBeGreaterThan(0) // risers add pipe length
  })

  it('never lets an edit change structure', () => {
    const { groups, ctx, tag } = setup()
    const g = groups.find((x) => x.title.includes('CHW-01'))!
    const v = verifyProposal({ id: 'x', groupId: g.id, source: 'ai', summary: 'move beam', rationale: '', edits: [{ op: 'move', elementId: tag('B-00-Y2').id, delta: [0, 0, 1] }] }, g, ctx)
    expect(v.passed).toBe(false)
    expect(v.failures.join(' ')).toMatch(/structural/)
  })

  it('feeds failures back to the AI proposer and stops when one passes', async () => {
    const { groups, ctx, tag } = setup()
    const g = groups.find((x) => x.title.includes('EA-11'))!
    const seen: number[] = []
    const res = await aiProposeLoop(g, ctx, async ({ round, feedback }) => {
      seen.push(feedback.length)
      const dz = round === 1 ? 0.3 : -0.2
      return [{ id: `r${round}`, groupId: g.id, source: 'ai', summary: `move ${dz}`, rationale: '', edits: [{ op: 'move', elementId: tag('EA-11').id, delta: [0, 0, dz] }] }]
    })
    expect(res.rounds).toBe(2)
    expect(seen).toEqual([0, 1])
    expect(res.verified[0].passed).toBe(true)
  })
})

describe('quantities and cost', () => {
  it('measures and prices by the rate card and lists gaps', () => {
    const { doc } = setup()
    const q = takeoff(doc.elements, doc.rateCard)
    const sp = q.lines.find((l) => l.size === 'DN25')!
    expect(sp.rateCode).toBe('ME-P-025') // outside diameters map to nominal sizes
    expect(sp.quantity).toBeCloseTo(28, 3)
    const chw = q.lines.find((l) => l.category === 'pipe' && l.size === 'DN150')!
    expect(chw.quantity).toBeCloseTo(28, 3)
    expect(q.totalHigh).toBeGreaterThan(q.totalLow)
    expect(q.gaps.some((l) => l.material === 'Pump')).toBe(true)
  })

  it('computes exact volumes for parametric elements', () => {
    const col: Element = { id: 'c', tag: 'C', name: '', category: 'column', system: '', level: 'L00', material: '', geometry: { kind: 'box', origin: [0, 0, 0], size: [0.5, 0.5, 4], rotZ: 0 } }
    expect(elementVolume(col)).toBeCloseTo(1)
    expect(sizeKey(col)).toBe('500x500')
  })
})

describe('containment', () => {
  it('reports a pipe buried entirely inside a slab as a hard clash', () => {
    const { ctx, tag, groups } = setup()
    const g = groups.find((x) => x.title.includes('CHW-01'))!
    const v = proposeFixes(g, ctx).map((p) => verifyProposal(p, g, ctx))
    const raise = v.find((x) => x.summary.startsWith('Raise CHW-01'))!
    expect(raise.passed).toBe(false)
    expect(raise.failures.join(' ')).toMatch(new RegExp(tag('S-00').tag))
  })
})
