import { Magnet } from 'lucide-react'
import { catKey } from '../i18n'
import { useStore } from '../store'
import { Num } from './Num'

const SYSTEMS = {
  pipe: ['Chilled water', 'Drainage', 'Fire sprinkler', 'Domestic water', 'Gas'],
  duct: ['Supply air', 'Extract air', 'Return air', 'Fresh air'],
  tray: ['LV power', 'ELV / data', 'Fire alarm']
}

export function OptionsBar() {
  const s = useStore()
  const t = s.t
  const P = s.params
  const ar = s.lang === 'ar'
  const mm = ar ? 'مم' : 'mm'
  const m = ar ? 'م' : 'm'
  const hint =
    s.tool === 'select'
      ? t('tool.hint.select')
      : s.tool === 'measure'
        ? t('tool.hint.measure')
        : s.tool === 'slab'
          ? t('tool.hint.rect')
          : ['column', 'equipment', 'generic'].includes(s.tool)
            ? t('tool.hint.point')
            : `${t('tool.hint.linear')} ${ar ? 'Shift لتعامد الخط.' : 'Hold Shift for orthogonal.'}`

  return (
    <div className="options">
      <span className="tool-name">{s.tool === 'select' ? t('cmd.select') : s.tool === 'measure' ? t('cmd.measure') : t(catKey(s.tool))}</span>
      <label className="opt">
        {t('prop.level')}
        <select value={s.activeLevel} onChange={(e) => s.setActiveLevel(e.target.value)} style={{ width: 150 }}>
          {s.doc.levels.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name} ({l.elevation.toFixed(2)})
            </option>
          ))}
        </select>
      </label>

      {s.tool === 'wall' && (
        <>
          <label className="opt">{ar ? 'السماكة' : 'Thickness'} <Num value={P.wall.thickness} scale={1000} digits={0} onChange={(v) => s.setParams('wall', { thickness: v })} /> {mm}</label>
          <label className="opt">{ar ? 'الارتفاع' : 'Height'} <Num value={P.wall.height} onChange={(v) => s.setParams('wall', { height: v })} /> {m}</label>
        </>
      )}
      {s.tool === 'slab' && <label className="opt">{ar ? 'السماكة' : 'Thickness'} <Num value={P.slab.thickness} scale={1000} digits={0} onChange={(v) => s.setParams('slab', { thickness: v })} /> {mm}</label>}
      {s.tool === 'column' && (
        <>
          <label className="opt">{ar ? 'العرض' : 'Width'} <Num value={P.column.width} scale={1000} digits={0} onChange={(v) => s.setParams('column', { width: v })} /></label>
          <label className="opt">{ar ? 'العمق' : 'Depth'} <Num value={P.column.depth} scale={1000} digits={0} onChange={(v) => s.setParams('column', { depth: v })} /> {mm}</label>
          <label className="opt">{ar ? 'الارتفاع' : 'Height'} <Num value={P.column.height} onChange={(v) => s.setParams('column', { height: v })} /> {m}</label>
        </>
      )}
      {s.tool === 'beam' && (
        <>
          <label className="opt">{ar ? 'العرض' : 'Width'} <Num value={P.beam.width} scale={1000} digits={0} onChange={(v) => s.setParams('beam', { width: v })} /></label>
          <label className="opt">{ar ? 'العمق' : 'Depth'} <Num value={P.beam.depth} scale={1000} digits={0} onChange={(v) => s.setParams('beam', { depth: v })} /> {mm}</label>
          <label className="opt">{ar ? 'منسوب المحور' : 'Axis height'} <Num value={P.beam.offset} onChange={(v) => s.setParams('beam', { offset: v })} /> {m}</label>
        </>
      )}
      {s.tool === 'pipe' && (
        <>
          <label className="opt">
            {ar ? 'المقاس' : 'Size'}
            <select value={P.pipe.diameter} onChange={(e) => s.setParams('pipe', { diameter: Number(e.target.value) })}>
              {[['DN25', 0.0337], ['DN50', 0.0603], ['DN80', 0.0889], ['DN100', 0.1143], ['DN150', 0.1683], ['DN200', 0.2191], ['DN300', 0.3239]].map(([n, d]) => (
                <option key={n as string} value={d as number}>{n}</option>
              ))}
            </select>
          </label>
          <label className="opt">{t('prop.system')} <select value={P.pipe.system} onChange={(e) => s.setParams('pipe', { system: e.target.value })} style={{ width: 130 }}>{SYSTEMS.pipe.map((x) => <option key={x}>{x}</option>)}</select></label>
          <label className="opt">{t('prop.material')} <select value={P.pipe.material} onChange={(e) => s.setParams('pipe', { material: e.target.value })}>{['Steel', 'uPVC', 'Copper', 'HDPE', 'Ductile iron'].map((x) => <option key={x}>{x}</option>)}</select></label>
          <label className="opt">{ar ? 'المنسوب' : 'Elevation'} <Num value={P.pipe.offset} onChange={(v) => s.setParams('pipe', { offset: v })} /> {m}</label>
        </>
      )}
      {(s.tool === 'duct' || s.tool === 'tray') && (
        <>
          <label className="opt">{ar ? 'العرض' : 'Width'} <Num value={P[s.tool].width} scale={1000} digits={0} onChange={(v) => s.setParams(s.tool as 'duct', { width: v })} /></label>
          <label className="opt">{ar ? 'الارتفاع' : 'Height'} <Num value={P[s.tool].height} scale={1000} digits={0} onChange={(v) => s.setParams(s.tool as 'duct', { height: v })} /> {mm}</label>
          <label className="opt">{t('prop.system')} <select value={P[s.tool].system} onChange={(e) => s.setParams(s.tool as 'duct', { system: e.target.value })} style={{ width: 130 }}>{SYSTEMS[s.tool].map((x) => <option key={x}>{x}</option>)}</select></label>
          <label className="opt">{ar ? 'المنسوب' : 'Elevation'} <Num value={P[s.tool].offset} onChange={(v) => s.setParams(s.tool as 'duct', { offset: v })} /> {m}</label>
        </>
      )}
      {(s.tool === 'equipment' || s.tool === 'generic') && (
        <>
          <label className="opt">X <Num value={P[s.tool].sx} onChange={(v) => s.setParams(s.tool as 'equipment', { sx: v })} /></label>
          <label className="opt">Y <Num value={P[s.tool].sy} onChange={(v) => s.setParams(s.tool as 'equipment', { sy: v })} /></label>
          <label className="opt">Z <Num value={P[s.tool].sz} onChange={(v) => s.setParams(s.tool as 'equipment', { sz: v })} /> {m}</label>
        </>
      )}
      <label className="opt" title={t('status.snap')}>
        <Magnet size={15} color={s.snap.enabled ? 'var(--accent-2)' : undefined} />
        <input type="checkbox" checked={s.snap.enabled} onChange={(e) => s.setSnap({ enabled: e.target.checked })} style={{ width: 'auto' }} />
        <select value={s.snap.step} onChange={(e) => s.setSnap({ step: Number(e.target.value) })} style={{ width: 80 }}>
          {[0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1].map((v) => (
            <option key={v} value={v}>{Math.round(v * 1000)} {mm}</option>
          ))}
        </select>
      </label>
      <span className="hint">{hint}</span>
    </div>
  )
}
