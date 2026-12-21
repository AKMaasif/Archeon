import {
  AmbientLight,
  Box3,
  BufferGeometry,
  Color,
  DirectionalLight,
  EdgesGeometry,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  Line,
  Matrix4,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  OrthographicCamera,
  PerspectiveCamera,
  Plane,
  Raycaster,
  Scene,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js'
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from 'three-mesh-bvh'
import { applyEdits } from '../../core/fix'
import { buildGeometry } from '../../core/geometry'
import type { Element, Geometry, Vec3 } from '../../core/types'
import { useStore, type Tool } from '../../store'
import type { ViewerHandle } from '../viewer-bridge'
import { ACCENT, CLEARANCE, elementColor, HARD, PREVIEW_OK } from './colors'

BufferGeometry.prototype.computeBoundsTree = computeBoundsTree
BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree
Mesh.prototype.raycast = acceleratedRaycast

type MatState = 'normal' | 'selected' | 'ghost' | 'clash'

interface Entry {
  el: Element
  mesh: Mesh
  edges?: LineSegments
}

export interface Overlay {
  hover?: { x: number; y: number; text: string }
  measure?: { x: number; y: number; text: string }
  draw?: { x: number; y: number; text: string }
  cursor?: Vec3
  snapKind?: 'grid' | 'end' | 'surface'
}

const LINEAR: Tool[] = ['wall', 'beam', 'pipe', 'duct', 'tray']
const POINT: Tool[] = ['column', 'equipment', 'generic']

/**
 * Owns the three.js scene: rendering on demand, picking, the transform gizmo, drawing
 * tools, clash markers, proposal previews and section box. React only mounts it.
 */
export class SceneController implements ViewerHandle {
  renderer: WebGLRenderer
  scene = new Scene()
  persp: PerspectiveCamera
  ortho: OrthographicCamera
  camera: PerspectiveCamera | OrthographicCamera
  controls: OrbitControls
  gizmo: TransformControls
  private pivot = new Object3D()
  private entries = new Map<string, Entry>()
  private materials = new Map<string, Material>()
  private modelRoot = new Group()
  private markerRoot = new Group()
  private previewRoot = new Group()
  private toolRoot = new Group()
  private grid = new Group()
  private raycaster = new Raycaster()
  private needsRender = true
  private frame = 0
  private unsub: (() => void)[] = []
  private ro: ResizeObserver
  private clipPlanes: Plane[] = []
  private drawStart: Vec3 | null = null
  private measureStart: Vec3 | null = null
  private dragStart: { pos: Vector3; rot: number; scale: Vector3 } | null = null
  private downAt: { x: number; y: number } | null = null
  onOverlay: (o: Overlay) => void = () => {}
  private overlay: Overlay = {}

  constructor(private host: HTMLElement) {
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.localClippingEnabled = true
    host.appendChild(this.renderer.domElement)

    this.persp = new PerspectiveCamera(45, 1, 0.05, 5000)
    this.persp.up.set(0, 0, 1)
    this.persp.position.set(-12, -16, 14)
    this.ortho = new OrthographicCamera(-10, 10, 10, -10, -5000, 5000)
    this.ortho.up.set(0, 0, 1)
    this.camera = this.persp

    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.12
    this.controls.screenSpacePanning = true
    this.controls.addEventListener('change', () => this.invalidate())

    this.gizmo = new TransformControls(this.camera, this.renderer.domElement)
    this.gizmo.setSize(0.85)
    this.gizmo.addEventListener('dragging-changed', (e) => this.onGizmoDrag(!!e.value))
    this.gizmo.addEventListener('objectChange', () => this.onGizmoChange())
    this.gizmo.addEventListener('change', () => this.invalidate())
    this.scene.add(this.pivot, this.gizmo.getHelper())

    const hemi = new HemisphereLight(0xdfe9f5, 0x30343a, 1.6)
    hemi.position.set(0, 0, 1)
    const sun = new DirectionalLight(0xffffff, 1.6)
    sun.position.set(-30, -40, 60)
    this.scene.add(hemi, sun, new AmbientLight(0xffffff, 0.25))
    this.scene.add(this.modelRoot, this.markerRoot, this.previewRoot, this.toolRoot, this.grid)

    const el = this.renderer.domElement
    el.addEventListener('pointerdown', this.onPointerDown)
    el.addEventListener('pointerup', this.onPointerUp)
    el.addEventListener('pointermove', this.onPointerMove)
    el.addEventListener('pointerleave', () => this.setOverlay({ hover: undefined }))
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault()
      this.cancelTool()
    })
    window.addEventListener('keydown', this.onKey)

    this.ro = new ResizeObserver(() => this.resize())
    this.ro.observe(host)
    this.resize()

    // React to store changes.
    let prev = useStore.getState()
    this.syncAll()
    this.unsub.push(
      useStore.subscribe((s) => {
        if (s.doc.elements !== prev.doc.elements) this.syncElements()
        if (s.doc.elements !== prev.doc.elements || s.selection !== prev.selection || s.isolated !== prev.isolated || s.xray !== prev.xray || s.activeGroup !== prev.activeGroup || s.groups !== prev.groups) this.syncStyles()
        if (s.selection !== prev.selection || s.tool !== prev.tool || s.transformMode !== prev.transformMode || s.doc.elements !== prev.doc.elements) this.syncGizmo()
        if (s.clashes !== prev.clashes || s.activeGroup !== prev.activeGroup) this.syncMarkers()
        if (s.preview !== prev.preview || s.proposals !== prev.proposals) this.syncPreview()
        if (s.activeLevel !== prev.activeLevel || s.view.grid !== prev.view.grid || s.doc.levels !== prev.doc.levels || s.snap !== prev.snap) this.syncGrid()
        if (s.view.ortho !== prev.view.ortho) this.setOrtho(s.view.ortho)
        if (s.view.section !== prev.view.section || (s.view.section && (s.selection !== prev.selection || s.isolated !== prev.isolated))) this.syncSection()
        if (s.tool !== prev.tool) this.cancelTool()
        prev = s
      })
    )
    const loop = () => {
      this.frame = requestAnimationFrame(loop)
      const moved = this.controls.update()
      if (moved || this.needsRender) {
        this.needsRender = false
        this.renderer.render(this.scene, this.camera)
      }
    }
    loop()
  }

  dispose() {
    cancelAnimationFrame(this.frame)
    this.unsub.forEach((u) => u())
    this.ro.disconnect()
    window.removeEventListener('keydown', this.onKey)
    this.gizmo.dispose()
    this.controls.dispose()
    for (const e of this.entries.values()) this.disposeEntry(e)
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  invalidate() {
    this.needsRender = true
  }

  private resize() {
    const w = this.host.clientWidth || 1
    const h = this.host.clientHeight || 1
    this.renderer.setSize(w, h)
    this.persp.aspect = w / h
    this.persp.updateProjectionMatrix()
    this.updateOrthoFrustum()
    this.invalidate()
  }

  private updateOrthoFrustum() {
    const w = this.host.clientWidth || 1
    const h = this.host.clientHeight || 1
    const dist = this.persp.position.distanceTo(this.controls.target)
    const half = dist * Math.tan((this.persp.fov * Math.PI) / 360)
    this.ortho.left = (-half * w) / h
    this.ortho.right = (half * w) / h
    this.ortho.top = half
    this.ortho.bottom = -half
    this.ortho.updateProjectionMatrix()
  }

  private setOrtho(on: boolean) {
    const from = this.camera
    this.updateOrthoFrustum()
    this.camera = on ? this.ortho : this.persp
    this.camera.position.copy(from.position)
    this.camera.quaternion.copy(from.quaternion)
    this.controls.object = this.camera
    this.gizmo.camera = this.camera
    this.controls.update()
    this.invalidate()
  }

  // ---------- Elements ----------

  private material(color: string, state: MatState, xray: boolean): Material {
    const key = `${color}|${state}|${xray}|${this.clipPlanes.length}`
    let m = this.materials.get(key)
    if (!m) {
      const base = new Color(color)
      const ghost = state === 'ghost'
      const std = new MeshStandardMaterial({
        color: state === 'selected' ? base.clone().lerp(new Color(ACCENT), 0.45) : state === 'clash' ? base.clone().lerp(new Color(HARD), 0.35) : base,
        roughness: 0.65,
        metalness: 0.05,
        transparent: ghost || xray,
        opacity: ghost ? 0.1 : xray ? 0.35 : 1,
        depthWrite: !(ghost || xray),
        emissive: state === 'selected' ? new Color(ACCENT) : state === 'clash' ? new Color(HARD) : new Color(0),
        emissiveIntensity: state === 'selected' ? 0.35 : state === 'clash' ? 0.25 : 0,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
        clippingPlanes: this.clipPlanes.length ? this.clipPlanes : null
      })
      this.materials.set(key, std)
      m = std
    }
    return m
  }

  private disposeEntry(e: Entry) {
    e.mesh.geometry.disposeBoundsTree?.()
    e.mesh.geometry.dispose()
    e.edges?.geometry.dispose()
    this.modelRoot.remove(e.mesh)
    if (e.edges) this.modelRoot.remove(e.edges)
  }

  private syncAll() {
    this.syncElements()
    this.syncStyles()
    this.syncGizmo()
    this.syncMarkers()
    this.syncGrid()
  }

  private syncElements() {
    const els = useStore.getState().doc.elements
    const seen = new Set<string>()
    for (const el of els) {
      seen.add(el.id)
      const cur = this.entries.get(el.id)
      if (cur && cur.el === el) continue
      if (cur && cur.el.geometry === el.geometry) {
        cur.el = el
        continue
      }
      if (cur) this.disposeEntry(cur)
      const geo = buildGeometry(el.geometry)
      geo.computeBoundsTree()
      const mesh = new Mesh(geo, this.material(elementColor(el), 'normal', false))
      mesh.userData.id = el.id
      const edges = new LineSegments(new EdgesGeometry(geo, 25), new LineBasicMaterial({ color: 0x0b0e12, transparent: true, opacity: 0.35 }))
      edges.userData.id = el.id
      edges.raycast = () => {}
      this.modelRoot.add(mesh, edges)
      this.entries.set(el.id, { el, mesh, edges })
    }
    for (const [id, e] of this.entries) {
      if (!seen.has(id)) {
        this.disposeEntry(e)
        this.entries.delete(id)
      }
    }
    this.invalidate()
  }

  private syncStyles() {
    const s = useStore.getState()
    const sel = new Set(s.selection)
    const iso = s.isolated ? new Set(s.isolated) : null
    const clashIds = new Set<string>()
    if (s.activeGroup) {
      const g = s.groups.find((x) => x.id === s.activeGroup)
      for (const cid of g?.clashIds ?? []) {
        const c = s.clashes.find((x) => x.id === cid)
        if (c) {
          clashIds.add(c.aId)
          clashIds.add(c.bId)
        }
      }
    }
    for (const e of this.entries.values()) {
      const hidden = !!e.el.hidden
      const ghost = !!iso && !iso.has(e.el.id)
      const state: MatState = sel.has(e.el.id) ? 'selected' : ghost ? 'ghost' : clashIds.has(e.el.id) ? 'clash' : 'normal'
      e.mesh.material = this.material(elementColor(e.el), state, s.xray && state === 'normal')
      e.mesh.visible = !hidden
      if (e.edges) {
        e.edges.visible = !hidden && !ghost
        ;(e.edges.material as LineBasicMaterial).color.set(sel.has(e.el.id) ? ACCENT : 0x0b0e12)
        ;(e.edges.material as LineBasicMaterial).opacity = sel.has(e.el.id) ? 1 : 0.35
        ;(e.edges.material as LineBasicMaterial).clippingPlanes = this.clipPlanes.length ? this.clipPlanes : null
      }
    }
    this.invalidate()
  }

  private selectionBox(ids?: string[]): Box3 {
    const b = new Box3()
    const list = ids ?? [...this.entries.keys()]
    for (const id of list) {
      const e = this.entries.get(id)
      if (!e || e.el.hidden) continue
      e.mesh.geometry.computeBoundingBox()
      b.union(e.mesh.geometry.boundingBox!)
    }
    return b
  }

  // ---------- Camera ----------

  fitAll() {
    const iso = useStore.getState().isolated
    this.fitBox(this.selectionBox(iso ?? undefined), 0.9)
  }

  zoomTo(ids: string[]) {
    if (!ids.length) return
    this.fitBox(this.selectionBox(ids), 1.05)
  }

  private fitBox(b: Box3, pad = 1.25) {
    if (b.isEmpty()) b.set(new Vector3(-5, -5, 0), new Vector3(5, 5, 3))
    const c = b.getCenter(new Vector3())
    const r = Math.max(b.getSize(new Vector3()).length() / 2, 1.5) * pad
    const dir = this.persp.position.clone().sub(this.controls.target)
    if (dir.lengthSq() < 1e-6) dir.set(-1, -1.3, 1)
    dir.normalize()
    const dist = r / Math.sin((this.persp.fov * Math.PI) / 360)
    this.controls.target.copy(c)
    this.persp.position.copy(c).addScaledVector(dir, dist)
    this.ortho.position.copy(this.persp.position)
    this.ortho.zoom = 1
    this.updateOrthoFrustum()
    this.camera.lookAt(c)
    this.controls.update()
    this.invalidate()
  }

  setView(v: 'top' | 'front' | 'right' | 'iso') {
    const dirs: Record<string, Vector3> = {
      top: new Vector3(0, -0.001, 1),
      front: new Vector3(0, -1, 0.0001),
      right: new Vector3(1, 0, 0.0001),
      iso: new Vector3(-1, -1.3, 1)
    }
    const t = this.controls.target
    const d = this.camera.position.distanceTo(t)
    this.persp.position.copy(t).addScaledVector(dirs[v].normalize(), d)
    this.ortho.position.copy(this.persp.position)
    this.camera.lookAt(t)
    this.controls.update()
    this.fitAll()
  }

  screenshot(): string {
    this.renderer.render(this.scene, this.camera)
    return this.renderer.domElement.toDataURL('image/png')
  }

  // ---------- Grid / work plane ----------

  private levelZ(): number {
    const s = useStore.getState()
    return s.doc.levels.find((l) => l.id === s.activeLevel)?.elevation ?? 0
  }

  private syncGrid() {
    const s = useStore.getState()
    this.grid.clear()
    this.grid.visible = s.view.grid
    const z = this.levelZ() + 0.001
    const ext = 60
    const minor: number[] = []
    const major: number[] = []
    for (let i = -ext; i <= ext; i += 1) {
      const arr = i % 5 === 0 ? major : minor
      arr.push(-ext, i, z, ext, i, z, i, -ext, z, i, ext, z)
    }
    const mk = (pts: number[], color: number, opacity: number) => {
      const g = new BufferGeometry()
      g.setAttribute('position', new Float32BufferAttribute(pts, 3))
      const l = new LineSegments(g, new LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }))
      l.raycast = () => {}
      return l
    }
    this.grid.add(mk(minor, 0x8fa3b8, 0.12), mk(major, 0x8fa3b8, 0.28))
    const axis = (a: number[], color: number) => {
      const g = new BufferGeometry()
      g.setAttribute('position', new Float32BufferAttribute(a, 3))
      const l = new Line(g, new LineBasicMaterial({ color, transparent: true, opacity: 0.8 }))
      l.raycast = () => {}
      return l
    }
    this.grid.add(axis([0, 0, z, 3, 0, z], 0xff5a5f), axis([0, 0, z, 0, 3, z], 0x7cc35b), axis([0, 0, z, 0, 0, z + 3], 0x3d9bff))
    this.invalidate()
  }

  // ---------- Clash markers & previews ----------

  private syncMarkers() {
    const s = useStore.getState()
    this.markerRoot.clear()
    const sphere = new SphereGeometry(0.09, 16, 12)
    for (const c of s.clashes) {
      if (c.status !== 'open') continue
      const active = s.activeGroup && c.groupId === s.activeGroup
      const m = new Mesh(sphere, new MeshBasicMaterial({ color: c.type === 'hard' ? HARD : CLEARANCE, depthTest: false, transparent: true, opacity: active ? 1 : 0.75 }))
      m.position.set(...c.point)
      m.scale.setScalar(active ? 1.6 : 1)
      m.renderOrder = 10
      m.userData.groupId = c.groupId
      this.markerRoot.add(m)
    }
    this.invalidate()
  }

  private syncPreview() {
    const s = useStore.getState()
    this.previewRoot.clear()
    if (!s.preview) return this.invalidate()
    const p = s.proposals[s.preview.groupId]?.find((x) => x.id === s.preview!.proposalId)
    if (!p) return this.invalidate()
    let after: Element[]
    try {
      after = applyEdits(s.doc.elements, p.edits)
    } catch {
      return
    }
    const before = new Map(s.doc.elements.map((e) => [e.id, e]))
    const mat = new MeshStandardMaterial({ color: p.passed ? PREVIEW_OK : HARD, transparent: true, opacity: 0.7, emissive: new Color(p.passed ? PREVIEW_OK : HARD), emissiveIntensity: 0.4 })
    for (const e of after) {
      if (before.get(e.id) === e) continue
      const g = buildGeometry(e.geometry)
      const m = new Mesh(g, mat)
      m.raycast = () => {}
      const edges = new LineSegments(new EdgesGeometry(g), new LineBasicMaterial({ color: 0xffffff }))
      this.previewRoot.add(m, edges)
    }
    // Show the original positions of changed elements as wireframes.
    for (const ed of p.edits) {
      const ent = this.entries.get(ed.elementId)
      if (ent) ent.mesh.material = this.material(elementColor(ent.el), 'ghost', false)
    }
    this.invalidate()
  }

  // ---------- Section box ----------

  private syncSection() {
    const s = useStore.getState()
    this.clipPlanes = []
    if (s.view.section) {
      const ids = s.selection.length ? s.selection : s.isolated ?? undefined
      const b = this.selectionBox(ids)
      if (!b.isEmpty()) {
        b.expandByScalar(ids ? 1.0 : 0)
        if (!ids) b.max.z = this.levelZ() + 2.5 // plan cut at 2.5 m above the active level
        this.clipPlanes = [
          new Plane(new Vector3(1, 0, 0), -b.min.x),
          new Plane(new Vector3(-1, 0, 0), b.max.x),
          new Plane(new Vector3(0, 1, 0), -b.min.y),
          new Plane(new Vector3(0, -1, 0), b.max.y),
          new Plane(new Vector3(0, 0, 1), -b.min.z),
          new Plane(new Vector3(0, 0, -1), b.max.z)
        ]
      }
    }
    this.syncStyles()
  }

  // ---------- Gizmo ----------

  private syncGizmo() {
    const s = useStore.getState()
    const ids = s.selection.filter((id) => this.entries.has(id))
    if (s.tool !== 'select' || !ids.length || ids.some((id) => this.entries.get(id)!.el.locked)) {
      this.gizmo.detach()
      this.invalidate()
      return
    }
    const b = this.selectionBox(ids)
    const c = b.getCenter(new Vector3())
    this.pivot.position.copy(c)
    this.pivot.rotation.set(0, 0, 0)
    this.pivot.scale.set(1, 1, 1)
    this.gizmo.attach(this.pivot)
    this.gizmo.setMode(s.transformMode)
    this.gizmo.translationSnap = s.snap.enabled ? s.snap.step : null
    this.gizmo.rotationSnap = s.snap.enabled ? Math.PI / 12 : null
    this.gizmo.scaleSnap = s.snap.enabled ? 0.05 : null
    // Plan rotation only: BIM elements rotate about the vertical axis.
    const rot = s.transformMode === 'rotate'
    this.gizmo.showX = !rot
    this.gizmo.showY = !rot
    this.gizmo.showZ = true
    this.invalidate()
  }

  private onGizmoDrag(dragging: boolean) {
    this.controls.enabled = !dragging
    if (dragging) {
      this.dragStart = { pos: this.pivot.position.clone(), rot: this.pivot.rotation.z, scale: this.pivot.scale.clone() }
      return
    }
    const start = this.dragStart
    this.dragStart = null
    if (!start) return
    const s = useStore.getState()
    // Reset the live transform on the meshes; the store rebuilds geometry.
    for (const id of s.selection) {
      const e = this.entries.get(id)
      if (e) {
        e.mesh.matrixAutoUpdate = true
        e.mesh.position.set(0, 0, 0)
        e.mesh.rotation.set(0, 0, 0)
        e.mesh.scale.set(1, 1, 1)
        if (e.edges) e.edges.matrixAutoUpdate = true
        e.edges?.position.set(0, 0, 0)
        e.edges?.rotation.set(0, 0, 0)
        e.edges?.scale.set(1, 1, 1)
      }
    }
    if (s.transformMode === 'translate') {
      const d = this.pivot.position.clone().sub(start.pos)
      if (d.lengthSq() > 1e-10) s.transformSelection('translate', [round(d.x), round(d.y), round(d.z)])
    } else if (s.transformMode === 'rotate') {
      const a = this.pivot.rotation.z - start.rot
      if (Math.abs(a) > 1e-6) s.transformSelection('rotate', a, [start.pos.x, start.pos.y, start.pos.z])
    } else {
      const k = this.pivot.scale
      if (Math.abs(k.x - 1) + Math.abs(k.y - 1) + Math.abs(k.z - 1) > 1e-6) s.transformSelection('scale', [k.x, k.y, k.z])
    }
    this.syncGizmo()
  }

  private onGizmoChange() {
    if (!this.dragStart) return
    const s = useStore.getState()
    const p0 = this.dragStart.pos
    for (const id of s.selection) {
      const e = this.entries.get(id)
      if (!e) continue
      for (const o of [e.mesh, e.edges].filter(Boolean) as Object3D[]) {
        if (s.transformMode === 'translate') o.position.copy(this.pivot.position).sub(p0)
        else {
          // Rotate/scale about the pivot: T(p) · Rz · S · T(-p)
          const m = new Matrix4()
            .makeTranslation(p0.x, p0.y, p0.z)
            .multiply(new Matrix4().makeRotationZ(this.pivot.rotation.z - this.dragStart.rot))
            .multiply(new Matrix4().makeScale(this.pivot.scale.x, this.pivot.scale.y, this.pivot.scale.z))
            .multiply(new Matrix4().makeTranslation(-p0.x, -p0.y, -p0.z))
          o.matrixAutoUpdate = false
          o.matrix.copy(m)
        }
      }
    }
    const d = this.pivot.position.clone().sub(p0)
    if (s.transformMode === 'translate') {
      const r = this.renderer.domElement.getBoundingClientRect()
      const sp = this.pivot.position.clone().project(this.camera)
      this.setOverlay({ draw: { x: ((sp.x + 1) / 2) * r.width, y: ((1 - sp.y) / 2) * r.height - 40, text: `Δ ${mm(d.x)}, ${mm(d.y)}, ${mm(d.z)}` } })
    }
    this.invalidate()
  }

  // ---------- Picking & tools ----------

  private ndc(e: PointerEvent): Vector2 {
    const r = this.renderer.domElement.getBoundingClientRect()
    return new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
  }

  private pick(e: PointerEvent): { id?: string; point?: Vector3; groupId?: string } {
    this.raycaster.setFromCamera(this.ndc(e), this.camera)
    this.raycaster.params.Line = { threshold: 0.02 }
    const markers = this.raycaster.intersectObjects(this.markerRoot.children, false)
    if (markers.length) return { groupId: markers[0].object.userData.groupId, point: markers[0].point }
    const iso = useStore.getState().isolated
    const isoSet = iso ? new Set(iso) : null
    const meshes = [...this.entries.values()].filter((x) => x.mesh.visible && (!isoSet || isoSet.has(x.el.id))).map((x) => x.mesh)
    const hits = this.raycaster.intersectObjects(meshes, false).filter((h) => !this.clipPlanes.length || this.clipPlanes.every((p) => p.distanceToPoint(h.point) >= -1e-4))
    if (!hits.length) return {}
    return { id: hits[0].object.userData.id, point: hits[0].point }
  }

  /** Point on the work plane (active level), snapped to grid or nearby element ends. */
  private workPoint(e: PointerEvent, z: number): { p: Vec3; kind: 'grid' | 'end' } | null {
    this.raycaster.setFromCamera(this.ndc(e), this.camera)
    const plane = new Plane(new Vector3(0, 0, 1), -z)
    const hit = this.raycaster.ray.intersectPlane(plane, new Vector3())
    if (!hit) return null
    const s = useStore.getState()
    // Endpoint snap within 0.25 m in plan.
    let best: Vec3 | null = null
    let bd = 0.25
    for (const en of this.entries.values()) {
      const g = en.el.geometry
      if (g.kind !== 'sweep') continue
      for (const q of [g.start, g.end]) {
        const d = Math.hypot(q[0] - hit.x, q[1] - hit.y)
        if (d < bd) {
          bd = d
          best = q
        }
      }
    }
    if (best) return { p: [best[0], best[1], z], kind: 'end' }
    const st = s.snap.enabled ? s.snap.step : 0
    const sn = (v: number) => (st ? Math.round(v / st) * st : v)
    return { p: [sn(hit.x), sn(hit.y), z], kind: 'grid' }
  }

  private onPointerDown = (e: PointerEvent) => {
    this.downAt = { x: e.clientX, y: e.clientY }
  }

  private onPointerUp = (e: PointerEvent) => {
    if (e.button !== 0 || !this.downAt) return
    const moved = Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y) > 4
    this.downAt = null
    if (moved || this.gizmo.dragging) return
    const s = useStore.getState()
    const tool = s.tool
    if (tool === 'select') {
      const hit = this.pick(e)
      if (hit.groupId) {
        s.focusGroup(hit.groupId)
        s.setBottom('clashes', true)
        return
      }
      if (hit.id) s.select([hit.id], e.shiftKey || e.ctrlKey)
      else if (!e.shiftKey) s.select([])
      return
    }
    if (tool === 'measure') {
      const hit = this.pick(e)
      const p = hit.point ?? (() => {
        const w = this.workPoint(e, this.levelZ())
        return w ? new Vector3(...w.p) : null
      })()
      if (!p) return
      if (!this.measureStart) {
        this.measureStart = [p.x, p.y, p.z]
        this.toolRoot.clear()
      } else {
        const a = new Vector3(...this.measureStart)
        this.drawLine(a, p, 0xffd166)
        const d = a.distanceTo(p)
        const r = this.renderer.domElement.getBoundingClientRect()
        const sp = a.clone().add(p).multiplyScalar(0.5).project(this.camera)
        this.setOverlay({ measure: { x: ((sp.x + 1) / 2) * r.width, y: ((1 - sp.y) / 2) * r.height, text: `${d.toFixed(3)} m  (Δx ${mm(p.x - a.x)} Δy ${mm(p.y - a.y)} Δz ${mm(p.z - a.z)})` } })
        this.measureStart = null
      }
      return
    }
    this.placeWithTool(e, tool)
  }

  private toolZ(tool: Tool): number {
    const s = useStore.getState()
    const z0 = this.levelZ()
    const P = s.params
    if (tool === 'beam') return z0 + P.beam.offset
    if (tool === 'pipe') return z0 + P.pipe.offset
    if (tool === 'duct') return z0 + P.duct.offset
    if (tool === 'tray') return z0 + P.tray.offset
    return z0
  }

  private geometryFor(tool: Tool, a: Vec3, b: Vec3): Geometry | null {
    const P = useStore.getState().params
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    switch (tool) {
      case 'wall':
        return len < 0.05 ? null : { kind: 'sweep', start: a, end: b, anchor: 'bottom', profile: { kind: 'rect', width: P.wall.thickness, height: P.wall.height } }
      case 'beam':
        return len < 0.05 ? null : { kind: 'sweep', start: a, end: b, anchor: 'center', profile: { kind: 'rect', width: P.beam.width, height: P.beam.depth } }
      case 'pipe':
        return len < 0.05 ? null : { kind: 'sweep', start: a, end: b, anchor: 'center', profile: { kind: 'circle', diameter: P.pipe.diameter } }
      case 'duct':
        return len < 0.05 ? null : { kind: 'sweep', start: a, end: b, anchor: 'center', profile: { kind: 'rect', width: P.duct.width, height: P.duct.height } }
      case 'tray':
        return len < 0.05 ? null : { kind: 'sweep', start: a, end: b, anchor: 'center', profile: { kind: 'rect', width: P.tray.width, height: P.tray.height } }
      case 'slab': {
        const sx = Math.abs(b[0] - a[0])
        const sy = Math.abs(b[1] - a[1])
        if (sx < 0.05 || sy < 0.05) return null
        return { kind: 'box', origin: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2] - P.slab.thickness], size: [sx, sy, P.slab.thickness], rotZ: 0 }
      }
      case 'column':
        return { kind: 'box', origin: a, size: [P.column.width, P.column.depth, P.column.height], rotZ: 0 }
      case 'equipment':
        return { kind: 'box', origin: a, size: [P.equipment.sx, P.equipment.sy, P.equipment.sz], rotZ: 0 }
      case 'generic':
        return { kind: 'box', origin: a, size: [P.generic.sx, P.generic.sy, P.generic.sz], rotZ: 0 }
      default:
        return null
    }
  }

  private placeWithTool(e: PointerEvent, tool: Tool) {
    const s = useStore.getState()
    const w = this.workPoint(e, this.toolZ(tool))
    if (!w) return
    let p = w.p
    if (POINT.includes(tool)) {
      const g = this.geometryFor(tool, p, p)
      if (g) this.create(tool, g)
      return
    }
    if (!this.drawStart) {
      this.drawStart = p
      return
    }
    if (e.shiftKey) p = orthoLock(this.drawStart, p)
    const g = this.geometryFor(tool, this.drawStart, p)
    if (!g) return
    this.create(tool, g)
    // Linear tools chain: the next segment starts where this one ended.
    this.drawStart = LINEAR.includes(tool) ? p : null
    if (!this.drawStart) this.toolRoot.clear()
    void s
  }

  private create(tool: Tool, geometry: Geometry) {
    const s = useStore.getState()
    const P = s.params
    const cat = tool as Element['category']
    const names: Record<string, string> = {
      wall: `Wall ${mmi(P.wall.thickness)}`,
      slab: `Slab ${mmi(P.slab.thickness)}`,
      column: `Column ${mmi(P.column.width)}×${mmi(P.column.depth)}`,
      beam: `Beam ${mmi(P.beam.width)}×${mmi(P.beam.depth)}`,
      pipe: `Pipe Ø${mmi(P.pipe.diameter)}`,
      duct: `Duct ${mmi(P.duct.width)}×${mmi(P.duct.height)}`,
      tray: `Cable tray ${mmi(P.tray.width)}×${mmi(P.tray.height)}`,
      equipment: 'Equipment',
      generic: 'Box'
    }
    const system = tool === 'pipe' ? P.pipe.system : tool === 'duct' ? P.duct.system : tool === 'tray' ? P.tray.system : ['wall'].includes(tool) ? 'Architecture' : ['slab', 'column', 'beam'].includes(tool) ? 'Structure' : ''
    const material = tool === 'pipe' ? P.pipe.material : tool === 'wall' ? 'Blockwork' : ['slab', 'column', 'beam'].includes(tool) ? 'Concrete C40' : ['duct', 'tray'].includes(tool) ? 'Galvanised steel' : ''
    s.addElement({ name: names[tool] ?? tool, category: cat, system, level: s.activeLevel, material, geometry })
  }

  private cancelTool() {
    this.drawStart = null
    this.measureStart = null
    this.toolRoot.clear()
    this.setOverlay({ draw: undefined, measure: undefined, cursor: undefined })
    this.invalidate()
  }

  private drawLine(a: Vector3, b: Vector3, color: number) {
    const g = new BufferGeometry().setFromPoints([a, b])
    const l = new Line(g, new LineBasicMaterial({ color, depthTest: false }))
    l.renderOrder = 20
    this.toolRoot.add(l)
  }

  private onPointerMove = (e: PointerEvent) => {
    const s = useStore.getState()
    const tool = s.tool
    if (tool === 'select' || tool === 'measure') {
      if (this.gizmo.dragging || e.buttons) return
      const hit = this.pick(e)
      const r = this.renderer.domElement.getBoundingClientRect()
      if (hit.id) {
        const el = this.entries.get(hit.id)?.el
        this.setOverlay({ hover: el ? { x: e.clientX - r.left, y: e.clientY - r.top, text: `${el.tag} · ${el.name}${el.system ? ' · ' + el.system : ''}` } : undefined })
      } else if (hit.groupId) {
        const g = s.groups.find((x) => x.id === hit.groupId)
        this.setOverlay({ hover: g ? { x: e.clientX - r.left, y: e.clientY - r.top, text: g.title } : undefined })
      } else this.setOverlay({ hover: undefined })
      if (tool === 'measure' && this.measureStart && hit.point) {
        this.toolRoot.clear()
        this.drawLine(new Vector3(...this.measureStart), hit.point, 0xffd166)
        this.invalidate()
      }
      return
    }
    const w = this.workPoint(e, this.toolZ(tool))
    if (!w) return
    this.toolRoot.clear()
    // Cursor marker
    const cur = new Mesh(new SphereGeometry(w.kind === 'end' ? 0.07 : 0.045, 12, 8), new MeshBasicMaterial({ color: w.kind === 'end' ? 0x36d399 : 0xffffff, depthTest: false }))
    cur.position.set(...w.p)
    cur.renderOrder = 30
    this.toolRoot.add(cur)
    let text: string | undefined
    if (this.drawStart || POINT.includes(tool)) {
      let b = w.p
      if (this.drawStart && e.shiftKey) b = orthoLock(this.drawStart, b)
      const g = this.geometryFor(tool, this.drawStart ?? w.p, b)
      if (g) {
        const geo = buildGeometry(g)
        const m = new Mesh(geo, new MeshStandardMaterial({ color: ACCENT, transparent: true, opacity: 0.45, depthWrite: false }))
        this.toolRoot.add(m, new LineSegments(new EdgesGeometry(geo), new LineBasicMaterial({ color: 0xffffff })))
      }
      if (this.drawStart) {
        const a = this.drawStart
        const L = Math.hypot(b[0] - a[0], b[1] - a[1])
        const ang = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI
        text = tool === 'slab' ? `${Math.abs(b[0] - a[0]).toFixed(2)} × ${Math.abs(b[1] - a[1]).toFixed(2)} m` : `${L.toFixed(3)} m  ∠ ${ang.toFixed(1)}°`
      }
    }
    const r = this.renderer.domElement.getBoundingClientRect()
    this.setOverlay({ draw: text ? { x: e.clientX - r.left + 16, y: e.clientY - r.top + 16, text } : undefined, cursor: w.p, snapKind: w.kind })
    this.invalidate()
  }

  private onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
    const s = useStore.getState()
    if (e.key === 'Escape') {
      if (this.drawStart || this.measureStart) this.cancelTool()
      else if (s.tool !== 'select') s.setTool('select')
      else s.select([])
    } else if (e.key === 'Delete' || e.key === 'Backspace') s.deleteSelection()
    else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      const k = e.key.toLowerCase()
      if (k === 'w') s.setTransformMode('translate')
      else if (k === 'e') s.setTransformMode('rotate')
      else if (k === 'r') s.setTransformMode('scale')
      else if (k === 'f') s.selection.length ? this.zoomTo(s.selection) : this.fitAll()
      else if (k === 'v') s.setTool('select')
      else if (k === 'm') s.setTool('measure')
    }
  }

  private setOverlay(o: Partial<Overlay>) {
    this.overlay = { ...this.overlay, ...o }
    this.onOverlay(this.overlay)
  }
}

const round = (n: number) => Math.round(n * 1000) / 1000
const mm = (m: number) => `${Math.round(m * 1000)}`
const mmi = (m: number) => Math.round(m * 1000)

function orthoLock(a: Vec3, b: Vec3): Vec3 {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  return Math.abs(dx) >= Math.abs(dy) ? [b[0], a[1], b[2]] : [a[0], b[1], b[2]]
}
