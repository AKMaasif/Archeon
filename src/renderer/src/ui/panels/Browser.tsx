import { ChevronDown, ChevronRight, Eye, EyeOff, Lock, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { CATEGORIES, type Element } from '../../core/types'
import { catKey } from '../../i18n'
import { useStore } from '../../store'
import { elementColor } from '../viewport/colors'
import { viewer } from '../viewer-bridge'

const PAGE = 300

export function Browser() {
  const s = useStore()
  const t = s.t
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [limit, setLimit] = useState<Record<string, number>>({})
  const sel = useMemo(() => new Set(s.selection), [s.selection])

  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase()
    if (!n) return s.doc.elements
    return s.doc.elements.filter((e) => e.tag.toLowerCase().includes(n) || e.name.toLowerCase().includes(n) || e.system.toLowerCase().includes(n))
  }, [s.doc.elements, q])

  const tree = useMemo(() => {
    const levels = [...s.doc.levels].sort((a, b) => a.elevation - b.elevation)
    const byLevel = new Map<string, Map<string, Element[]>>()
    for (const e of filtered) {
      const l = levels.some((x) => x.id === e.level) ? e.level : '__none'
      if (!byLevel.has(l)) byLevel.set(l, new Map())
      const m = byLevel.get(l)!
      if (!m.has(e.category)) m.set(e.category, [])
      m.get(e.category)!.push(e)
    }
    return { levels, byLevel }
  }, [filtered, s.doc.levels])

  const toggle = (k: string, def = false) => setOpen((o) => ({ ...o, [k]: !(o[k] ?? def) }))
  const isOpen = (k: string, def = false) => open[k] ?? (q ? true : def)

  const levelRows = [...tree.levels.map((l) => ({ id: l.id, name: l.name, elev: l.elevation })), { id: '__none', name: s.lang === 'ar' ? 'دون مستوى' : 'Unassigned', elev: NaN }]

  return (
    <aside className="side">
      <div className="panel-head">{t('panel.browser')}<span className="spacer" /><span className="badge">{s.doc.elements.length}</span></div>
      <div className="search">
        <div style={{ position: 'relative' }}>
          <Search size={14} style={{ position: 'absolute', insetInlineStart: 8, top: 8, color: 'var(--text-3)' }} />
          <input className="input" placeholder={s.lang === 'ar' ? 'بحث بالرمز أو الاسم أو النظام' : 'Search tag, name, system'} value={q} onChange={(e) => setQ(e.target.value)} style={{ paddingInlineStart: 28 }} />
        </div>
      </div>
      <div className="scroll tree">
        {levelRows.map((lv) => {
          const cats = tree.byLevel.get(lv.id)
          if (!cats && lv.id === '__none') return null
          const count = cats ? [...cats.values()].reduce((a, b) => a + b.length, 0) : 0
          const lk = `L:${lv.id}`
          return (
            <div key={lv.id}>
              <div className={`node level-node${s.activeLevel === lv.id ? ' sel' : ''}`} onClick={() => toggle(lk, true)} onDoubleClick={() => lv.id !== '__none' && s.setActiveLevel(lv.id)}>
                {isOpen(lk, true) ? <ChevronDown className="chev" /> : <ChevronRight className="chev closed" />}
                <span>{lv.name}</span>
                {!Number.isNaN(lv.elev) && <span className="elev">{lv.elev >= 0 ? '+' : ''}{lv.elev.toFixed(2)}</span>}
                <span className="count">{count}</span>
              </div>
              {isOpen(lk, true) &&
                cats &&
                CATEGORIES.filter((c) => cats.has(c)).map((c) => {
                  const list = cats.get(c)!
                  const ck = `${lk}:${c}`
                  const allHidden = list.every((e) => e.hidden)
                  const lim = limit[ck] ?? PAGE
                  return (
                    <div key={c}>
                      <div className="node" style={{ paddingInlineStart: 24 }} onClick={() => toggle(ck)} onDoubleClick={() => { s.select(list.map((e) => e.id)); viewer()?.zoomTo(list.map((e) => e.id)) }}>
                        {isOpen(ck) ? <ChevronDown className="chev" /> : <ChevronRight className="chev closed" />}
                        <span>{t(catKey(c))}</span>
                        <span className="count">{list.length}</span>
                        <button className="icon-btn eye" onClick={(e) => { e.stopPropagation(); s.setHidden(list.map((x) => x.id), !allHidden) }}>
                          {allHidden ? <EyeOff /> : <Eye />}
                        </button>
                      </div>
                      {isOpen(ck) &&
                        list.slice(0, lim).map((e) => (
                          <div
                            key={e.id}
                            className={`node${sel.has(e.id) ? ' sel' : ''}${e.hidden ? ' hidden-el' : ''}`}
                            style={{ paddingInlineStart: 46 }}
                            onClick={(ev) => s.select([e.id], ev.shiftKey || ev.ctrlKey)}
                            onDoubleClick={() => viewer()?.zoomTo([e.id])}
                            title={`${e.tag} · ${e.name}${e.system ? ' · ' + e.system : ''}`}
                          >
                            <span className="swatch" style={{ background: elementColor(e) }} />
                            <span className="tag">{e.tag}</span>
                            <span className="name">{e.name}</span>
                            {e.locked && <Lock size={12} color="var(--text-3)" />}
                            <button className="icon-btn eye" style={{ marginInlineStart: 'auto' }} onClick={(ev) => { ev.stopPropagation(); s.setHidden([e.id], !e.hidden) }}>
                              {e.hidden ? <EyeOff /> : <Eye />}
                            </button>
                          </div>
                        ))}
                      {isOpen(ck) && list.length > lim && (
                        <div className="node" style={{ paddingInlineStart: 46, color: 'var(--accent-2)' }} onClick={() => setLimit((m) => ({ ...m, [ck]: lim + PAGE }))}>
                          + {list.length - lim} more
                        </div>
                      )}
                    </div>
                  )
                })}
            </div>
          )
        })}
        {!s.doc.elements.length && <div className="empty">{s.lang === 'ar' ? 'النموذج فارغ. استخدم تبويب النمذجة لإضافة عناصر أو استورد ملف IFC.' : 'The model is empty. Use the Model tab to draw elements, or import an IFC file.'}</div>}
      </div>
    </aside>
  )
}
