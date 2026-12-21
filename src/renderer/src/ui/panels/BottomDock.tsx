import { Calculator, ChevronDown, ChevronUp, FileSpreadsheet, History, ListChecks, Table } from 'lucide-react'
import { useMemo } from 'react'
import { formatMoney, takeoff } from '../../core/quantities'
import { catKey } from '../../i18n'
import { useStore } from '../../store'
import { Splitter } from '../layout'
import { ClashPanel } from './ClashPanel'

function QuantitiesPanel() {
  const s = useStore()
  const t = s.t
  const ar = s.lang === 'ar'
  const q = useMemo(() => takeoff(s.doc.elements, s.doc.rateCard), [s.doc.elements, s.doc.rateCard])
  const sel = new Set(s.selection)
  const cur = q.currency
  const m = (n?: number) => (n === undefined ? '—' : formatMoney(n, cur, s.lang))
  return (
    <>
      <div className="table-wrap">
        <table className="grid">
          <thead>
            <tr>
              <th>{t('prop.category')}</th>
              <th>{ar ? 'الوصف' : 'Description'}</th>
              <th>{t('prop.size')}</th>
              <th className="num">{ar ? 'الكمية' : 'Qty'}</th>
              <th>{ar ? 'الوحدة' : 'Unit'}</th>
              <th>{ar ? 'بند السعر' : 'Rate'}</th>
              <th className="num">{ar ? 'من' : 'Low'}</th>
              <th className="num">{ar ? 'إلى' : 'High'}</th>
            </tr>
          </thead>
          <tbody>
            {q.lines.map((l) => (
              <tr key={l.key} className={`${l.rateCode ? '' : 'gap'} ${l.elementIds.some((id) => sel.has(id)) ? 'hl' : ''}`} onClick={() => s.select(l.elementIds)} style={{ cursor: 'pointer' }}>
                <td>{t(catKey(l.category))}</td>
                <td>{l.material}</td>
                <td>{l.size}</td>
                <td className="num">{l.quantity.toLocaleString(undefined, { maximumFractionDigits: 2 })}</td>
                <td>{l.unit.replace('m2', 'm²').replace('m3', 'm³')}</td>
                <td>{l.rateCode ?? (ar ? 'غير مسعّر' : 'not priced')}</td>
                <td className="num">{m(l.costLow)}</td>
                <td className="num">{m(l.costHigh)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="qto-side">
        <div>
          <div style={{ color: 'var(--text-3)' }}>{t('qto.total')}</div>
          <div className="total">{m(q.totalLow)}</div>
          <div className="total" style={{ color: 'var(--text-2)' }}>– {m(q.totalHigh)}</div>
        </div>
        <div style={{ color: q.gaps.length ? 'var(--warn)' : 'var(--ok)', lineHeight: 1.5 }}>{t('qto.gaps', { n: q.gaps.length })}</div>
        <div style={{ color: 'var(--text-3)', fontSize: 12, lineHeight: 1.5 }}>{s.doc.rateCard.name}</div>
        <button className="btn" onClick={() => s.openDialog('rateCard')}><Table /> {t('cmd.rateCard')}</button>
        <button className="btn" onClick={() => void s.exportCsv()}><FileSpreadsheet /> {t('cmd.exportCsv')}</button>
      </div>
    </>
  )
}

function AuditPanel() {
  const s = useStore()
  const ar = s.lang === 'ar'
  const cur = s.doc.rateCard.currency
  const rows = [...s.doc.audit].reverse()
  return (
    <div className="table-wrap">
      <table className="grid">
        <thead>
          <tr>
            <th>{ar ? 'الوقت' : 'Time'}</th>
            <th>{ar ? 'المستخدم' : 'User'}</th>
            <th>{ar ? 'الإجراء' : 'Action'}</th>
            <th>{ar ? 'التفاصيل' : 'Detail'}</th>
            <th>{ar ? 'السبب' : 'Reason'}</th>
            <th className="num">{ar ? 'أثر التكلفة' : 'Cost impact'}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => (
            <tr key={a.id}>
              <td>{new Date(a.time).toLocaleString(ar ? 'ar-AE' : 'en-GB')}</td>
              <td>{a.user}</td>
              <td>
                <span className={`badge ${a.action === 'fix.accepted' ? 'ok' : a.action === 'fix.rejected' ? 'bad' : ''}`}>{a.action}</span>
              </td>
              <td style={{ whiteSpace: 'normal' }}>{a.detail}</td>
              <td style={{ whiteSpace: 'normal' }}>{a.reason ?? ''}</td>
              <td className="num">{a.costDelta ? `${formatMoney(a.costDelta.low, cur, s.lang)} … ${formatMoney(a.costDelta.high, cur, s.lang)}` : ''}</td>
            </tr>
          ))}
          {!rows.length && (
            <tr>
              <td colSpan={6} className="empty">{ar ? 'لا توجد قرارات أو تغييرات بعد.' : 'No decisions or changes yet.'}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

export function BottomDock() {
  const s = useStore()
  const t = s.t
  const open = s.clashes.filter((c) => c.status === 'open').length
  return (
    <div className={`dock${s.bottomOpen ? '' : ' closed'}`}>
      {s.bottomOpen && <Splitter pane="dock" />}
      <div className="dock-tabs">
        <button className={`dtab${s.bottomTab === 'clashes' && s.bottomOpen ? ' on' : ''}`} onClick={() => s.setBottom('clashes', true)}>
          <ListChecks /> {t('panel.clashes')} {s.clashRan && <span className={`badge ${open ? 'bad' : 'ok'}`}>{open}</span>}
        </button>
        <button className={`dtab${s.bottomTab === 'quantities' && s.bottomOpen ? ' on' : ''}`} onClick={() => s.setBottom('quantities', true)}>
          <Calculator /> {t('panel.quantities')}
        </button>
        <button className={`dtab${s.bottomTab === 'audit' && s.bottomOpen ? ' on' : ''}`} onClick={() => s.setBottom('audit', true)}>
          <History /> {t('panel.audit')} <span className="badge">{s.doc.audit.length}</span>
        </button>
        <span style={{ flex: 1 }} />
        <button className="icon-btn" onClick={() => s.setBottom(undefined, !s.bottomOpen)}>{s.bottomOpen ? <ChevronDown /> : <ChevronUp />}</button>
      </div>
      {s.bottomOpen && (
        <div className="dock-body">
          {s.bottomTab === 'clashes' && <ClashPanel />}
          {s.bottomTab === 'quantities' && <QuantitiesPanel />}
          {s.bottomTab === 'audit' && <AuditPanel />}
        </div>
      )}
    </div>
  )
}
