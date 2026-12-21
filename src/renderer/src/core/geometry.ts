import {
  Box3,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  Matrix4,
  Vector3
} from 'three'
import type { Element, Geometry, Profile, Vec3 } from './types'

const X = new Vector3(1, 0, 0)
const Z = new Vector3(0, 0, 1)

export const v3 = (p: Vec3) => new Vector3(p[0], p[1], p[2])
export const arr = (v: Vector3): Vec3 => [v.x, v.y, v.z]
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const round = (n: number, step = 0.001) => Math.round(n / step) * step

export function profileSize(p: Profile): { w: number; h: number } {
  return p.kind === 'rect' ? { w: p.width, h: p.height } : { w: p.diameter, h: p.diameter }
}

/**
 * Orthonormal frame for a sweep: x along the segment, y horizontal, z "up" in the
 * profile plane. Vertical segments fall back to world X for y.
 */
export function sweepFrame(start: Vec3, end: Vec3) {
  const dir = v3(end).sub(v3(start))
  const length = dir.length()
  const x = length > 1e-9 ? dir.clone().divideScalar(length) : X.clone()
  let y = new Vector3().crossVectors(Z, x)
  if (y.lengthSq() < 1e-9) y = new Vector3(0, 1, 0)
  y.normalize()
  const z = new Vector3().crossVectors(x, y).normalize()
  return { x, y, z, length }
}

/** Build a world-space, non-indexed-agnostic BufferGeometry for an element. */
export function buildGeometry(g: Geometry): BufferGeometry {
  switch (g.kind) {
    case 'sweep': {
      const { x, y, z, length } = sweepFrame(g.start, g.end)
      const { h } = profileSize(g.profile)
      const len = Math.max(length, 1e-3)
      let geo: BufferGeometry
      if (g.profile.kind === 'rect') {
        geo = new BoxGeometry(len, g.profile.width, g.profile.height)
      } else {
        const r = g.profile.diameter / 2
        geo = new CylinderGeometry(r, r, len, 20, 1)
        // Cylinder axis is +Y; turn it onto +X.
        geo.applyMatrix4(new Matrix4().makeRotationZ(-Math.PI / 2))
      }
      const basis = new Matrix4().makeBasis(x, y, z)
      const mid = v3(g.start).add(v3(g.end)).multiplyScalar(0.5)
      if (g.anchor === 'bottom') mid.addScaledVector(z, h / 2)
      basis.setPosition(mid)
      geo.applyMatrix4(basis)
      return geo
    }
    case 'box': {
      const [sx, sy, sz] = g.size
      const geo = new BoxGeometry(Math.max(sx, 1e-3), Math.max(sy, 1e-3), Math.max(sz, 1e-3))
      const m = new Matrix4().makeRotationZ(g.rotZ)
      m.setPosition(g.origin[0], g.origin[1], g.origin[2] + sz / 2)
      geo.applyMatrix4(m)
      return geo
    }
    case 'cylinder': {
      const r = g.diameter / 2
      const geo = new CylinderGeometry(r, r, Math.max(g.height, 1e-3), 24, 1)
      geo.applyMatrix4(new Matrix4().makeRotationX(Math.PI / 2))
      geo.translate(g.origin[0], g.origin[1], g.origin[2] + g.height / 2)
      return geo
    }
    case 'mesh': {
      const geo = new BufferGeometry()
      const pos = new Float32Array(g.positions.length)
      for (let i = 0; i < g.positions.length; i += 3) {
        pos[i] = g.positions[i] + g.offset[0]
        pos[i + 1] = g.positions[i + 1] + g.offset[1]
        pos[i + 2] = g.positions[i + 2] + g.offset[2]
      }
      geo.setAttribute('position', new BufferAttribute(pos, 3))
      geo.setIndex(g.indices)
      geo.computeVertexNormals()
      return geo
    }
  }
}

export function elementBox(el: Element): Box3 {
  const g = el.geometry
  if (g.kind === 'box' && g.rotZ === 0) {
    const [sx, sy, sz] = g.size
    return new Box3(
      new Vector3(g.origin[0] - sx / 2, g.origin[1] - sy / 2, g.origin[2]),
      new Vector3(g.origin[0] + sx / 2, g.origin[1] + sy / 2, g.origin[2] + sz)
    )
  }
  const geo = buildGeometry(g)
  geo.computeBoundingBox()
  const b = geo.boundingBox!.clone()
  geo.dispose()
  return b
}

export function elementCenter(el: Element): Vec3 {
  return arr(elementBox(el).getCenter(new Vector3()))
}

// ---------- Edits on parametric geometry ----------

export function translateGeometry(g: Geometry, d: Vec3): Geometry {
  switch (g.kind) {
    case 'sweep':
      return { ...g, start: add(g.start, d), end: add(g.end, d) }
    case 'box':
    case 'cylinder':
      return { ...g, origin: add(g.origin, d) }
    case 'mesh':
      return { ...g, offset: add(g.offset, d) }
  }
}

/** Rotate about a vertical axis through `pivot` (plan rotation, the usual BIM case). */
export function rotateGeometryZ(g: Geometry, angle: number, pivot: Vec3): Geometry {
  const rot = (p: Vec3): Vec3 => {
    const dx = p[0] - pivot[0]
    const dy = p[1] - pivot[1]
    const c = Math.cos(angle)
    const s = Math.sin(angle)
    return [pivot[0] + dx * c - dy * s, pivot[1] + dx * s + dy * c, p[2]]
  }
  switch (g.kind) {
    case 'sweep':
      return { ...g, start: rot(g.start), end: rot(g.end) }
    case 'box':
      return { ...g, origin: rot(g.origin), rotZ: g.rotZ + angle }
    case 'cylinder':
      return { ...g, origin: rot(g.origin) }
    case 'mesh': {
      // Bake the offset in, rotate in world space, and reset the offset.
      const positions = g.positions.slice()
      for (let i = 0; i < positions.length; i += 3) {
        const p = rot([
          positions[i] + g.offset[0],
          positions[i + 1] + g.offset[1],
          positions[i + 2] + g.offset[2]
        ])
        positions[i] = p[0]
        positions[i + 1] = p[1]
        positions[i + 2] = p[2]
      }
      return { ...g, positions, offset: [0, 0, 0] }
    }
  }
}

/** Scale about the element's own base point. */
export function scaleGeometry(g: Geometry, s: Vec3): Geometry {
  switch (g.kind) {
    case 'sweep': {
      const mid: Vec3 = [
        (g.start[0] + g.end[0]) / 2,
        (g.start[1] + g.end[1]) / 2,
        (g.start[2] + g.end[2]) / 2
      ]
      const half = sub(g.end, mid)
      const along = Math.max(Math.abs(s[0]), Math.abs(s[1]))
      const start = sub(mid, half.map((v) => v * along) as Vec3)
      const end = add(mid, half.map((v) => v * along) as Vec3)
      const profile: Profile =
        g.profile.kind === 'rect'
          ? { kind: 'rect', width: g.profile.width, height: g.profile.height * s[2] }
          : g.profile
      return { ...g, start, end, profile }
    }
    case 'box':
      return { ...g, size: [g.size[0] * s[0], g.size[1] * s[1], g.size[2] * s[2]] }
    case 'cylinder':
      return { ...g, diameter: g.diameter * Math.max(s[0], s[1]), height: g.height * s[2] }
    case 'mesh':
      return g
  }
}

// ---------- Measurements used by quantities ----------

export function sweepLength(g: Geometry): number {
  return g.kind === 'sweep' ? v3(g.end).distanceTo(v3(g.start)) : 0
}

/** Signed-tetrahedron volume of a closed triangle mesh. */
export function meshVolume(geo: BufferGeometry): number {
  const pos = geo.getAttribute('position')
  const idx = geo.getIndex()
  const a = new Vector3()
  const b = new Vector3()
  const c = new Vector3()
  let vol = 0
  const tri = (i0: number, i1: number, i2: number) => {
    a.fromBufferAttribute(pos, i0)
    b.fromBufferAttribute(pos, i1)
    c.fromBufferAttribute(pos, i2)
    vol += a.dot(new Vector3().crossVectors(b, c)) / 6
  }
  if (idx) for (let i = 0; i < idx.count; i += 3) tri(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2))
  else for (let i = 0; i < pos.count; i += 3) tri(i, i + 1, i + 2)
  return Math.abs(vol)
}

export function elementVolume(el: Element): number {
  const g = el.geometry
  switch (g.kind) {
    case 'sweep': {
      const L = sweepLength(g)
      return g.profile.kind === 'rect'
        ? L * g.profile.width * g.profile.height
        : L * Math.PI * (g.profile.diameter / 2) ** 2
    }
    case 'box':
      return g.size[0] * g.size[1] * g.size[2]
    case 'cylinder':
      return g.height * Math.PI * (g.diameter / 2) ** 2
    case 'mesh': {
      const geo = buildGeometry(g)
      const v = meshVolume(geo)
      geo.dispose()
      return v
    }
  }
}

/** Plan or face area depending on category: slab plan area, wall face area, duct surface. */
export function elementArea(el: Element): number {
  const g = el.geometry
  if (g.kind === 'box') return g.size[0] * g.size[1]
  if (g.kind === 'sweep') {
    const L = sweepLength(g)
    if (el.category === 'wall' && g.profile.kind === 'rect') return L * g.profile.height
    if (g.profile.kind === 'rect') return L * 2 * (g.profile.width + g.profile.height)
    return L * Math.PI * g.profile.diameter
  }
  if (g.kind === 'mesh') {
    const b = elementBox(el)
    return (b.max.x - b.min.x) * (b.max.y - b.min.y)
  }
  return 0
}

/** Outside diameter (mm) of common nominal pipe sizes (EN 10255 / ISO 4200). */
const DN_OD: [number, number][] = [
  [15, 21.3], [20, 26.9], [25, 33.7], [32, 42.4], [40, 48.3], [50, 60.3], [65, 76.1], [80, 88.9],
  [100, 114.3], [125, 139.7], [150, 168.3], [200, 219.1], [250, 273], [300, 323.9], [350, 355.6], [400, 406.4]
]

/** Map an outside diameter in metres to the nearest nominal size (within 6 %). */
export function nominalDN(od: number): string {
  const mm = od * 1000
  let best = DN_OD[0]
  for (const row of DN_OD) if (Math.abs(row[1] - mm) < Math.abs(best[1] - mm)) best = row
  return Math.abs(best[1] - mm) / best[1] <= 0.06 ? `DN${best[0]}` : `Ø${Math.round(mm)}`
}

/** Size key used to match rate card items: DN100, 600x400, 300 wide, 200 thk… */
export function sizeKey(el: Element): string {
  const g = el.geometry
  const mm = (m: number) => Math.round(m * 1000)
  if (g.kind === 'sweep') {
    if (g.profile.kind === 'circle') return nominalDN(g.profile.diameter)
    if (el.category === 'wall') return `${mm(g.profile.width)} thk`
    return `${mm(g.profile.width)}x${mm(g.profile.height)}`
  }
  if (g.kind === 'box') {
    if (el.category === 'slab') return `${mm(g.size[2])} thk`
    if (el.category === 'column') return `${mm(g.size[0])}x${mm(g.size[1])}`
    return `${mm(g.size[0])}x${mm(g.size[1])}x${mm(g.size[2])}`
  }
  if (g.kind === 'cylinder') return `D${mm(g.diameter)}`
  return '-'
}
