import { describe, expect, it } from 'vitest'
import { detectClashes } from '@/core/clash'
import { evaluateProposer } from '@/core/evaluate'
import { applyEdits } from '@/core/fix'
import { sampleProject } from '@/core/sample'
import { proposeFixes, rankProposals, verifyProposal } from '@/core/fix'
import { groupClashes } from '@/core/grouping'

/** Resolve every seeded clash in the sample so the evaluation starts from a clean model. */
function coordinatedSample() {
  const doc = sampleProject()
  for (let round = 0; round < 6; round++) {
    const byId = new Map(doc.elements.map((e) => [e.id, e]))
    const clashes = detectClashes(doc.elements, doc.rules)
    if (!clashes.length) break
    const groups = groupClashes(clashes, byId)
    const g = groups[0]
    const ctx = { elements: doc.elements, byId, clashes, rules: doc.rules, levels: doc.levels, rateCard: doc.rateCard }
    const best = rankProposals(proposeFixes(g, ctx).map((p) => verifyProposal(p, g, ctx))).find((p) => p.passed)
    if (!best) throw new Error(`No fix for ${g.title}`)
    doc.elements = applyEdits(doc.elements, best.edits)
  }
  return doc
}

describe('Phase 0 exit test: fix-proposal pass rate on a synthetic clash set', () => {
  it('starts from a fully coordinated model', () => {
    const doc = coordinatedSample()
    expect(detectClashes(doc.elements, doc.rules)).toHaveLength(0)
  })

  it('finds a verified fix for most synthetic clash groups', () => {
    const r = evaluateProposer(coordinatedSample(), 60, 11)
    console.log(`Synthetic set: ${r.cases} cases, ${r.groups} clash groups, ${r.solvable} solvable → pass rate ${(r.passRate * 100).toFixed(1)}%; ${r.passedProposals}/${r.proposals} proposals passed verification`)
    expect(r.cases).toBeGreaterThan(20)
    expect(r.passRate).toBeGreaterThan(0.7)
  })
})
