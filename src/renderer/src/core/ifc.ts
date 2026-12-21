import type { IfcAPI } from 'web-ifc'
import { sweepFrame } from './geometry'
import type { Category, Element, Level, ProjectDoc, Vec3 } from './types'

// ---------- Import ----------

/** IFC class → Archeon category. Anything else is imported as a generic element. */
const CLASS_TO_CATEGORY: Record<string, Category> = {
  IFCWALL: 'wall',
  IFCWALLSTANDARDCASE: 'wall',
  IFCCURTAINWALL: 'wall',
  IFCSLAB: 'slab',
  IFCROOF: 'slab',
  IFCCOLUMN: 'column',
  IFCBEAM: 'beam',
  IFCMEMBER: 'beam',
  IFCPIPESEGMENT: 'pipe',
  IFCPIPEFITTING: 'pipe',
  IFCFLOWSEGMENT: 'pipe',
  IFCDUCTSEGMENT: 'duct',
  IFCDUCTFITTING: 'duct',
  IFCCABLECARRIERSEGMENT: 'tray',
  IFCCABLECARRIERFITTING: 'tray',
  IFCUNITARYEQUIPMENT: 'equipment',
  IFCPUMP: 'equipment',
  IFCFAN: 'equipment',
  IFCCHILLER: 'equipment',
  IFCBOILER: 'equipment',
  IFCTANK: 'equipment',
  IFCFLOWTERMINAL: 'equipment',
  IFCAIRTERMINAL: 'equipment',
  IFCVALVE: 'pipe'
}

const SKIP = new Set(['IFCSPACE', 'IFCOPENINGELEMENT', 'IFCSITE', 'IFCBUILDING', 'IFCBUILDINGSTOREY', 'IFCANNOTATION', 'IFCGRID'])

// web-ifc type codes we need (stable across IFC2x3/IFC4 in web-ifc's schema tables).
const IFCRELCONTAINEDINSPATIALSTRUCTURE = 3242617779
const IFCBUILDINGSTOREY = 3124254112
const IFCRELDEFINESBYPROPERTIES = 4186316022

export interface IfcImportResult {
  elements: Element[]
  levels: Level[]
  skipped: number
  file: string
}

const val = (x: unknown): string | number | undefined => {
  if (x && typeof x === 'object' && 'value' in x) return (x as { value: string | number }).value
  return undefined
}

/**
 * Read an IFC file into Archeon elements. Geometry is triangulated by web-ifc and
 * converted from its Y-up output to Archeon's Z-up world.
 */
export function importIfc(api: IfcAPI, data: Uint8Array, fileName: string, idPrefix = 'I'): IfcImportResult {
  // Keep project coordinates so federated models (one file per discipline) line up.
  const modelID = api.OpenModel(data, { COORDINATE_TO_ORIGIN: false })
  try {
    // Storeys and containment.
    const levels: Level[] = []
    const storeyOf = new Map<number, string>()
    const storeyIds = api.GetLineIDsWithType(modelID, IFCBUILDINGSTOREY)
    for (let i = 0; i < storeyIds.size(); i++) {
      const sid = storeyIds.get(i)
      const s = api.GetLine(modelID, sid)
      levels.push({ id: `IFC${sid}`, name: String(val(s.Name) ?? `Storey ${i + 1}`), elevation: Number(val(s.Elevation) ?? 0) })
    }
    const rels = api.GetLineIDsWithType(modelID, IFCRELCONTAINEDINSPATIALSTRUCTURE)
    for (let i = 0; i < rels.size(); i++) {
      const r = api.GetLine(modelID, rels.get(i))
      const st = val(r.RelatingStructure)
      for (const o of (r.RelatedElements ?? []) as unknown[]) storeyOf.set(Number(val(o)), `IFC${st}`)
    }
    // Property sets (single values only), for System / Material and the inspector.
    const props = new Map<number, Record<string, string | number>>()
    const pr = api.GetLineIDsWithType(modelID, IFCRELDEFINESBYPROPERTIES)
    for (let i = 0; i < pr.size(); i++) {
      try {
        const r = api.GetLine(modelID, pr.get(i))
        const pset = api.GetLine(modelID, Number(val(r.RelatingPropertyDefinition)))
        const bag: Record<string, string | number> = {}
        for (const h of (pset?.HasProperties ?? []) as unknown[]) {
          const p = api.GetLine(modelID, Number(val(h)))
          const nv = p?.NominalValue
          if (p?.Name && nv && val(nv) !== undefined) bag[String(val(p.Name))] = val(nv)!
        }
        for (const o of (r.RelatedObjects ?? []) as unknown[]) {
          const id = Number(val(o))
          props.set(id, { ...(props.get(id) ?? {}), ...bag })
        }
      } catch {
        /* malformed property set: ignore */
      }
    }

    const meshes = new Map<number, { positions: number[]; indices: number[] }>()
    api.StreamAllMeshes(modelID, (mesh) => {
      const acc = meshes.get(mesh.expressID) ?? { positions: [], indices: [] }
      const n = mesh.geometries.size()
      for (let g = 0; g < n; g++) {
        const pg = mesh.geometries.get(g)
        const geom = api.GetGeometry(modelID, pg.geometryExpressID)
        const verts = api.GetVertexArray(geom.GetVertexData(), geom.GetVertexDataSize())
        const idx = api.GetIndexArray(geom.GetIndexData(), geom.GetIndexDataSize())
        const m = pg.flatTransformation
        const base = acc.positions.length / 3
        for (let v = 0; v < verts.length; v += 6) {
          const x = verts[v]
          const y = verts[v + 1]
          const z = verts[v + 2]
          // Apply the placement matrix (column-major), then Y-up → Z-up.
          const wx = m[0] * x + m[4] * y + m[8] * z + m[12]
          const wy = m[1] * x + m[5] * y + m[9] * z + m[13]
          const wz = m[2] * x + m[6] * y + m[10] * z + m[14]
          acc.positions.push(round(wx), round(-wz), round(wy))
        }
        for (let k = 0; k < idx.length; k++) acc.indices.push(idx[k] + base)
        geom.delete()
      }
      meshes.set(mesh.expressID, acc)
    })

    const elements: Element[] = []
    let skipped = 0
    for (const [eid, mesh] of meshes) {
      const cls = api.GetNameFromTypeCode(api.GetLineType(modelID, eid)).toUpperCase()
      if (SKIP.has(cls) || !mesh.indices.length) {
        skipped++
        continue
      }
      const line = api.GetLine(modelID, eid)
      const p = props.get(eid) ?? {}
      const category = CLASS_TO_CATEGORY[cls] ?? 'generic'
      const name = String(val(line.Name) ?? cls)
      elements.push({
        id: `${idPrefix}${eid}`,
        tag: String(val(line.Tag) ?? `${cls.replace('IFC', '').slice(0, 4)}-${eid}`),
        name,
        category,
        system: String(p.System ?? p.SystemName ?? (category === 'pipe' || category === 'duct' ? 'Imported' : cls === 'IFCSLAB' || cls === 'IFCBEAM' || cls === 'IFCCOLUMN' ? 'Structure' : '')),
        level: storeyOf.get(eid) ?? levels[0]?.id ?? 'L00',
        material: String(p.Material ?? ''),
        geometry: { kind: 'mesh', positions: mesh.positions, indices: mesh.indices, offset: [0, 0, 0] },
        source: { format: 'ifc', globalId: String(val(line.GlobalId) ?? ''), ifcClass: cls, file: fileName },
        props: p
      })
    }
    return { elements, levels, skipped, file: fileName }
  } finally {
    api.CloseModel(modelID)
  }
}

const round = (n: number) => Math.round(n * 1e5) / 1e5

// ---------- Export ----------

const IFC_CLASS: Record<Category, string> = {
  wall: 'IFCWALL',
  slab: 'IFCSLAB',
  column: 'IFCCOLUMN',
  beam: 'IFCBEAM',
  pipe: 'IFCPIPESEGMENT',
  duct: 'IFCDUCTSEGMENT',
  tray: 'IFCCABLECARRIERSEGMENT',
  equipment: 'IFCUNITARYEQUIPMENT',
  generic: 'IFCBUILDINGELEMENTPROXY'
}

const B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$'

/** IFC compressed GUID (22 characters) from 16 random bytes. */
export function ifcGuid(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  let n = 0n
  for (const b of bytes) n = (n << 8n) | BigInt(b)
  let s = ''
  for (let i = 0; i < 22; i++) {
    s = B64[Number(n & 63n)] + s
    n >>= 6n
  }
  return B64[Number(BigInt(B64.indexOf(s[0])) & 3n)] + s.slice(1)
}

/** STEP string literal with ISO 10303-21 escaping for non-ASCII (e.g. Arabic) text. */
export function stepString(s: string): string {
  let out = ''
  let wide = ''
  const flush = () => {
    if (wide) out += `\\X2\\${wide}\\X0\\`
    wide = ''
  }
  for (const ch of s) {
    const code = ch.codePointAt(0)!
    if (code > 126 || code < 32) {
      if (code > 0xffff) continue
      wide += code.toString(16).toUpperCase().padStart(4, '0')
    } else {
      flush()
      out += ch === "'" ? "''" : ch === '\\' ? '\\\\' : ch
    }
  }
  flush()
  return `'${out}'`
}

const num = (n: number) => {
  const r = Math.round(n * 1e6) / 1e6
  return Number.isInteger(r) ? `${r}.` : String(r)
}

class StepWriter {
  lines: string[] = []
  private n = 0
  add(entity: string): string {
    this.n++
    this.lines.push(`#${this.n}=${entity};`)
    return `#${this.n}`
  }
  point(p: Vec3) {
    return this.add(`IFCCARTESIANPOINT((${p.map(num).join(',')}))`)
  }
  dir(d: Vec3) {
    return this.add(`IFCDIRECTION((${d.map(num).join(',')}))`)
  }
  axis(origin: Vec3, z?: Vec3, x?: Vec3) {
    return this.add(`IFCAXIS2PLACEMENT3D(${this.point(origin)},${z ? this.dir(z) : '$'},${x ? this.dir(x) : '$'})`)
  }
}

/** Write an IFC4 (ReferenceView-style) file with swept solids for parametric elements. */
export function exportIfc(doc: ProjectDoc, fileName = 'model.ifc'): string {
  const w = new StepWriter()
  const g = () => stepString(ifcGuid())
  const units = [
    w.add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)'),
    w.add('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)'),
    w.add('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)'),
    w.add('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)')
  ]
  const ua = w.add(`IFCUNITASSIGNMENT((${units.join(',')}))`)
  const world = w.axis([0, 0, 0])
  const ctx = w.add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${world},$)`)
  const body = w.add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${ctx},$,.MODEL_VIEW.,$)`)
  const project = w.add(`IFCPROJECT(${g()},$,${stepString(doc.info.name)},$,$,$,$,(${ctx}),${ua})`)
  const sitePl = w.add(`IFCLOCALPLACEMENT($,${w.axis([0, 0, 0])})`)
  const site = w.add(`IFCSITE(${g()},$,'Site',$,$,${sitePl},$,$,.ELEMENT.,$,$,$,$,$)`)
  const bldPl = w.add(`IFCLOCALPLACEMENT(${sitePl},${w.axis([0, 0, 0])})`)
  const building = w.add(`IFCBUILDING(${g()},$,${stepString(doc.info.name)},$,$,${bldPl},$,$,.ELEMENT.,$,$,$)`)
  w.add(`IFCRELAGGREGATES(${g()},$,$,$,${project},(${site}))`)
  w.add(`IFCRELAGGREGATES(${g()},$,$,$,${site},(${building}))`)

  const storeys = new Map<string, string>()
  for (const l of doc.levels) {
    const pl = w.add(`IFCLOCALPLACEMENT(${bldPl},${w.axis([0, 0, l.elevation])})`)
    storeys.set(l.id, w.add(`IFCBUILDINGSTOREY(${g()},$,${stepString(l.name)},$,$,${pl},$,$,.ELEMENT.,${num(l.elevation)})`))
  }
  if (storeys.size) w.add(`IFCRELAGGREGATES(${g()},$,$,$,${building},(${[...storeys.values()].join(',')}))`)

  const contained = new Map<string, string[]>()
  const z: Vec3 = [0, 0, 1]
  for (const el of doc.elements) {
    const geo = el.geometry
    let placement: string
    let item: string
    let repType = 'SweptSolid'
    if (geo.kind === 'sweep') {
      const f = sweepFrame(geo.start, geo.end)
      const h = geo.profile.kind === 'rect' ? geo.profile.height : geo.profile.diameter
      const origin: Vec3 = geo.anchor === 'bottom' ? [geo.start[0] + f.z.x * h / 2, geo.start[1] + f.z.y * h / 2, geo.start[2] + f.z.z * h / 2] : geo.start
      placement = w.add(`IFCLOCALPLACEMENT($,${w.axis(origin, [f.x.x, f.x.y, f.x.z], [f.y.x, f.y.y, f.y.z])})`)
      const p2 = w.add(`IFCAXIS2PLACEMENT2D(${w.add('IFCCARTESIANPOINT((0.,0.))')},$)`)
      const profile =
        geo.profile.kind === 'rect'
          ? w.add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${p2},${num(geo.profile.width)},${num(geo.profile.height)})`)
          : w.add(`IFCCIRCLEPROFILEDEF(.AREA.,$,${p2},${num(geo.profile.diameter / 2)})`)
      item = w.add(`IFCEXTRUDEDAREASOLID(${profile},${w.axis([0, 0, 0])},${w.dir(z)},${num(Math.max(f.length, 1e-3))})`)
    } else if (geo.kind === 'box' || geo.kind === 'cylinder') {
      const rz = geo.kind === 'box' ? geo.rotZ : 0
      placement = w.add(`IFCLOCALPLACEMENT($,${w.axis(geo.origin, z, [Math.cos(rz), Math.sin(rz), 0])})`)
      const p2 = w.add(`IFCAXIS2PLACEMENT2D(${w.add('IFCCARTESIANPOINT((0.,0.))')},$)`)
      const profile =
        geo.kind === 'box'
          ? w.add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${p2},${num(geo.size[0])},${num(geo.size[1])})`)
          : w.add(`IFCCIRCLEPROFILEDEF(.AREA.,$,${p2},${num(geo.diameter / 2)})`)
      const depth = geo.kind === 'box' ? geo.size[2] : geo.height
      item = w.add(`IFCEXTRUDEDAREASOLID(${profile},${w.axis([0, 0, 0])},${w.dir(z)},${num(depth)})`)
    } else {
      placement = w.add(`IFCLOCALPLACEMENT($,${w.axis(geo.offset)})`)
      const pts: string[] = []
      for (let i = 0; i < geo.positions.length; i += 3) pts.push(`(${num(geo.positions[i])},${num(geo.positions[i + 1])},${num(geo.positions[i + 2])})`)
      const list = w.add(`IFCCARTESIANPOINTLIST3D((${pts.join(',')}),$)`)
      const tris: string[] = []
      for (let i = 0; i < geo.indices.length; i += 3) tris.push(`(${geo.indices[i] + 1},${geo.indices[i + 1] + 1},${geo.indices[i + 2] + 1})`)
      item = w.add(`IFCTRIANGULATEDFACESET(${list},$,.T.,(${tris.join(',')}),$)`)
      repType = 'Tessellation'
    }
    const rep = w.add(`IFCSHAPEREPRESENTATION(${body},'Body','${repType}',(${item}))`)
    const pds = w.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${rep}))`)
    const cls = IFC_CLASS[el.category]
    const ent = w.add(`${cls}(${stepString(el.source?.globalId || ifcGuid())},$,${stepString(el.name)},$,$,${placement},${pds},${stepString(el.tag)},.NOTDEFINED.)`)
    const pv = (name: string, v: string) => w.add(`IFCPROPERTYSINGLEVALUE(${stepString(name)},$,IFCLABEL(${stepString(v)}),$)`)
    const pset = w.add(`IFCPROPERTYSET(${g()},$,'Archeon_Common',$,(${[pv('System', el.system), pv('Material', el.material), pv('ArcheonId', el.id)].join(',')}))`)
    w.add(`IFCRELDEFINESBYPROPERTIES(${g()},$,$,$,(${ent}),${pset})`)
    const st = storeys.has(el.level) ? el.level : doc.levels[0]?.id
    if (st) contained.set(st, [...(contained.get(st) ?? []), ent])
  }
  for (const [lid, ents] of contained) w.add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${g()},$,$,$,(${ents.join(',')}),${storeys.get(lid)})`)

  const now = new Date().toISOString().slice(0, 19)
  return [
    'ISO-10303-21;',
    'HEADER;',
    "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');",
    `FILE_NAME(${stepString(fileName)},'${now}',(${stepString(doc.info.author || '')}),(''),'Archeon','Archeon','');`,
    "FILE_SCHEMA(('IFC4'));",
    'ENDSEC;',
    'DATA;',
    ...w.lines,
    'ENDSEC;',
    'END-ISO-10303-21;',
    ''
  ].join('\n')
}
