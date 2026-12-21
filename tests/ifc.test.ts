import { describe, expect, it } from 'vitest'
import { resolve } from 'node:path'
import { IfcAPI } from 'web-ifc'
import { exportIfc, importIfc, stepString } from '@/core/ifc'
import { sampleProject } from '@/core/sample'
import { elementBox, elementVolume } from '@/core/geometry'
import { detectClashes } from '@/core/clash'

async function api() {
  const a = new IfcAPI()
  a.SetWasmPath(resolve('node_modules/web-ifc') + '/', true)
  await a.Init()
  return a
}

describe('IFC exchange', () => {
  it('escapes Arabic text in STEP strings', () => {
    expect(stepString("أنبوب 'A'")).toBe("'\\X2\\06230646062806480628\\X0\\ ''A'''")
  })

  it('round-trips the sample model through IFC4 with the same clashes', async () => {
    const doc = sampleProject()
    const text = exportIfc(doc, 'sample.ifc')
    expect(text).toContain("FILE_SCHEMA(('IFC4'))")
    const ifc = await api()
    const res = importIfc(ifc, new TextEncoder().encode(text), 'sample.ifc')
    expect(res.elements).toHaveLength(doc.elements.length)
    expect(res.levels.map((l) => l.name)).toEqual(doc.levels.map((l) => l.name))

    const chw = res.elements.find((e) => e.tag === 'CHW-01')!
    expect(chw.category).toBe('pipe')
    expect(chw.system).toBe('Chilled water')
    const orig = doc.elements.find((e) => e.tag === 'CHW-01')!
    // Circles are tessellated on import, so allow a few percent.
    expect(Math.abs(elementVolume(chw) / elementVolume(orig) - 1)).toBeLessThan(0.06)

    // Same place in the world after the round trip (federation relies on this).
    const bo = elementBox(orig)
    const bc = elementBox(chw)
    expect(bc.min.distanceTo(bo.min)).toBeLessThan(0.01)
    expect(bc.max.distanceTo(bo.max)).toBeLessThan(0.01)

    const tags = (els: typeof doc.elements, c: ReturnType<typeof detectClashes>) => {
      const m = new Map(els.map((e) => [e.id, e.tag]))
      return c.map((x) => [m.get(x.aId), m.get(x.bId)].sort().join('×') + x.type).sort()
    }
    const before = tags(doc.elements, detectClashes(doc.elements, doc.rules))
    const after = tags(res.elements, detectClashes(res.elements, doc.rules))
    expect(after).toEqual(before)
  })
})
