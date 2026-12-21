import { Check, Sparkles, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { MUTATING } from '../../core/commands'
import { useStore } from '../../store'

const EXAMPLES_EN = [
  'show clashes between drainage and cable trays',
  'isolate ducts on ground floor',
  'move CHW-01 down 300 mm',
  'select all pipes on level 1',
  'run clash check',
  'quantities for chilled water',
  'write report in Arabic',
  'top view'
]
const EXAMPLES_AR = [
  'اعرض التعارضات بين التصريف وحوامل الكابلات',
  'اعزل مجاري الهواء في الطابق الأرضي',
  'حرك CHW-01 للأسفل 300 مم',
  'حدد كل الأنابيب في المستوى 1',
  'افحص التعارضات',
  'حصر الكميات للمياه المبردة',
  'اكتب تقرير بالعربية',
  'منظر علوي'
]

export function CommandPalette() {
  const s = useStore()
  const open = s.dialogs.command
  const [text, setText] = useState('')
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (open) {
      setText('')
      s.cancelCommand()
      setTimeout(() => ref.current?.focus(), 10)
    }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null
  const t = s.t
  const p = s.pending
  const close = () => {
    s.cancelCommand()
    s.openDialog('command', false)
  }
  const ar = /[\u0600-\u06FF]/.test(text) || s.lang === 'ar'
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="palette">
        <div className="palette-input">
          <Sparkles />
          <input
            ref={ref}
            dir="auto"
            value={text}
            placeholder={t('command.placeholder')}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') close()
              if (e.key === 'Enter' && text.trim()) {
                if (p?.command && MUTATING.has(p.command.action) && p.text === text) void s.confirmCommand()
                else void s.prepareCommand(text.trim())
              }
            }}
          />
          {p?.busy ? <span className="spinner" /> : <button className="btn primary" disabled={!text.trim()} onClick={() => void s.prepareCommand(text.trim())}>{t('command.run')}</button>}
        </div>
        <div className="palette-body">
          {p?.error && <div className="note" style={{ color: 'var(--warn)' }}>{p.error}</div>}
          {p?.command && MUTATING.has(p.command.action) && (
            <div className="preview-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <b>{t('command.preview')}:</b> <span dir="auto">{p.preview}</span>
                <span className={`badge ${p.source === 'ai' ? 'ai' : ''}`} style={{ marginInlineStart: 'auto' }}>{p.source === 'ai' ? 'AI' : ar ? 'دون اتصال' : 'offline parser'}</span>
              </div>
              <pre dir="ltr">{JSON.stringify(p.command, null, 1)}</pre>
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <button className="btn ok" onClick={() => void s.confirmCommand()}><Check /> {t('command.confirm')}</button>
                <button className="btn" onClick={() => s.cancelCommand()}><X /> {t('command.cancel')}</button>
              </div>
            </div>
          )}
          <div className="section-title" style={{ padding: '6px 2px' }}>{ar ? 'أمثلة' : 'Try'}</div>
          <div className="examples">
            {(ar ? EXAMPLES_AR : EXAMPLES_EN).map((x) => (
              <button key={x} className="chip" dir="auto" onClick={() => { setText(x); void s.prepareCommand(x) }}>{x}</button>
            ))}
            {(ar ? EXAMPLES_EN : EXAMPLES_AR).slice(0, 3).map((x) => (
              <button key={x} className="chip" dir="auto" onClick={() => { setText(x); void s.prepareCommand(x) }}>{x}</button>
            ))}
          </div>
          <div className="note" style={{ padding: '12px 2px 0' }}>
            {s.settings.provider === 'offline'
              ? ar ? 'يعمل المحلل دون اتصال حالياً. فعّل نموذجاً في الإعدادات لفهم طلبات أكثر حرية.' : 'Commands are parsed offline right now. Turn on a model in Settings to understand freer phrasing.'
              : ar ? 'يحوّل النموذج طلبك إلى أمر منظم، ويُعرض قبل تنفيذ أي تغيير.' : 'The model turns your request into a structured command; changes are previewed before they run.'}
          </div>
        </div>
      </div>
    </div>
  )
}
