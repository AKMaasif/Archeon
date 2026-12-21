import { Bot, Grid3x3, Magnet, WifiOff } from 'lucide-react'
import { useStore } from '../store'

export function StatusBar() {
  const s = useStore()
  const t = s.t
  const level = s.doc.levels.find((l) => l.id === s.activeLevel)
  return (
    <div className="status">
      <span>{s.busy ?? t('status.ready')}</span>
      <span>{t('status.elements', { n: s.doc.elements.length })}</span>
      {s.selection.length > 0 && <span>{t('status.selected', { n: s.selection.length })}</span>}
      <span>{level?.name} ({level?.elevation.toFixed(2)} m)</span>
      <span className="spacer" />
      <span className={`pill${s.snap.enabled ? ' on' : ''}`} onClick={() => s.setSnap({ enabled: !s.snap.enabled })}>
        <Magnet size={12} /> {t('status.snap')} {Math.round(s.snap.step * 1000)} mm
      </span>
      <span className={`pill${s.view.grid ? ' on' : ''}`} onClick={() => s.setView({ grid: !s.view.grid })}>
        <Grid3x3 size={12} /> {t('cmd.grid')}
      </span>
      <span>{t('status.units')}</span>
      <span className="pill" onClick={() => s.openDialog('settings')}>
        {s.settings.provider === 'offline' ? <WifiOff size={12} /> : <Bot size={12} />}
        {s.settings.provider === 'offline' ? (s.lang === 'ar' ? 'دون اتصال' : 'AI offline') : s.settings.provider === 'anthropic' ? s.settings.model : `Ollama · ${s.settings.ollamaModel}`}
      </span>
      <span>{s.dirty ? (s.lang === 'ar' ? 'غير محفوظ' : 'Unsaved') : s.filePath ? (s.lang === 'ar' ? 'محفوظ' : 'Saved') : ''}</span>
    </div>
  )
}
