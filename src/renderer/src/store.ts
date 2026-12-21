import { create } from 'zustand'
import type { Settings } from '@shared/api'
import { DEFAULT_SETTINGS } from '@shared/api'
import { BRAND } from '@shared/brand'
import { detectClashes, type Prepared } from './core/clash'
import { CommandSchema, describeCommand, matchFilter, MUTATING, parseCommand, type Command } from './core/commands'
import { aiProposeLoop, applyEdits, proposeFixes, rankProposals, verifyProposal, type FixContext } from './core/fix'
import { rotateGeometryZ, scaleGeometry, translateGeometry, elementCenter } from './core/geometry'
import { groupClashes } from './core/grouping'
import { exportIfc, importIfc } from './core/ifc'
import { takeoff } from './core/quantities'
import { collectFacts, templateReport } from './core/report'
import { emptyProject, sampleProject } from './core/sample'
import type { AuditEntry, Category, Clash, ClashGroup, Edit, Element, Proposal, ProjectDoc, Vec3, VerifiedProposal } from './core/types'
import { translate, type Key, type Lang } from './i18n'
import { platform } from './platform'
import { viewer } from './ui/viewer-bridge'

export type Tool = 'select' | 'measure' | Category
export type TransformMode = 'translate' | 'rotate' | 'scale'
export type RibbonTab = 'home' | 'model' | 'coordinate' | 'cost' | 'view' | 'ai'
export type BottomTab = 'clashes' | 'quantities' | 'audit'

export interface ToolParams {
  wall: { thickness: number; height: number }
  slab: { thickness: number }
  column: { width: number; depth: number; height: number }
  beam: { width: number; depth: number; offset: number }
  pipe: { diameter: number; offset: number; system: string; material: string }
  duct: { width: number; height: number; offset: number; system: string }
  tray: { width: number; height: number; offset: number; system: string }
  equipment: { sx: number; sy: number; sz: number }
  generic: { sx: number; sy: number; sz: number }
}

export const DEFAULT_PARAMS: ToolParams = {
  wall: { thickness: 0.2, height: 3.0 },
  slab: { thickness: 0.25 },
  column: { width: 0.4, depth: 0.4, height: 3.6 },
  beam: { width: 0.3, depth: 0.6, offset: 3.4 },
  pipe: { diameter: 0.1143, offset: 2.8, system: 'Chilled water', material: 'Steel' },
  duct: { width: 0.6, height: 0.4, offset: 3.0, system: 'Supply air' },
  tray: { width: 0.3, height: 0.1, offset: 2.9, system: 'LV power' },
  equipment: { sx: 1.2, sy: 0.8, sz: 1.0 },
  generic: { sx: 1, sy: 1, sz: 1 }
}

interface Dialogs {
  settings: boolean
  command: boolean
  rules: boolean
  rateCard: boolean
  about: boolean
  project: boolean
  shortcuts: boolean
  report: string | null
}

export interface PendingCommand {
  text: string
  command?: Command
  preview?: string
  error?: string
  source: 'ai' | 'rules'
  busy?: boolean
}

interface State {
  screen: 'start' | 'workspace'
  doc: ProjectDoc
  filePath?: string
  dirty: boolean
  past: Element[][]
  future: Element[][]
  selection: string[]
  isolated: string[] | null
  xray: boolean
  tool: Tool
  transformMode: TransformMode
  activeLevel: string
  params: ToolParams
  snap: { enabled: boolean; step: number }
  view: { ortho: boolean; grid: boolean; section: boolean }
  clashes: Clash[]
  groups: ClashGroup[]
  clashRan: boolean
  clashMs: number
  activeGroup?: string
  proposals: Record<string, VerifiedProposal[]>
  proposing: Record<string, 'rules' | 'ai' | undefined>
  preview: { groupId: string; proposalId: string } | null
  ribbonTab: RibbonTab
  bottomTab: BottomTab
  bottomOpen: boolean
  lang: Lang
  settings: Settings
  dialogs: Dialogs
  pending: PendingCommand | null
  toast: { text: string; kind: 'info' | 'ok' | 'error' } | null
  busy: string | null

  t: (k: Key, v?: Record<string, string | number>) => string
  init: () => Promise<void>
  setLang: (l: Lang) => void
  saveSettings: (u: Parameters<typeof platform.setSettings>[0]) => Promise<void>
  openDialog: (d: keyof Dialogs, v?: boolean) => void
  showReport: (text: string | null) => void
  notify: (text: string, kind?: 'info' | 'ok' | 'error') => void

  newProject: () => void
  openSample: () => void
  openProject: (path?: string) => Promise<void>
  save: (saveAs?: boolean) => Promise<void>
  importIfcFile: () => Promise<void>
  exportIfcFile: () => Promise<void>
  exportCsv: () => Promise<void>
  updateInfo: (patch: Partial<ProjectDoc['info']>) => void
  updateDoc: (patch: Partial<Pick<ProjectDoc, 'rules' | 'rateCard' | 'levels'>>) => void

  commit: (elements: Element[], label: string, detail?: string) => void
  addElement: (el: Omit<Element, 'id' | 'tag'> & { tag?: string }) => Element
  updateElement: (id: string, patch: Partial<Element>) => void
  transformSelection: (kind: TransformMode, value: Vec3 | number, pivot?: Vec3) => void
  deleteSelection: () => void
  duplicateSelection: () => void
  undo: () => void
  redo: () => void

  setTool: (t: Tool) => void
  setTransformMode: (m: TransformMode) => void
  setParams: <K extends keyof ToolParams>(k: K, v: Partial<ToolParams[K]>) => void
  setActiveLevel: (id: string) => void
  setSnap: (s: Partial<State['snap']>) => void
  setView: (v: Partial<State['view']>) => void
  setXray: (v: boolean) => void
  select: (ids: string[], additive?: boolean) => void
  isolate: (ids: string[] | null) => void
  setHidden: (ids: string[], hidden: boolean) => void
  showAll: () => void
  setRibbonTab: (t: RibbonTab) => void
  setBottom: (t?: BottomTab, open?: boolean) => void

  runClash: () => void
  focusGroup: (id?: string) => void
  propose: (groupId: string, mode: 'rules' | 'ai') => Promise<void>
  previewProposal: (p: { groupId: string; proposalId: string } | null) => void
  decide: (groupId: string, proposalId: string, accept: boolean, reason?: string) => void
  ignoreGroup: (groupId: string) => void

  prepareCommand: (text: string) => Promise<void>
  confirmCommand: () => Promise<void>
  cancelCommand: () => void
  writeReport: (lang: Lang) => Promise<void>
}

const PREFIX: Record<Category, string> = { wall: 'W', slab: 'S', column: 'C', beam: 'B', pipe: 'P', duct: 'D', tray: 'CT', equipment: 'EQ', generic: 'X' }
let idSeq = 0
const newId = () => `E${Date.now().toString(36)}${(idSeq++).toString(36)}`

function nextTag(elements: Element[], cat: Category): string {
  const p = PREFIX[cat]
  let max = 0
  for (const e of elements) {
    const m = e.tag.match(new RegExp(`^${p}-(\\d+)$`))
    if (m) max = Math.max(max, Number(m[1]))
  }
  return `${p}-${String(max + 1).padStart(2, '0')}`
}

const HISTORY_LIMIT = 100
const prepCache = new Map<string, Prepared>()

function withStatus(clashes: Clash[], status: ProjectDoc['clashStatus']): Clash[] {
  return clashes.map((c) => (status[c.id] ? { ...c, status: status[c.id] } : c))
}

export const useStore = create<State>((set, get) => {
  const audit = (action: string, detail: string, extra: Partial<AuditEntry> = {}): AuditEntry => ({
    id: newId(),
    time: new Date().toISOString(),
    user: get().settings.user || 'Engineer',
    action,
    detail,
    ...extra
  })

  const loadDoc = (doc: ProjectDoc, filePath?: string) => {
    prepCache.clear()
    const first = [...doc.levels].sort((a, b) => a.elevation - b.elevation)[0]
    set({
      screen: 'workspace',
      doc: { ...doc, audit: doc.audit ?? [], clashStatus: doc.clashStatus ?? {} },
      filePath,
      dirty: false,
      past: [],
      future: [],
      selection: [],
      isolated: null,
      clashes: [],
      groups: [],
      clashRan: false,
      proposals: {},
      preview: null,
      activeGroup: undefined,
      activeLevel: first?.id ?? 'L00'
    })
    updateTitle()
    setTimeout(() => viewer()?.fitAll(), 50)
  }

  const updateTitle = () => {
    const s = get()
    platform.setTitle(`${s.dirty ? '• ' : ''}${s.doc.info.name} — ${BRAND.name}`)
  }

  let clashTimer: ReturnType<typeof setTimeout> | undefined
  const scheduleClash = () => {
    if (!get().clashRan) return
    clearTimeout(clashTimer)
    clashTimer = setTimeout(() => get().runClash(), 250)
  }

  const fixContext = (): FixContext => {
    const { doc, clashes } = get()
    return {
      elements: doc.elements,
      byId: new Map(doc.elements.map((e) => [e.id, e])),
      clashes: clashes.filter((c) => c.status === 'open'),
      rules: doc.rules,
      levels: doc.levels,
      rateCard: doc.rateCard,
      cache: prepCache
    }
  }

  const resolveFilter = (f?: Parameters<typeof matchFilter>[1]) => get().doc.elements.filter((e) => matchFilter(e, f)).map((e) => e.id)

  return {
    screen: 'start',
    doc: emptyProject(),
    dirty: false,
    past: [],
    future: [],
    selection: [],
    isolated: null,
    xray: false,
    tool: 'select',
    transformMode: 'translate',
    activeLevel: 'L00',
    params: DEFAULT_PARAMS,
    snap: { enabled: true, step: 0.05 },
    view: { ortho: false, grid: true, section: false },
    clashes: [],
    groups: [],
    clashRan: false,
    clashMs: 0,
    proposals: {},
    proposing: {},
    preview: null,
    ribbonTab: 'home',
    bottomTab: 'clashes',
    bottomOpen: true,
    lang: 'en',
    settings: DEFAULT_SETTINGS,
    dialogs: { settings: false, command: false, rules: false, rateCard: false, about: false, project: false, shortcuts: false, report: null },
    pending: null,
    toast: null,
    busy: null,

    t: (k, v) => translate(get().lang, k, v),

    async init() {
      const settings = await platform.getSettings()
      set({ settings, lang: settings.lang })
      document.documentElement.lang = settings.lang
      document.documentElement.dir = settings.lang === 'ar' ? 'rtl' : 'ltr'
    },
    setLang(l) {
      set({ lang: l })
      document.documentElement.lang = l
      document.documentElement.dir = l === 'ar' ? 'rtl' : 'ltr'
      platform.setSettings({ lang: l }).then((settings) => set({ settings }))
    },
    async saveSettings(u) {
      try {
        const settings = await platform.setSettings(u)
        set({ settings })
        get().notify('Settings saved', 'ok')
      } catch (e) {
        get().notify((e as Error).message, 'error')
      }
    },
    openDialog(d, v = true) {
      set((s) => ({ dialogs: { ...s.dialogs, [d]: v } }))
    },
    showReport(text) {
      set((s) => ({ dialogs: { ...s.dialogs, report: text } }))
    },
    notify(text, kind = 'info') {
      set({ toast: { text, kind } })
      setTimeout(() => {
        if (get().toast?.text === text) set({ toast: null })
      }, 4000)
    },

    newProject() {
      loadDoc(emptyProject())
    },
    openSample() {
      loadDoc(sampleProject())
    },
    async openProject(path) {
      const r = path ? await platform.readProject(path) : await platform.openProject()
      if (!r) return
      try {
        const doc = JSON.parse(r.content) as ProjectDoc
        if (doc.version !== 1 || !Array.isArray(doc.elements)) throw new Error('Not an Archeon project file')
        loadDoc(doc, r.path)
      } catch (e) {
        get().notify((e as Error).message, 'error')
      }
    },
    async save(saveAs) {
      const s = get()
      const path = await platform.saveProject(JSON.stringify(s.doc), saveAs ? undefined : s.filePath)
      if (path) {
        set({ filePath: path, dirty: false })
        updateTitle()
        get().notify(`Saved ${path}`, 'ok')
      }
    },
    async importIfcFile() {
      const f = await platform.openIfc()
      if (!f) return
      set({ busy: `Reading ${f.name}…` })
      try {
        const { IfcAPI } = await import('web-ifc')
        const api = new IfcAPI()
        api.SetWasmPath('./wasm/')
        await api.Init()
        const res = importIfc(api, f.data, f.name, `I${Date.now().toString(36)}_`)
        const s = get()
        // Merge levels by name so federated models share storeys.
        const levels = [...s.doc.levels]
        const remap = new Map<string, string>()
        for (const l of res.levels) {
          const same = levels.find((x) => x.name.toLowerCase() === l.name.toLowerCase() || Math.abs(x.elevation - l.elevation) < 0.01)
          if (same) remap.set(l.id, same.id)
          else levels.push(l)
        }
        const els = res.elements.map((e) => ({ ...e, level: remap.get(e.level) ?? e.level }))
        if (s.screen !== 'workspace') loadDoc({ ...emptyProject(), info: { ...emptyProject().info, name: f.name.replace(/\.ifc$/i, '') } })
        set((st) => ({ doc: { ...st.doc, levels } }))
        get().commit([...get().doc.elements, ...els], 'ifc.import', `Imported ${els.length} elements from ${f.name}${res.skipped ? ` (${res.skipped} spaces/openings skipped)` : ''}`)
        get().notify(`Imported ${els.length} elements from ${f.name}`, 'ok')
        setTimeout(() => viewer()?.fitAll(), 50)
      } catch (e) {
        get().notify(`IFC import failed: ${(e as Error).message}`, 'error')
      } finally {
        set({ busy: null })
      }
    },
    async exportIfcFile() {
      const s = get()
      const name = `${s.doc.info.name.replace(/[^\w\- ]+/g, '').trim() || 'model'}.ifc`
      const text = exportIfc(s.doc, name)
      const path = await platform.saveFile(name, text, [{ name: 'IFC model', extensions: ['ifc'] }])
      if (path) get().notify(`Exported IFC4: ${path}`, 'ok')
    },
    async exportCsv() {
      const s = get()
      const q = takeoff(s.doc.elements, s.doc.rateCard)
      const rows = [['Category', 'Description', 'Size', 'Material', 'Unit', 'Quantity', 'Rate code', `Cost low (${q.currency})`, `Cost high (${q.currency})`]]
      for (const l of q.lines) rows.push([l.category, l.description, l.size, l.material, l.unit, l.quantity.toFixed(3), l.rateCode ?? 'NOT PRICED', l.costLow?.toFixed(2) ?? '', l.costHigh?.toFixed(2) ?? ''])
      const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n')
      const path = await platform.saveFile('quantities.csv', '\ufeff' + csv, [{ name: 'CSV', extensions: ['csv'] }])
      if (path) get().notify(`Exported ${path}`, 'ok')
    },
    updateInfo(patch) {
      set((s) => ({ doc: { ...s.doc, info: { ...s.doc.info, ...patch } }, dirty: true }))
      updateTitle()
    },
    updateDoc(patch) {
      set((s) => ({ doc: { ...s.doc, ...patch }, dirty: true }))
      scheduleClash()
    },

    commit(elements, label, detail) {
      const s = get()
      const past = [...s.past, s.doc.elements].slice(-HISTORY_LIMIT)
      const ids = new Set(elements.map((e) => e.id))
      const entry = detail ? [audit(label, detail)] : []
      set({
        doc: { ...s.doc, elements, audit: [...s.doc.audit, ...entry] },
        past,
        future: [],
        dirty: true,
        selection: s.selection.filter((id) => ids.has(id)),
        proposals: {},
        preview: null
      })
      updateTitle()
      scheduleClash()
    },
    addElement(partial) {
      const s = get()
      const el: Element = { ...partial, id: newId(), tag: partial.tag ?? nextTag(s.doc.elements, partial.category) }
      get().commit([...s.doc.elements, el], 'model.create', `Created ${el.tag} (${el.name})`)
      set({ selection: [el.id] })
      return el
    },
    updateElement(id, patch) {
      const s = get()
      const el = s.doc.elements.find((e) => e.id === id)
      if (!el) return
      const changed = Object.keys(patch).filter((k) => k !== 'geometry')
      get().commit(
        s.doc.elements.map((e) => (e.id === id ? { ...e, ...patch } : e)),
        'model.edit',
        changed.length ? `Edited ${el.tag}: ${changed.join(', ')}` : undefined
      )
    },
    transformSelection(kind, value, pivot) {
      const s = get()
      const sel = new Set(s.selection)
      const locked = s.doc.elements.filter((e) => sel.has(e.id) && e.locked)
      if (locked.length) get().notify(`${locked.map((e) => e.tag).join(', ')} locked`, 'error')
      const els = s.doc.elements.map((e) => {
        if (!sel.has(e.id) || e.locked) return e
        if (kind === 'translate') return { ...e, geometry: translateGeometry(e.geometry, value as Vec3) }
        if (kind === 'rotate') return { ...e, geometry: rotateGeometryZ(e.geometry, value as number, pivot ?? elementCenter(e)) }
        return { ...e, geometry: scaleGeometry(e.geometry, value as Vec3) }
      })
      const tags = s.doc.elements.filter((e) => sel.has(e.id) && !e.locked).map((e) => e.tag)
      const what = kind === 'translate' ? `Moved by (${(value as Vec3).map((v) => Math.round(v * 1000)).join(', ')}) mm` : kind === 'rotate' ? `Rotated ${Math.round(((value as number) * 180) / Math.PI)}°` : 'Scaled'
      get().commit(els, 'model.transform', `${what}: ${tags.slice(0, 6).join(', ')}${tags.length > 6 ? '…' : ''}`)
    },
    deleteSelection() {
      const s = get()
      if (!s.selection.length) return
      const sel = new Set(s.selection)
      const tags = s.doc.elements.filter((e) => sel.has(e.id)).map((e) => e.tag)
      get().commit(s.doc.elements.filter((e) => !sel.has(e.id)), 'model.delete', `Deleted ${tags.join(', ')}`)
      set({ selection: [] })
    },
    duplicateSelection() {
      const s = get()
      const sel = s.doc.elements.filter((e) => s.selection.includes(e.id))
      if (!sel.length) return
      let all = s.doc.elements
      const copies: Element[] = []
      for (const e of sel) {
        const c: Element = { ...e, id: newId(), tag: nextTag(all, e.category), geometry: translateGeometry(e.geometry, [0.5, 0.5, 0]), source: undefined }
        copies.push(c)
        all = [...all, c]
      }
      get().commit(all, 'model.duplicate', `Duplicated ${sel.map((e) => e.tag).join(', ')}`)
      set({ selection: copies.map((c) => c.id) })
    },
    undo() {
      const s = get()
      const prev = s.past[s.past.length - 1]
      if (!prev) return
      set({ doc: { ...s.doc, elements: prev }, past: s.past.slice(0, -1), future: [s.doc.elements, ...s.future], dirty: true, proposals: {}, preview: null })
      scheduleClash()
    },
    redo() {
      const s = get()
      const next = s.future[0]
      if (!next) return
      set({ doc: { ...s.doc, elements: next }, future: s.future.slice(1), past: [...s.past, s.doc.elements], dirty: true, proposals: {}, preview: null })
      scheduleClash()
    },

    setTool(t) {
      set({ tool: t })
    },
    setTransformMode(m) {
      set({ transformMode: m })
    },
    setParams(k, v) {
      set((s) => ({ params: { ...s.params, [k]: { ...s.params[k], ...v } } }))
    },
    setActiveLevel(id) {
      set({ activeLevel: id })
    },
    setSnap(v) {
      set((s) => ({ snap: { ...s.snap, ...v } }))
    },
    setView(v) {
      set((s) => ({ view: { ...s.view, ...v } }))
    },
    setXray(v) {
      set({ xray: v })
    },
    select(ids, additive) {
      const s = get()
      if (!additive) set({ selection: ids })
      else {
        const cur = new Set(s.selection)
        for (const id of ids) {
          if (cur.has(id)) cur.delete(id)
          else cur.add(id)
        }
        set({ selection: [...cur] })
      }
    },
    isolate(ids) {
      set({ isolated: ids && ids.length ? ids : null })
    },
    setHidden(ids, hidden) {
      const s = get()
      const set2 = new Set(ids)
      set({ doc: { ...s.doc, elements: s.doc.elements.map((e) => (set2.has(e.id) ? { ...e, hidden } : e)) } })
    },
    showAll() {
      const s = get()
      set({ isolated: null, doc: { ...s.doc, elements: s.doc.elements.map((e) => (e.hidden ? { ...e, hidden: false } : e)) } })
    },
    setRibbonTab(t) {
      set({ ribbonTab: t })
    },
    setBottom(t, open) {
      set((s) => ({ bottomTab: t ?? s.bottomTab, bottomOpen: open ?? (t ? true : !s.bottomOpen) }))
    },

    runClash() {
      const s = get()
      const t0 = performance.now()
      const raw = detectClashes(s.doc.elements, s.doc.rules, { cache: prepCache })
      const clashes = withStatus(raw, s.doc.clashStatus)
      const groups = groupClashes(clashes, new Map(s.doc.elements.map((e) => [e.id, e])))
      // Keep the cache to the current element set.
      const ids = new Set(s.doc.elements.map((e) => e.id))
      for (const k of prepCache.keys()) if (!ids.has(k)) prepCache.delete(k)
      set({
        clashes,
        groups,
        clashRan: true,
        clashMs: performance.now() - t0,
        activeGroup: groups.find((g) => g.id === s.activeGroup) ? s.activeGroup : undefined,
        bottomOpen: true,
        bottomTab: s.bottomTab === 'audit' ? 'clashes' : s.bottomTab
      })
    },
    focusGroup(id) {
      const s = get()
      set({ activeGroup: id, preview: null })
      if (!id) {
        set({ isolated: null })
        return
      }
      const g = s.groups.find((x) => x.id === id)
      if (!g) return
      const ids = new Set<string>()
      for (const cid of g.clashIds) {
        const c = s.clashes.find((x) => x.id === cid)
        if (c) {
          ids.add(c.aId)
          ids.add(c.bId)
        }
      }
      // Isolate the problem so it is visible inside the model; everything else is ghosted.
      set({ selection: [...ids], isolated: [...ids] })
      viewer()?.zoomTo([...ids])
    },
    async propose(groupId, mode) {
      const s = get()
      const group = s.groups.find((g) => g.id === groupId)
      if (!group) return
      set({ proposing: { ...s.proposing, [groupId]: mode } })
      try {
        const ctx = fixContext()
        let verified: VerifiedProposal[]
        if (mode === 'rules' || s.settings.provider === 'offline') {
          if (mode === 'ai') get().notify('No AI model is configured, so the rule-based proposer was used. Set one up in Settings.', 'info')
          verified = rankProposals(proposeFixes(group, ctx).map((p) => verifyProposal(p, group, ctx)))
        } else {
          const res = await aiProposeLoop(group, ctx, async ({ context, feedback }) => {
            const r = await platform.aiPropose(context, feedback.map((f) => ({ summary: f.proposal.summary, edits: f.proposal.edits, failures: f.failures })))
            if (!r.ok) throw new Error(r.error)
            return parseAIProposals(r.data, groupId)
          })
          verified = res.verified
          get().notify(`AI proposed ${verified.length} option(s) in ${res.rounds} round(s); ${verified.filter((v) => v.passed).length} passed verification.`, 'info')
        }
        set((st) => ({ proposals: { ...st.proposals, [groupId]: [...(mode === 'ai' ? (st.proposals[groupId] ?? []).filter((p) => p.source === 'rules') : []), ...verified] } }))
      } catch (e) {
        get().notify(`Could not get proposals: ${(e as Error).message}`, 'error')
      } finally {
        set((st) => ({ proposing: { ...st.proposing, [groupId]: undefined } }))
      }
    },
    previewProposal(p) {
      set({ preview: p })
    },
    decide(groupId, proposalId, accept, reason) {
      const s = get()
      const p = s.proposals[groupId]?.find((x) => x.id === proposalId)
      const g = s.groups.find((x) => x.id === groupId)
      if (!p || !g) return
      if (!accept) {
        set({
          doc: { ...s.doc, audit: [...s.doc.audit, audit('fix.rejected', `${g.title}: ${p.summary}`, { reason, costDelta: p.costDelta })] },
          proposals: { ...s.proposals, [groupId]: s.proposals[groupId].filter((x) => x.id !== proposalId) },
          preview: null,
          dirty: true
        })
        return
      }
      if (!p.passed) {
        get().notify('Only verified options can be accepted.', 'error')
        return
      }
      const after = applyEdits(s.doc.elements, p.edits)
      const past = [...s.past, s.doc.elements].slice(-HISTORY_LIMIT)
      set({
        doc: {
          ...s.doc,
          elements: after,
          audit: [...s.doc.audit, audit('fix.accepted', `${g.title}: ${p.summary} (${p.source === 'ai' ? 'AI' : 'rules'})`, { reason, costDelta: p.costDelta })]
        },
        past,
        future: [],
        dirty: true,
        proposals: {},
        preview: null,
        activeGroup: undefined,
        isolated: null
      })
      updateTitle()
      get().runClash()
      get().notify(`Accepted: ${p.summary}`, 'ok')
    },
    ignoreGroup(groupId) {
      const s = get()
      const g = s.groups.find((x) => x.id === groupId)
      if (!g) return
      const clashStatus = { ...s.doc.clashStatus }
      for (const id of g.clashIds) clashStatus[id] = 'ignored'
      set({ doc: { ...s.doc, clashStatus, audit: [...s.doc.audit, audit('clash.ignored', g.title)] }, dirty: true, activeGroup: undefined })
      get().runClash()
    },

    async prepareCommand(text) {
      const s = get()
      const lang = /[\u0600-\u06FF]/.test(text) ? 'ar' : s.lang
      set({ pending: { text, source: 'rules', busy: true } })
      let command: Command | undefined
      let source: 'ai' | 'rules' = 'rules'
      if (s.settings.provider !== 'offline') {
        const ctx = {
          levels: s.doc.levels,
          systems: [...new Set(s.doc.elements.map((e) => e.system).filter(Boolean))],
          categories: ['wall', 'slab', 'column', 'beam', 'pipe', 'duct', 'tray', 'equipment', 'generic'],
          tags: s.doc.elements.slice(0, 400).map((e) => e.tag),
          selection: s.doc.elements.filter((e) => s.selection.includes(e.id)).map((e) => e.tag)
        }
        const r = await platform.aiCommand(text, ctx)
        if (r.ok) {
          const parsed = CommandSchema.safeParse(cleanAICommand(r.data))
          if (parsed.success) {
            command = parsed.data
            source = 'ai'
          }
        }
      }
      if (!command) {
        const r = parseCommand(text, s.doc.elements, s.doc.levels)
        command = r.command
        if (!command || r.error === 'nofilter') {
          set({ pending: { text, source, error: s.t('command.notUnderstood') } })
          return
        }
      }
      set({ pending: { text, command, source, preview: describeCommand(command, lang, s.doc.levels) } })
      // Read-only commands run straight away; changes wait for confirmation.
      if (!MUTATING.has(command.action)) await get().confirmCommand()
    },
    async confirmCommand() {
      const s = get()
      const c = s.pending?.command
      if (!c) return
      const ids = (f?: Parameters<typeof resolveFilter>[0]) => resolveFilter(f)
      switch (c.action) {
        case 'select':
          set({ selection: ids(c.filter) })
          break
        case 'isolate': {
          const x = ids(c.filter)
          set({ isolated: x, selection: [] })
          viewer()?.zoomTo(x)
          break
        }
        case 'hide':
          get().setHidden(ids(c.filter), true)
          break
        case 'show_all':
          get().showAll()
          break
        case 'zoom': {
          const x = ids(c.filter)
          set({ selection: x })
          viewer()?.zoomTo(x)
          break
        }
        case 'run_clash':
          get().runClash()
          break
        case 'show_clashes': {
          if (!get().clashRan) get().runClash()
          const st = get()
          const byId = new Map(st.doc.elements.map((e) => [e.id, e]))
          const hits = st.clashes.filter((cl) => {
            const a = byId.get(cl.aId)!
            const b = byId.get(cl.bId)!
            return (matchFilter(a, c.a) && matchFilter(b, c.b)) || (matchFilter(b, c.a) && matchFilter(a, c.b))
          })
          const els = [...new Set(hits.flatMap((h) => [h.aId, h.bId]))]
          set({ isolated: els.length ? els : null, selection: els, bottomOpen: true, bottomTab: 'clashes' })
          if (els.length) viewer()?.zoomTo(els)
          get().notify(st.lang === 'ar' ? `${hits.length} تعارض مطابق` : `${hits.length} matching clash(es)`, hits.length ? 'info' : 'ok')
          break
        }
        case 'move': {
          const x = ids(c.filter)
          set({ selection: x })
          get().transformSelection('translate', c.delta)
          break
        }
        case 'set_property': {
          const x = new Set(ids(c.filter))
          get().commit(
            s.doc.elements.map((e) => (x.has(e.id) && !e.locked ? { ...e, [c.property]: c.value } : e)),
            'model.edit',
            `Set ${c.property} = ${c.value} on ${x.size} element(s)`
          )
          break
        }
        case 'quantities':
          set({ bottomOpen: true, bottomTab: 'quantities', selection: c.filter ? ids(c.filter) : [] })
          break
        case 'report':
          set({ pending: null })
          await get().writeReport(c.language)
          return
        case 'view':
          viewer()?.setView(c.view)
          break
      }
      set((st) => ({ doc: { ...st.doc, audit: [...st.doc.audit, audit('command', `${s.pending?.text} → ${s.pending?.preview}`, { reason: s.pending?.source === 'ai' ? 'parsed by AI' : 'parsed offline' })] }, pending: null, dialogs: { ...st.dialogs, command: false } }))
    },
    cancelCommand() {
      set({ pending: null })
    },
    async writeReport(lang) {
      const s = get()
      if (!s.clashRan) get().runClash()
      const st = get()
      const facts = collectFacts(st.doc, st.clashes, st.groups, st.doc.audit, takeoff(st.doc.elements, st.doc.rateCard), st.doc.elements)
      set({ busy: lang === 'ar' ? 'جارٍ إعداد التقرير…' : 'Writing report…' })
      let text = templateReport(facts, lang)
      if (st.settings.provider !== 'offline') {
        const r = await platform.aiReport(facts, lang)
        if (r.ok && r.data) text = r.data
        else get().notify(`AI report unavailable (${r.error}); showing the template report.`, 'info')
      }
      set({ busy: null })
      get().showReport(text)
    }
  }
})

/** Convert the model's flat proposal JSON into typed proposals; drop malformed edits. */
function parseAIProposals(data: unknown, groupId: string): Proposal[] {
  const list = (data as { proposals?: unknown[] })?.proposals ?? []
  const vec = (v: unknown): Vec3 | undefined => (Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n)) ? (v as Vec3) : undefined)
  const out: Proposal[] = []
  for (const raw of list.slice(0, 5)) {
    const p = raw as { summary?: string; rationale?: string; edits?: Record<string, unknown>[] }
    const edits: Edit[] = []
    for (const e of p.edits ?? []) {
      const id = String(e.elementId ?? '')
      if (e.op === 'move' && vec(e.delta)) edits.push({ op: 'move', elementId: id, delta: vec(e.delta)! })
      else if (e.op === 'reroute' && vec(e.offset) && typeof e.around === 'string') edits.push({ op: 'reroute', elementId: id, around: e.around, offset: vec(e.offset)! })
      else if (e.op === 'resize' && typeof e.diameter === 'number') edits.push({ op: 'resize', elementId: id, profile: { kind: 'circle', diameter: e.diameter } })
      else if (e.op === 'resize' && typeof e.width === 'number' && typeof e.height === 'number') edits.push({ op: 'resize', elementId: id, profile: { kind: 'rect', width: e.width, height: e.height } })
    }
    if (edits.length) out.push({ id: `AI${Date.now().toString(36)}${out.length}`, groupId, source: 'ai', summary: String(p.summary ?? 'AI proposal'), rationale: String(p.rationale ?? ''), edits })
  }
  return out
}

/** The model returns a flat object; drop empty fields so it validates against the schema. */
function cleanAICommand(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  const o = { ...(data as Record<string, unknown>) }
  for (const k of Object.keys(o)) if (o[k] === null || o[k] === '') delete o[k]
  if (o.action === 'unknown') return undefined
  return o
}
