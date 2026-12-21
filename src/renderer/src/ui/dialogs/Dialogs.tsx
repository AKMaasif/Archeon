import { Download, Plus, Trash2, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import type { AIProvider } from '@shared/api'
import { BRAND } from '@shared/brand'
import { DEFAULT_RULES } from '../../core/clash'
import { CATEGORIES, type Discipline, type RateItem, type Unit } from '../../core/types'
import { catKey } from '../../i18n'
import { platform } from '../../platform'
import { useStore } from '../../store'
import { Num } from '../Num'

function Dialog({ title, onClose, children, foot, narrow }: { title: string; onClose: () => void; children: ReactNode; foot?: ReactNode; narrow?: boolean }) {
  useEffect(() => {
    // Capture phase, so Esc closes the dialog before the viewport treats it as "cancel tool / clear selection".
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', k, true)
    return () => window.removeEventListener('keydown', k, true)
  }, [onClose])
  return (
    <div className="scrim center" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`dialog${narrow ? ' narrow' : ''}`}>
        <div className="dialog-head">
          {title}
          <span className="spacer" />
          <button className="icon-btn" onClick={onClose}><X /></button>
        </div>
        <div className="dialog-body">{children}</div>
        {foot && <div className="dialog-foot">{foot}</div>}
      </div>
    </div>
  )
}

function SettingsDialog() {
  const s = useStore()
  const t = s.t
  const ar = s.lang === 'ar'
  const [provider, setProvider] = useState<AIProvider>(s.settings.provider)
  const [model, setModel] = useState(s.settings.model)
  const [apiKey, setApiKey] = useState('')
  const [ollamaUrl, setOllamaUrl] = useState(s.settings.ollamaUrl)
  const [ollamaModel, setOllamaModel] = useState(s.settings.ollamaModel)
  const [user, setUser] = useState(s.settings.user)
  const close = () => s.openDialog('settings', false)
  const desktop = platform.platform !== 'web'
  return (
    <Dialog
      title={t('settings.title')}
      onClose={close}
      foot={
        <>
          <button className="btn" onClick={close}>{t('command.cancel')}</button>
          <button
            className="btn primary"
            onClick={async () => {
              await s.saveSettings({ provider, model, ollamaUrl, ollamaModel, user, ...(apiKey ? { apiKey } : {}) })
              close()
            }}
          >
            {t('settings.save')}
          </button>
        </>
      }
    >
      <div className="field">
        <label>{t('settings.language')}</label>
        <select value={s.lang} onChange={(e) => s.setLang(e.target.value as 'en' | 'ar')}>
          <option value="en">English</option>
          <option value="ar">العربية</option>
        </select>
      </div>
      <div className="field"><label>{t('settings.user')}</label><input value={user} onChange={(e) => setUser(e.target.value)} /></div>
      <div className="section-title">{t('settings.ai')}</div>
      <div className="field">
        <label>{t('settings.provider')}</label>
        <select value={provider} onChange={(e) => setProvider(e.target.value as AIProvider)} disabled={!desktop}>
          <option value="offline">{t('settings.offline')}</option>
          <option value="anthropic">{t('settings.anthropic')}</option>
          <option value="ollama">{t('settings.ollama')}</option>
        </select>
      </div>
      {provider === 'anthropic' && (
        <>
          <div className="field"><label>{t('settings.model')}</label><input value={model} onChange={(e) => setModel(e.target.value)} /></div>
          <div className="field">
            <label>{t('settings.apiKey')}</label>
            <input type="password" placeholder={s.settings.apiKeySet ? '•••••••• (stored)' : 'sk-ant-…'} value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
          </div>
          <div className="note">
            {ar
              ? 'يُحفظ المفتاح مشفراً بواسطة نظام التشغيل (DPAPI على ويندوز) ولا يصل إلى واجهة التطبيق. تُرسل للنموذج أوصاف العناصر القريبة من التعارض فقط، لا النموذج بالكامل.'
              : 'The key is encrypted by the operating system (DPAPI on Windows) and never reaches the app window. Only the elements around a clash are sent to the model, never the whole model.'}
          </div>
        </>
      )}
      {provider === 'ollama' && (
        <>
          <div className="field"><label>{t('settings.ollamaUrl')}</label><input value={ollamaUrl} onChange={(e) => setOllamaUrl(e.target.value)} /></div>
          <div className="field"><label>{t('settings.model')}</label><input value={ollamaModel} onChange={(e) => setOllamaModel(e.target.value)} /></div>
          <div className="note">{ar ? 'يعمل بالكامل على خوادمك دون أي اتصال خارجي.' : 'Runs fully on your own hardware with no outbound connection, for on-premises clients.'}</div>
        </>
      )}
      {!desktop && <div className="note">{ar ? 'الذكاء الاصطناعي متاح في تطبيق سطح المكتب فقط.' : 'AI providers are available in the desktop app only.'}</div>}
    </Dialog>
  )
}

const DISC: Discipline[] = ['mep', 'structure', 'architecture', 'other']

function RulesDialog() {
  const s = useStore()
  const ar = s.lang === 'ar'
  const [rules, setRules] = useState(s.doc.rules)
  const close = () => s.openDialog('rules', false)
  const upd = (i: number, patch: Partial<(typeof rules.tests)[number]>) => setRules({ ...rules, tests: rules.tests.map((t, k) => (k === i ? { ...t, ...patch } : t)) })
  return (
    <Dialog
      title={s.t('cmd.rules')}
      onClose={close}
      foot={
        <>
          <button className="btn" onClick={() => setRules(structuredClone(DEFAULT_RULES))}>{ar ? 'الافتراضي' : 'Defaults'}</button>
          <span style={{ flex: 1 }} />
          <button className="btn" onClick={close}>{s.t('command.cancel')}</button>
          <button className="btn primary" onClick={() => { s.updateDoc({ rules }); close(); s.runClash() }}>{ar ? 'حفظ وتشغيل' : 'Save and run'}</button>
        </>
      }
    >
      <div className="note">{ar ? 'كل اختبار يقارن تخصصين. الخلوص صفر يعني التعارضات الصلبة فقط.' : 'Each test compares two disciplines. A clearance of 0 reports hard clashes only.'}</div>
      <table className="grid">
        <thead>
          <tr><th>{ar ? 'مفعل' : 'On'}</th><th>{ar ? 'الاسم' : 'Name'}</th><th>A</th><th>B</th><th className="num">{ar ? 'الخلوص (مم)' : 'Clearance (mm)'}</th></tr>
        </thead>
        <tbody>
          {rules.tests.map((tst, i) => (
            <tr key={tst.id}>
              <td><input type="checkbox" checked={tst.enabled} onChange={(e) => upd(i, { enabled: e.target.checked })} style={{ width: 'auto' }} /></td>
              <td><input value={tst.name} onChange={(e) => upd(i, { name: e.target.value })} /></td>
              <td>{DISC.map((d) => <label key={d} style={{ marginInlineEnd: 6 }}><input type="checkbox" style={{ width: 'auto' }} checked={tst.a.includes(d)} onChange={(e) => upd(i, { a: e.target.checked ? [...tst.a, d] : tst.a.filter((x) => x !== d) })} /> {d}</label>)}</td>
              <td>{DISC.map((d) => <label key={d} style={{ marginInlineEnd: 6 }}><input type="checkbox" style={{ width: 'auto' }} checked={tst.b.includes(d)} onChange={(e) => upd(i, { b: e.target.checked ? [...tst.b, d] : tst.b.filter((x) => x !== d) })} /> {d}</label>)}</td>
              <td className="num"><Num value={tst.clearance} scale={1000} digits={0} onChange={(v) => upd(i, { clearance: v })} width={70} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="field" style={{ marginTop: 10 }}>
        <label>{ar ? 'تسامح التلامس (مم)' : 'Touch tolerance (mm)'}</label>
        <Num value={rules.tolerance} scale={1000} digits={1} onChange={(v) => setRules({ ...rules, tolerance: v })} />
      </div>
    </Dialog>
  )
}

function RateCardDialog() {
  const s = useStore()
  const ar = s.lang === 'ar'
  const [card, setCard] = useState(s.doc.rateCard)
  const close = () => s.openDialog('rateCard', false)
  const upd = (i: number, patch: Partial<RateItem>) => setCard({ ...card, items: card.items.map((r, k) => (k === i ? { ...r, ...patch } : r)) })
  return (
    <Dialog
      title={s.t('cmd.rateCard')}
      onClose={close}
      foot={
        <>
          <button className="btn" onClick={() => setCard({ ...card, items: [...card.items, { code: `NEW-${card.items.length + 1}`, description: '', category: 'pipe', unit: 'm', rateLow: 0, rateHigh: 0 }] })}><Plus /> {ar ? 'بند' : 'Add item'}</button>
          <span style={{ flex: 1 }} />
          <button className="btn" onClick={close}>{s.t('command.cancel')}</button>
          <button className="btn primary" onClick={() => { s.updateDoc({ rateCard: card }); close() }}>{s.t('settings.save')}</button>
        </>
      }
    >
      <div className="field">
        <label>{ar ? 'الاسم' : 'Name'}</label>
        <input value={card.name} onChange={(e) => setCard({ ...card, name: e.target.value })} />
      </div>
      <div className="field">
        <label>{ar ? 'العملة' : 'Currency'}</label>
        <select value={card.currency} onChange={(e) => setCard({ ...card, currency: e.target.value as typeof card.currency })}>
          {['AED', 'SAR', 'QAR', 'USD'].map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      <div className="note">{ar ? 'الأسعار في المشروع التجريبي توضيحية فقط. حمّل جدول أسعار العميل للتسعير الفعلي. البنود بلا مقاس أو مادة تطابق أي مقاس.' : 'Sample rates are illustrative only; enter the client’s own rate card for real pricing. Items with no size or material match any.'}</div>
      <table className="grid">
        <thead>
          <tr><th>{ar ? 'الرمز' : 'Code'}</th><th>{ar ? 'الوصف' : 'Description'}</th><th>{ar ? 'الفئة' : 'Category'}</th><th>{ar ? 'المقاس' : 'Size'}</th><th>{ar ? 'المادة' : 'Material'}</th><th>{ar ? 'الوحدة' : 'Unit'}</th><th className="num">{ar ? 'من' : 'Low'}</th><th className="num">{ar ? 'إلى' : 'High'}</th><th /></tr>
        </thead>
        <tbody>
          {card.items.map((r, i) => (
            <tr key={i}>
              <td><input value={r.code} onChange={(e) => upd(i, { code: e.target.value })} style={{ width: 90 }} /></td>
              <td><input value={r.description} onChange={(e) => upd(i, { description: e.target.value })} style={{ minWidth: 160 }} /></td>
              <td><select value={r.category} onChange={(e) => upd(i, { category: e.target.value as RateItem['category'] })}>{CATEGORIES.map((c) => <option key={c} value={c}>{s.t(catKey(c))}</option>)}</select></td>
              <td><input value={r.size ?? ''} onChange={(e) => upd(i, { size: e.target.value || undefined })} style={{ width: 80 }} /></td>
              <td><input value={r.material ?? ''} onChange={(e) => upd(i, { material: e.target.value || undefined })} style={{ width: 80 }} /></td>
              <td><select value={r.unit} onChange={(e) => upd(i, { unit: e.target.value as Unit })}>{['m', 'm2', 'm3', 'nr'].map((u) => <option key={u}>{u}</option>)}</select></td>
              <td className="num"><Num value={r.rateLow} digits={2} onChange={(v) => upd(i, { rateLow: v })} width={90} /></td>
              <td className="num"><Num value={r.rateHigh} digits={2} onChange={(v) => upd(i, { rateHigh: v })} width={90} /></td>
              <td><button className="icon-btn" onClick={() => setCard({ ...card, items: card.items.filter((_, k) => k !== i) })}><Trash2 /></button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </Dialog>
  )
}

/** Minimal Markdown (headings, bullets, bold) for reports. */
function Markdown({ text }: { text: string }) {
  const inline = (s: string) => s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith('**') ? <b key={i}>{p.slice(2, -2)}</b> : <span key={i}>{p}</span>))
  const blocks: ReactNode[] = []
  let list: string[] = []
  const flush = () => {
    if (list.length) blocks.push(<ul key={blocks.length}>{list.map((l, i) => <li key={i}>{inline(l)}</li>)}</ul>)
    list = []
  }
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd()
    if (/^\s*[-*] /.test(line)) {
      list.push(line.replace(/^\s*[-*] /, ''))
      continue
    }
    flush()
    if (!line.trim()) continue
    if (line.startsWith('### ')) blocks.push(<h3 key={blocks.length}>{inline(line.slice(4))}</h3>)
    else if (line.startsWith('## ')) blocks.push(<h2 key={blocks.length}>{inline(line.slice(3))}</h2>)
    else if (line.startsWith('# ')) blocks.push(<h1 key={blocks.length}>{inline(line.slice(2))}</h1>)
    else blocks.push(<p key={blocks.length}>{inline(line)}</p>)
  }
  flush()
  return <>{blocks}</>
}

function ReportDialog({ text }: { text: string }) {
  const s = useStore()
  const ar = /[\u0600-\u06FF]/.test(text.slice(0, 200))
  return (
    <Dialog
      title={s.t('cmd.report')}
      onClose={() => s.showReport(null)}
      foot={
        <>
          <button className="btn" onClick={() => navigator.clipboard.writeText(text)}>{s.lang === 'ar' ? 'نسخ' : 'Copy'}</button>
          <button className="btn primary" onClick={() => void platform.saveFile('coordination-report.md', text, [{ name: 'Markdown', extensions: ['md'] }])}><Download /> {s.lang === 'ar' ? 'حفظ' : 'Save .md'}</button>
        </>
      }
    >
      <div className="report" dir={ar ? 'rtl' : 'ltr'}>
        <Markdown text={text} />
      </div>
    </Dialog>
  )
}

function ProjectDialog() {
  const s = useStore()
  const ar = s.lang === 'ar'
  const [levels, setLevels] = useState(s.doc.levels)
  const close = () => s.openDialog('project', false)
  return (
    <Dialog
      narrow
      title={ar ? 'معلومات المشروع والمستويات' : 'Project info and levels'}
      onClose={close}
      foot={
        <>
          <button className="btn" onClick={() => setLevels([...levels, { id: `L${Date.now().toString(36)}`, name: `Level ${levels.length}`, elevation: Math.max(0, ...levels.map((l) => l.elevation)) + 4 }])}><Plus /> {ar ? 'مستوى' : 'Level'}</button>
          <span style={{ flex: 1 }} />
          <button className="btn primary" onClick={() => { s.updateDoc({ levels }); close() }}>{s.t('settings.save')}</button>
        </>
      }
    >
      <div className="field"><label>{ar ? 'اسم المشروع' : 'Project name'}</label><input defaultValue={s.doc.info.name} onBlur={(e) => s.updateInfo({ name: e.target.value })} /></div>
      <div className="field"><label>{ar ? 'رقم المشروع' : 'Number'}</label><input defaultValue={s.doc.info.number} onBlur={(e) => s.updateInfo({ number: e.target.value })} /></div>
      <div className="field"><label>{ar ? 'العميل' : 'Client'}</label><input defaultValue={s.doc.info.client} onBlur={(e) => s.updateInfo({ client: e.target.value })} /></div>
      <div className="section-title">{ar ? 'المستويات' : 'Levels'}</div>
      {levels.map((l, i) => (
        <div className="field" key={l.id} style={{ gridTemplateColumns: '1fr 110px 30px' }}>
          <input value={l.name} onChange={(e) => setLevels(levels.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} />
          <Num value={l.elevation} onChange={(v) => setLevels(levels.map((x, k) => (k === i ? { ...x, elevation: v } : x)))} />
          <button className="icon-btn" disabled={s.doc.elements.some((e) => e.level === l.id)} title={ar ? 'لا يمكن حذف مستوى يحتوي عناصر' : 'Levels with elements cannot be removed'} onClick={() => setLevels(levels.filter((_, k) => k !== i))}><Trash2 /></button>
        </div>
      ))}
    </Dialog>
  )
}

const SHORTCUTS: { en: string; ar: string; items: [string, string, string][] }[] = [
  {
    en: 'File',
    ar: 'ملف',
    items: [
      ['Ctrl+N', 'New project', 'مشروع جديد'],
      ['Ctrl+O', 'Open project', 'فتح مشروع'],
      ['Ctrl+S', 'Save', 'حفظ'],
      ['Ctrl+Shift+S', 'Save as', 'حفظ باسم'],
      ['Ctrl+I', 'Import IFC', 'استيراد IFC'],
      ['Ctrl+E', 'Export IFC', 'تصدير IFC'],
      ['Ctrl+,', 'Settings', 'الإعدادات'],
    ],
  },
  {
    en: 'Edit',
    ar: 'تحرير',
    items: [
      ['Ctrl+Z', 'Undo', 'تراجع'],
      ['Ctrl+Y', 'Redo', 'إعادة'],
      ['Ctrl+D', 'Duplicate selection', 'تكرار المحدد'],
      ['Delete', 'Delete selection', 'حذف المحدد'],
      ['Esc', 'Cancel tool, then clear selection', 'إلغاء الأداة ثم إلغاء التحديد'],
    ],
  },
  {
    en: 'Tools',
    ar: 'الأدوات',
    items: [
      ['V', 'Select', 'تحديد'],
      ['M', 'Measure', 'قياس'],
      ['W / E / R', 'Move / rotate / scale gizmo', 'تحريك / تدوير / تحجيم'],
      ['Shift', 'Hold while drawing for orthogonal runs', 'اضغط أثناء الرسم لمسارات متعامدة'],
      ['Shift+click', 'Add to selection', 'إضافة إلى التحديد'],
    ],
  },
  {
    en: 'View and AI',
    ar: 'العرض والذكاء الاصطناعي',
    items: [
      ['F', 'Zoom to selection, or zoom all', 'تكبير على المحدد أو عرض الكل'],
      ['Ctrl+K', 'AI command bar (English or Arabic)', 'شريط الأوامر الذكي (عربي أو إنجليزي)'],
      ['F1 / ?', 'This list', 'هذه القائمة'],
      ['Drag a panel edge', 'Resize panels (double-click to reset)', 'تغيير حجم اللوحات (نقرتان لإعادة الضبط)'],
    ],
  },
]

function ShortcutsDialog() {
  const s = useStore()
  const ar = s.lang === 'ar'
  return (
    <Dialog title={ar ? 'اختصارات لوحة المفاتيح' : 'Keyboard shortcuts'} onClose={() => s.openDialog('shortcuts', false)}>
      <div className="shortcuts">
        {SHORTCUTS.map((g) => (
          <div key={g.en}>
            <div className="section-title">{ar ? g.ar : g.en}</div>
            {g.items.map(([k, en, a]) => (
              <div className="sc-row" key={k}>
                <span>{ar ? a : en}</span>
                <span className="sc-keys" dir="ltr">
                  {k.split(' / ').map((part, i) => (
                    <span key={part}>
                      {i > 0 && ' / '}
                      {part.includes(' ') ? part : <kbd>{part}</kbd>}
                    </span>
                  ))}
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </Dialog>
  )
}

export function Dialogs() {
  const d = useStore((s) => s.dialogs)
  const s = useStore()
  return (
    <>
      {d.settings && <SettingsDialog />}
      {d.rules && <RulesDialog />}
      {d.rateCard && <RateCardDialog />}
      {d.project && <ProjectDialog />}
      {d.shortcuts && <ShortcutsDialog />}
      {d.report !== null && <ReportDialog text={d.report} />}
      {d.about && (
        <Dialog narrow title={BRAND.name} onClose={() => s.openDialog('about', false)}>
          <div className="report">
            <p><b>{BRAND.name}</b> {BRAND.version} — {BRAND.tagline}</p>
            <p>{BRAND.motto}</p>
            <p style={{ color: 'var(--text-3)' }}>Built on three.js, three-mesh-bvh, web-ifc (MPL-2.0), React and Electron.</p>
          </div>
        </Dialog>
      )}
    </>
  )
}
