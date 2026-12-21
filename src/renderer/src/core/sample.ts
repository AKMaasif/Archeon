import { DEFAULT_RULES } from './clash'
import type { Element, Level, ProjectDoc, RateCard, Vec3 } from './types'

/**
 * Sample rate card for demonstration only. Figures are illustrative placeholders,
 * not market rates; load the client's own rate card for real pricing.
 */
export const SAMPLE_RATE_CARD: RateCard = {
  name: 'Sample rate card (illustrative, AED)',
  currency: 'AED',
  items: [
    { code: 'ME-P-025', description: 'Steel pipe DN25 incl. supports', category: 'pipe', size: 'DN25', unit: 'm', rateLow: 85, rateHigh: 120 },
    { code: 'ME-P-100', description: 'uPVC drainage pipe DN100', category: 'pipe', size: 'DN100', unit: 'm', rateLow: 95, rateHigh: 140 },
    { code: 'ME-P-150', description: 'Steel pipe DN150 insulated', category: 'pipe', size: 'DN150', unit: 'm', rateLow: 420, rateHigh: 560 },
    { code: 'ME-P-GEN', description: 'Pipework, other sizes', category: 'pipe', unit: 'm', rateLow: 150, rateHigh: 320 },
    { code: 'ME-D-GI', description: 'Galvanised ductwork incl. insulation', category: 'duct', unit: 'm2', rateLow: 210, rateHigh: 290 },
    { code: 'EL-T-300', description: 'Cable tray 300 wide', category: 'tray', size: '300x100', unit: 'm', rateLow: 110, rateHigh: 165 },
    { code: 'EL-T-GEN', description: 'Cable tray, other sizes', category: 'tray', unit: 'm', rateLow: 90, rateHigh: 220 },
    { code: 'ST-C-SLB', description: 'RC slab C40', category: 'slab', unit: 'm3', rateLow: 950, rateHigh: 1200 },
    { code: 'ST-C-BM', description: 'RC beam C40', category: 'beam', unit: 'm3', rateLow: 1350, rateHigh: 1700 },
    { code: 'ST-C-COL', description: 'RC column C40', category: 'column', unit: 'm3', rateLow: 1400, rateHigh: 1750 },
    { code: 'AR-W-BLK', description: 'Blockwork wall 200 thk, plastered', category: 'wall', unit: 'm2', rateLow: 120, rateHigh: 165 },
    { code: 'ME-E-AHU', description: 'Air handling unit, 10 m³/s', category: 'equipment', material: 'AHU', unit: 'nr', rateLow: 185000, rateHigh: 240000 }
  ]
}

export const SAMPLE_LEVELS: Level[] = [
  { id: 'L00', name: 'Ground floor', elevation: 0 },
  { id: 'L01', name: 'Level 01', elevation: 4.2 },
  { id: 'L02', name: 'Roof', elevation: 8.4 }
]

let n = 0
const id = (p: string) => `${p}-${(++n).toString().padStart(3, '0')}`

function pipe(tag: string, name: string, system: string, level: string, start: Vec3, end: Vec3, dia: number, material = 'Steel'): Element {
  return { id: id('E'), tag, name, category: 'pipe', system, level, material, geometry: { kind: 'sweep', start, end, profile: { kind: 'circle', diameter: dia }, anchor: 'center' } }
}

/** A two-storey plant-room bay with a handful of realistic coordination problems. */
export function sampleProject(): ProjectDoc {
  n = 0
  const els: Element[] = []
  const L0 = 'L00'
  const L1 = 'L01'

  // Structure: columns, beams and slab for each floor.
  for (const [lvl, z0] of [[L0, 0], [L1, 4.2]] as const) {
    const top = z0 + 4.2
    for (const x of [0, 8, 16])
      for (const y of [0, 7])
        els.push({ id: id('E'), tag: `C-${lvl.slice(1)}-${x / 8 + 1}${y ? 'B' : 'A'}`, name: 'RC column 500×500', category: 'column', system: 'Structure', level: lvl, material: 'Concrete C40', geometry: { kind: 'box', origin: [x, y, z0], size: [0.5, 0.5, top - 0.25 - z0], rotZ: 0 } })
    for (const y of [0, 7])
      els.push({ id: id('E'), tag: `B-${lvl.slice(1)}-X${y ? 'B' : 'A'}`, name: 'RC beam 300×600', category: 'beam', system: 'Structure', level: lvl, material: 'Concrete C40', geometry: { kind: 'sweep', start: [0, y, top - 0.25 - 0.3], end: [16, y, top - 0.25 - 0.3], profile: { kind: 'rect', width: 0.3, height: 0.6 }, anchor: 'center' } })
    for (const x of [0, 8, 16])
      els.push({ id: id('E'), tag: `B-${lvl.slice(1)}-Y${x / 8 + 1}`, name: 'RC beam 300×600', category: 'beam', system: 'Structure', level: lvl, material: 'Concrete C40', geometry: { kind: 'sweep', start: [x, 0, top - 0.25 - 0.3], end: [x, 7, top - 0.25 - 0.3], profile: { kind: 'rect', width: 0.3, height: 0.6 }, anchor: 'center' } })
    // The roof slab starts hidden so the services underneath are visible on opening.
    els.push({ id: id('E'), tag: `S-${lvl.slice(1)}`, name: 'RC slab 250', category: 'slab', system: 'Structure', level: lvl === L0 ? L1 : 'L02', material: 'Concrete C40', hidden: lvl === L1, geometry: { kind: 'box', origin: [8, 3.5, top - 0.25], size: [16.5, 7.5, 0.25], rotZ: 0 } })
  }
  // Ground slab
  els.push({ id: id('E'), tag: 'S-00', name: 'Ground bearing slab 200', category: 'slab', system: 'Structure', level: L0, material: 'Concrete C40', geometry: { kind: 'box', origin: [8, 3.5, -0.2], size: [16.5, 7.5, 0.2], rotZ: 0 } })

  // Walls on the ground floor (two sides; the other sides are open for viewing).
  els.push({ id: id('E'), tag: 'W-01', name: 'Blockwork wall 200', category: 'wall', system: 'Architecture', level: L0, material: 'Blockwork', geometry: { kind: 'sweep', start: [0.35, 7.35, 0], end: [15.65, 7.35, 0], profile: { kind: 'rect', width: 0.2, height: 3.35 }, anchor: 'bottom' } })
  els.push({ id: id('E'), tag: 'W-02', name: 'Blockwork wall 200', category: 'wall', system: 'Architecture', level: L0, material: 'Blockwork', geometry: { kind: 'sweep', start: [16.35, 0.35, 0], end: [16.35, 6.65, 0], profile: { kind: 'rect', width: 0.2, height: 3.35 }, anchor: 'bottom' } })

  // MEP on the ground floor ceiling zone.
  els.push({ id: id('E'), tag: 'SA-01', name: 'Supply air duct 800×400', category: 'duct', system: 'Supply air', level: L0, material: 'Galvanised steel', geometry: { kind: 'sweep', start: [1, 3.5, 3.0], end: [15, 3.5, 3.0], profile: { kind: 'rect', width: 0.8, height: 0.4 }, anchor: 'center' } })
  for (let i = 0; i < 7; i++) {
    const x = 2 + i * 2
    els.push(pipe(`SP-${String(i + 1).padStart(2, '0')}`, 'Sprinkler branch DN25', 'Fire sprinkler', L0, [x + 0.6, 2, 3.05], [x + 0.6, 6, 3.05], 0.033))
  }
  els.push(pipe('CHW-01', 'Chilled water flow DN150', 'Chilled water', L0, [1, 5.5, 3.65], [15, 5.5, 3.65], 0.168))
  els.push(pipe('DR-01', 'Drainage DN100', 'Drainage', L0, [11.4, 0.6, 3.1], [11.4, 6.2, 2.95], 0.11, 'uPVC'))
  els.push({ id: id('E'), tag: 'CT-01', name: 'Cable tray 300×100', category: 'tray', system: 'LV power', level: L0, material: 'Galvanised steel', geometry: { kind: 'sweep', start: [1, 1.5, 2.95], end: [15, 1.5, 2.95], profile: { kind: 'rect', width: 0.3, height: 0.1 }, anchor: 'center' } })
  els.push({ id: id('E'), tag: 'AHU-01', name: 'Air handling unit', category: 'equipment', system: 'Supply air', level: L0, material: 'AHU', geometry: { kind: 'box', origin: [4, 5.6, 0], size: [2.4, 1.2, 1.8], rotZ: 0 } })
  els.push({ id: id('E'), tag: 'PMP-01', name: 'CHW pump', category: 'equipment', system: 'Chilled water', level: L0, material: 'Pump', geometry: { kind: 'box', origin: [12.5, 5.8, 0], size: [1.0, 0.6, 0.9], rotZ: 0 } })

  // Level 01 services.
  els.push({ id: id('E'), tag: 'EA-11', name: 'Extract air duct 600×300', category: 'duct', system: 'Extract air', level: L1, material: 'Galvanised steel', geometry: { kind: 'sweep', start: [1, 2.0, 7.45], end: [15, 2.0, 7.45], profile: { kind: 'rect', width: 0.6, height: 0.3 }, anchor: 'center' } })
  els.push(pipe('CHW-11', 'Chilled water return DN150', 'Chilled water', L1, [1, 4.8, 7.2], [15, 4.8, 7.2], 0.168))

  return {
    version: 1,
    info: { name: 'Plant room bay – sample', number: 'ARC-DEMO-001', client: 'Demo client', currency: 'AED', author: 'Engineer' },
    levels: SAMPLE_LEVELS,
    elements: els,
    rateCard: SAMPLE_RATE_CARD,
    rules: structuredClone(DEFAULT_RULES),
    audit: [],
    clashStatus: {}
  }
}

export function emptyProject(): ProjectDoc {
  return {
    version: 1,
    info: { name: 'Untitled project', number: '', client: '', currency: 'AED', author: 'Engineer' },
    levels: [
      { id: 'L00', name: 'Ground floor', elevation: 0 },
      { id: 'L01', name: 'Level 01', elevation: 4 }
    ],
    elements: [],
    rateCard: SAMPLE_RATE_CARD,
    rules: structuredClone(DEFAULT_RULES),
    audit: [],
    clashStatus: {}
  }
}
