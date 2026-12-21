import { useMemo } from 'react'
import { elementArea, elementVolume, sizeKey, sweepLength } from '../../core/geometry'
import { findRate, formatMoney, MEASURE, measure, takeoff } from '../../core/quantities'
import { CATEGORIES, type Element, type Geometry, type Vec3 } from '../../core/types'
import { catKey } from '../../i18n'
import { useStore } from '../../store'
import { Num } from '../Num'

function Vec({ v, onChange }: { v: Vec3; onChange: (v: Vec3) => void }) {
  return (
    <div className="vec">
      {[0, 1, 2].map((i) => (
        <Num key={i} value={v[i]} onChange={(n) => onChange(v.map((x, k) => (k === i ? n : x)) as Vec3)} />
      ))}
    </div>
  )
}

function Text({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <input defaultValue={value} key={value} onBlur={(e) => e.target.value !== value && onChange(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
}

export function Properties() {
  const s = useStore()
  const t = s.t
  const ar = s.lang === 'ar'
  const selected = useMemo(() => s.doc.elements.filter((e) => s.selection.includes(e.id)), [s.doc.elements, s.selection])
  const qto = useMemo(() => takeoff(s.doc.elements, s.doc.rateCard), [s.doc.elements, s.doc.rateCard])
  const cur = s.doc.rateCard.currency

  if (!selected.length) {
    const open = s.clashes.filter((c) => c.status === 'open')
    return (
      <aside className="side">
        <div className="panel-head">{t('panel.properties')}</div>
        <div className="scroll">
          <div className="kpis">
            <div className="kpi"><b>{s.doc.elements.length}</b><span>{ar ? 'العناصر' : 'Elements'}</span></div>
            <div className={`kpi ${s.clashRan ? (open.length ? 'bad' : 'ok') : ''}`}><b>{s.clashRan ? open.length : '–'}</b><span>{ar ? 'تعارضات مفتوحة' : 'Open clashes'}</span></div>
            <div className="kpi" style={{ gridColumn: 'span 2' }}>
              <b style={{ fontSize: 16 }}>{formatMoney(qto.totalLow, cur, s.lang)} – {formatMoney(qto.totalHigh, cur, s.lang)}</b>
              <span>{t('qto.total')} · {qto.gaps.length} {ar ? 'بنود غير مسعّرة' : 'unpriced lines'}</span>
            </div>
          </div>
          <div className="section-title">{ar ? 'المشروع' : 'Project'}</div>
          <div className="field"><label>{ar ? 'الاسم' : 'Name'}</label><Text value={s.doc.info.name} onChange={(v) => s.updateInfo({ name: v })} /></div>
          <div className="field"><label>{ar ? 'الرقم' : 'Number'}</label><Text value={s.doc.info.number} onChange={(v) => s.updateInfo({ number: v })} /></div>
          <div className="field"><label>{ar ? 'العميل' : 'Client'}</label><Text value={s.doc.info.client} onChange={(v) => s.updateInfo({ client: v })} /></div>
          <div className="section-title">{ar ? 'المستويات' : 'Levels'}</div>
          {[...s.doc.levels].sort((a, b) => b.elevation - a.elevation).map((l) => (
            <div className="field" key={l.id}>
              <label>{l.name}</label>
              <Num value={l.elevation} onChange={(v) => s.updateDoc({ levels: s.doc.levels.map((x) => (x.id === l.id ? { ...x, elevation: v } : x)) })} />
            </div>
          ))}
          <div className="empty">{t('panel.noSelection')}</div>
        </div>
      </aside>
    )
  }

  if (selected.length > 1) {
    const same = <K extends keyof Element>(k: K) => (selected.every((e) => e[k] === selected[0][k]) ? String(selected[0][k] ?? '') : '')
    const setAll = (patch: Partial<Element>) => {
      const ids = new Set(s.selection)
      s.commit(s.doc.elements.map((e) => (ids.has(e.id) && !e.locked ? { ...e, ...patch } : e)), 'model.edit', `Edited ${selected.length} elements: ${Object.keys(patch).join(', ')}`)
    }
    const vol = selected.reduce((a, e) => a + elementVolume(e), 0)
    const len = selected.reduce((a, e) => a + sweepLength(e.geometry), 0)
    return (
      <aside className="side">
        <div className="panel-head">{t('panel.properties')}<span className="spacer" /><span className="badge">{selected.length}</span></div>
        <div className="scroll props">
          <div className="empty" style={{ padding: 12 }}>{t('panel.multi', { n: selected.length })}</div>
          <div className="field"><label>{t('prop.system')}</label><Text value={same('system')} onChange={(v) => setAll({ system: v })} /></div>
          <div className="field"><label>{t('prop.material')}</label><Text value={same('material')} onChange={(v) => setAll({ material: v })} /></div>
          <div className="field">
            <label>{t('prop.level')}</label>
            <select value={same('level')} onChange={(e) => setAll({ level: e.target.value })}>
              <option value="">—</option>
              {s.doc.levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </div>
          <div className="section-title">{t('prop.quantities')}</div>
          <div className="field"><label>{t('prop.length')}</label><span className="ro">{len.toFixed(3)} m</span></div>
          <div className="field"><label>{t('prop.volume')}</label><span className="ro">{vol.toFixed(3)} m³</span></div>
        </div>
      </aside>
    )
  }

  const el = selected[0]
  const g = el.geometry
  const setGeom = (geometry: Geometry) => s.updateElement(el.id, { geometry })
  const unit = MEASURE[el.category]
  const q = measure(el, unit)
  const rate = findRate(s.doc.rateCard, { category: el.category, size: sizeKey(el), material: el.material || '-', unit })
  const clashCount = s.clashes.filter((c) => c.status === 'open' && (c.aId === el.id || c.bId === el.id)).length

  return (
    <aside className="side">
      <div className="panel-head">{t('panel.properties')}<span className="spacer" /><span className="badge">{t(catKey(el.category))}</span></div>
      <div className="scroll props">
        <div className="section-title">{t('prop.identity')}</div>
        <div className="field"><label>{t('prop.tag')}</label><Text value={el.tag} onChange={(v) => s.updateElement(el.id, { tag: v })} /></div>
        <div className="field"><label>{t('prop.name')}</label><Text value={el.name} onChange={(v) => s.updateElement(el.id, { name: v })} /></div>
        <div className="field">
          <label>{t('prop.category')}</label>
          <select value={el.category} onChange={(e) => s.updateElement(el.id, { category: e.target.value as Element['category'] })}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{t(catKey(c))}</option>)}
          </select>
        </div>
        <div className="field"><label>{t('prop.system')}</label><Text value={el.system} onChange={(v) => s.updateElement(el.id, { system: v })} /></div>
        <div className="field">
          <label>{t('prop.level')}</label>
          <select value={el.level} onChange={(e) => s.updateElement(el.id, { level: e.target.value })}>
            {!s.doc.levels.some((l) => l.id === el.level) && <option value={el.level}>{el.level}</option>}
            {s.doc.levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </div>
        <div className="field"><label>{t('prop.material')}</label><Text value={el.material} onChange={(v) => s.updateElement(el.id, { material: v })} /></div>
        <div className="field">
          <label>{t('prop.locked')}</label>
          <input type="checkbox" checked={!!el.locked} onChange={(e) => s.updateElement(el.id, { locked: e.target.checked })} style={{ justifySelf: 'start' }} />
        </div>
        {clashCount > 0 && <div className="field"><label>{t('panel.clashes')}</label><span className="badge bad" style={{ justifySelf: 'start' }}>{clashCount}</span></div>}

        <div className="section-title">{t('prop.geometry')}</div>
        {g.kind === 'sweep' && (
          <>
            <div className="field"><label>{ar ? 'البداية' : 'Start'}</label><Vec v={g.start} onChange={(v) => setGeom({ ...g, start: v })} /></div>
            <div className="field"><label>{ar ? 'النهاية' : 'End'}</label><Vec v={g.end} onChange={(v) => setGeom({ ...g, end: v })} /></div>
            {g.profile.kind === 'circle' ? (
              <div className="field"><label>Ø (mm)</label><Num value={g.profile.diameter} scale={1000} digits={1} onChange={(v) => setGeom({ ...g, profile: { kind: 'circle', diameter: v } })} /></div>
            ) : (
              <>
                <div className="field"><label>{ar ? 'العرض (مم)' : 'Width (mm)'}</label><Num value={g.profile.width} scale={1000} digits={0} onChange={(v) => g.profile.kind === 'rect' && setGeom({ ...g, profile: { ...g.profile, width: v } })} /></div>
                <div className="field"><label>{ar ? 'الارتفاع (مم)' : 'Height (mm)'}</label><Num value={g.profile.height} scale={1000} digits={0} onChange={(v) => g.profile.kind === 'rect' && setGeom({ ...g, profile: { ...g.profile, height: v } })} /></div>
              </>
            )}
            <div className="field"><label>{ar ? 'الميل' : 'Slope'}</label><span className="ro">{(((g.end[2] - g.start[2]) / Math.max(Math.hypot(g.end[0] - g.start[0], g.end[1] - g.start[1]), 1e-6)) * 100).toFixed(2)} %</span></div>
          </>
        )}
        {g.kind === 'box' && (
          <>
            <div className="field"><label>{ar ? 'نقطة الأساس' : 'Base point'}</label><Vec v={g.origin} onChange={(v) => setGeom({ ...g, origin: v })} /></div>
            <div className="field"><label>{ar ? 'الأبعاد' : 'Size'}</label><Vec v={g.size} onChange={(v) => setGeom({ ...g, size: v })} /></div>
            <div className="field"><label>{ar ? 'الدوران°' : 'Rotation°'}</label><Num value={g.rotZ} scale={180 / Math.PI} digits={1} onChange={(v) => setGeom({ ...g, rotZ: v })} /></div>
          </>
        )}
        {g.kind === 'cylinder' && (
          <>
            <div className="field"><label>{ar ? 'نقطة الأساس' : 'Base point'}</label><Vec v={g.origin} onChange={(v) => setGeom({ ...g, origin: v })} /></div>
            <div className="field"><label>Ø</label><Num value={g.diameter} onChange={(v) => setGeom({ ...g, diameter: v })} /></div>
            <div className="field"><label>{ar ? 'الارتفاع' : 'Height'}</label><Num value={g.height} onChange={(v) => setGeom({ ...g, height: v })} /></div>
          </>
        )}
        {g.kind === 'mesh' && (
          <>
            <div className="field"><label>{ar ? 'الإزاحة' : 'Offset'}</label><Vec v={g.offset} onChange={(v) => setGeom({ ...g, offset: v })} /></div>
            <div className="field"><label>{ar ? 'المثلثات' : 'Triangles'}</label><span className="ro">{(g.indices.length / 3).toLocaleString()}</span></div>
          </>
        )}

        <div className="section-title">{t('prop.quantities')}</div>
        <div className="field"><label>{t('prop.size')}</label><span className="ro">{sizeKey(el)}</span></div>
        {g.kind === 'sweep' && <div className="field"><label>{t('prop.length')}</label><span className="ro">{sweepLength(g).toFixed(3)} m</span></div>}
        <div className="field"><label>{t('prop.area')}</label><span className="ro">{elementArea(el).toFixed(3)} m²</span></div>
        <div className="field"><label>{t('prop.volume')}</label><span className="ro">{elementVolume(el).toFixed(4)} m³</span></div>
        <div className="field">
          <label>{ar ? 'التكلفة' : 'Cost'}</label>
          <span className="ro">
            {rate ? `${formatMoney(q * rate.rateLow, cur, s.lang)} – ${formatMoney(q * rate.rateHigh, cur, s.lang)} (${rate.code})` : <span style={{ color: 'var(--warn)' }}>{ar ? 'غير مسعّر في جدول الأسعار' : 'Not in rate card'}</span>}
          </span>
        </div>

        {el.source && (
          <>
            <div className="section-title">IFC</div>
            <div className="field"><label>Class</label><span className="ro">{el.source.ifcClass}</span></div>
            <div className="field"><label>GlobalId</label><span className="ro">{el.source.globalId}</span></div>
            <div className="field"><label>{ar ? 'الملف' : 'File'}</label><span className="ro">{el.source.file}</span></div>
          </>
        )}
        {el.props && Object.keys(el.props).length > 0 && (
          <>
            <div className="section-title">{ar ? 'خصائص إضافية' : 'Properties'}</div>
            {Object.entries(el.props).slice(0, 40).map(([k, v]) => (
              <div className="field" key={k}><label title={k}>{k}</label><span className="ro">{String(v)}</span></div>
            ))}
          </>
        )}
      </div>
    </aside>
  )
}
