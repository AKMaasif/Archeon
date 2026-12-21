import type { Clash, ClashGroup, Element } from './types'

const PLURAL: Record<string, string> = {
  wall: 'walls',
  slab: 'slabs',
  column: 'columns',
  beam: 'beams',
  pipe: 'pipes',
  duct: 'ducts',
  tray: 'cable trays',
  equipment: 'equipment items',
  generic: 'elements'
}

/**
 * Group clashes by likely cause. One element crossing many others (a duct crossing
 * twelve sprinkler branches) becomes one problem, not twelve.
 * Greedy: the element involved in the most open clashes claims them all, repeat.
 */
export function groupClashes(clashes: Clash[], elements: Map<string, Element>): ClashGroup[] {
  const open = clashes.filter((c) => c.status === 'open')
  const remaining = new Set(open.map((c) => c.id))
  const byId = new Map(open.map((c) => [c.id, c]))
  const groups: ClashGroup[] = []

  const degree = () => {
    const d = new Map<string, string[]>()
    for (const id of remaining) {
      const c = byId.get(id)!
      for (const e of [c.aId, c.bId]) {
        if (!d.has(e)) d.set(e, [])
        d.get(e)!.push(id)
      }
    }
    return d
  }

  for (;;) {
    const d = degree()
    let best: string | undefined
    let bestCount = 1
    for (const [e, ids] of d) {
      if (ids.length > bestCount || (ids.length === bestCount && best && e < best)) {
        best = e
        bestCount = ids.length
      }
    }
    if (!best || bestCount < 2) break
    const ids = d.get(best)!
    const hub = elements.get(best)
    const others = ids.map((id) => {
      const c = byId.get(id)!
      return elements.get(c.aId === best ? c.bId : c.aId)
    })
    const cats = new Set(others.map((o) => o?.category ?? 'generic'))
    const what = cats.size === 1 ? PLURAL[[...cats][0]] : 'elements'
    const systems = new Set(others.map((o) => o?.system).filter(Boolean))
    const sys = systems.size === 1 ? ` (${[...systems][0]})` : ''
    groups.push({
      id: `G:${best}`,
      clashIds: ids,
      hubId: best,
      title: `${hub?.tag ?? best} conflicts with ${ids.length} ${what}${sys}`,
      cause: `${hub?.name ?? 'Element'} runs through ${ids.length} ${what}; one change to it may clear all of them.`
    })
    for (const id of ids) remaining.delete(id)
  }

  for (const id of remaining) {
    const c = byId.get(id)!
    const a = elements.get(c.aId)
    const b = elements.get(c.bId)
    groups.push({
      id: `G:${c.id}`,
      clashIds: [c.id],
      title: `${a?.tag ?? c.aId} × ${b?.tag ?? c.bId}`,
      cause:
        c.type === 'hard'
          ? `${a?.name ?? 'Element'} intersects ${b?.name ?? 'element'}.`
          : `Gap of ${Math.round(c.distance * 1000)} mm is below the ${Math.round(c.required * 1000)} mm clearance.`
    })
  }
  for (const g of groups) for (const cid of g.clashIds) byId.get(cid)!.groupId = g.id
  return groups
}
