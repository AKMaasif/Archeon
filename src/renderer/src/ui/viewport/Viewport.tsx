import { Box, Maximize, PanelTop, PanelLeft, PanelRight, ScanEye } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useStore } from '../../store'
import { setViewer } from '../viewer-bridge'
import { SceneController, type Overlay } from './SceneController'
import { CLEARANCE, HARD } from './colors'

export function Viewport() {
  const host = useRef<HTMLDivElement>(null)
  const ctl = useRef<SceneController | null>(null)
  const [ov, setOv] = useState<Overlay>({})
  const busy = useStore((s) => s.busy)
  const isolated = useStore((s) => s.isolated)
  const clashRan = useStore((s) => s.clashRan)
  const lang = useStore((s) => s.lang)
  const t = useStore((s) => s.t)
  const tool = useStore((s) => s.tool)

  useEffect(() => {
    const c = new SceneController(host.current!)
    c.onOverlay = setOv
    ctl.current = c
    setViewer(c)
    requestAnimationFrame(() => c.fitAll())
    return () => {
      setViewer(null)
      c.dispose()
      ctl.current = null
    }
  }, [])

  const ar = lang === 'ar'
  return (
    <div className="viewport" ref={host} style={{ cursor: tool === 'select' ? 'default' : 'crosshair' }}>
      {ov.hover && <div className="vp-tip" style={{ left: ov.hover.x, top: ov.hover.y }}>{ov.hover.text}</div>}
      {ov.measure && <div className="vp-tip measure" style={{ left: ov.measure.x, top: ov.measure.y }}>{ov.measure.text}</div>}
      {ov.draw && <div className="vp-tip draw" style={{ left: ov.draw.x, top: ov.draw.y }}>{ov.draw.text}</div>}
      <div className="viewcube">
        <button onClick={() => ctl.current?.setView('iso')}><Box /> {t('cmd.iso')}</button>
        <button onClick={() => ctl.current?.setView('top')}><PanelTop /> {t('cmd.top')}</button>
        <button onClick={() => ctl.current?.setView('front')}><PanelLeft /> {t('cmd.front')}</button>
        <button onClick={() => ctl.current?.setView('right')}><PanelRight /> {t('cmd.right')}</button>
        <button onClick={() => ctl.current?.fitAll()}><Maximize /> {t('cmd.fit')}</button>
        {isolated && (
          <button className="on" onClick={() => useStore.getState().isolate(null)}>
            <ScanEye /> {ar ? 'إلغاء العزل' : 'Exit isolate'}
          </button>
        )}
      </div>
      {clashRan && (
        <div className="vp-legend">
          <span><span className="dot" style={{ background: HARD }} />{ar ? 'تعارض صلب' : 'Hard clash'}</span>
          <span><span className="dot" style={{ background: CLEARANCE }} />{ar ? 'تعارض خلوص' : 'Clearance clash'}</span>
          <span><span className="dot" style={{ background: '#36d399' }} />{ar ? 'معاينة الحل' : 'Fix preview'}</span>
        </div>
      )}
      {busy && (
        <div className="busy">
          <div><span className="spinner" />{busy}</div>
        </div>
      )}
    </div>
  )
}
