import { Bot, Check, EyeOff, Lightbulb, Play, ShieldCheck, Sparkles, UserCheck, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { formatMoney } from '../../core/quantities'
import type { VerifiedProposal } from '../../core/types'
import { useStore } from '../../store'
import { CLEARANCE, HARD } from '../viewport/colors'

function ProposalCard({ p, groupId }: { p: VerifiedProposal; groupId: string }) {
  const s = useStore()
  const t = s.t
  const ar = s.lang === 'ar'
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const cur = s.doc.rateCard.currency
  const previewing = s.preview?.proposalId === p.id
  const cost = (n: number) => `${n >= 0 ? '+' : '−'}${formatMoney(Math.abs(n), cur, s.lang)}`
  return (
    <div
      className={`proposal ${p.passed ? 'pass' : 'fail'}`}
      onMouseEnter={() => s.previewProposal({ groupId, proposalId: p.id })}
      onMouseLeave={() => previewing && s.previewProposal(null)}
    >
      <div className="row">
        {p.source === 'ai' ? <span className="badge ai"><Sparkles size={11} /> AI</span> : <span className="badge">{ar ? 'قواعد' : 'Rules'}</span>}
        <span className="summary">{p.summary}</span>
        <span className={`badge ${p.passed ? 'ok' : 'bad'}`}>{p.passed ? t('clash.passed') : t('clash.failed')}</span>
        <div className="actions">
          <button className="btn ok" disabled={!p.passed} onClick={() => s.decide(groupId, p.id, true)}><Check /> {t('clash.accept')}</button>
          <button className="btn bad" onClick={() => setRejecting((v) => !v)}><X /> {t('clash.reject')}</button>
        </div>
      </div>
      {p.rationale && <div className="why">{p.rationale}</div>}
      <div className="meta">
        <span>{t('clash.changes', { n: p.changedElements })}</span>
        <span>{ar ? 'يحل' : 'Resolves'} {p.resolves}</span>
        <span>{ar ? 'أثر التكلفة' : 'Cost impact'}: {cost(p.costDelta.low)} … {cost(p.costDelta.high)}</span>
        {p.quantityDelta.slice(0, 3).map((q) => (
          <span key={q.key}>{q.description}: {q.quantity > 0 ? '+' : ''}{q.quantity} {q.unit}</span>
        ))}
      </div>
      {!p.passed && p.failures.length > 0 && (
        <ul className="fails">
          {p.failures.slice(0, 5).map((f) => <li key={f}>{f}</li>)}
        </ul>
      )}
      {rejecting && (
        <div className="reject-box">
          <input className="input" autoFocus placeholder={t('clash.rejectReason')} value={reason} onChange={(e) => setReason(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && reason.trim() && s.decide(groupId, p.id, false, reason.trim())} />
          <button className="btn bad" disabled={!reason.trim()} onClick={() => s.decide(groupId, p.id, false, reason.trim())}>{t('clash.reject')}</button>
        </div>
      )}
    </div>
  )
}

export function ClashPanel() {
  const s = useStore()
  const t = s.t
  const ar = s.lang === 'ar'
  const byId = useMemo(() => new Map(s.doc.elements.map((e) => [e.id, e])), [s.doc.elements])
  const clashById = useMemo(() => new Map(s.clashes.map((c) => [c.id, c])), [s.clashes])
  const open = s.clashes.filter((c) => c.status === 'open')
  const g = s.groups.find((x) => x.id === s.activeGroup)
  const proposals = g ? s.proposals[g.id] : undefined
  const busy = g ? s.proposing[g.id] : undefined

  if (!s.clashRan) {
    return (
      <div className="empty" style={{ flex: 1, display: 'grid', placeItems: 'center' }}>
        <div>
          <p>{t('clash.none')}</p>
          <button className="btn primary" onClick={s.runClash}><Play /> {t('cmd.runClash')}</button>
        </div>
      </div>
    )
  }

  return (
    <div className="clash-wrap">
      <div className="clash-list">
        <div className="clash-toolbar">
          <span>{t('clash.groups', { g: s.groups.length, c: open.length })}</span>
          <span className="badge bad">{open.filter((c) => c.type === 'hard').length} {ar ? 'صلب' : 'hard'}</span>
          <span className="badge warn">{open.filter((c) => c.type === 'clearance').length} {ar ? 'خلوص' : 'clearance'}</span>
          <span style={{ marginInlineStart: 'auto', fontSize: 11 }}><bdi>{Math.round(s.clashMs)} ms</bdi></span>
          <button className="btn" onClick={s.runClash} title={t('cmd.runClash')}><Play /></button>
        </div>
        {!s.groups.length && <div className="empty">{t('clash.clean')}</div>}
        {s.groups.map((grp) => {
          const cs = grp.clashIds.map((id) => clashById.get(id)!).filter(Boolean)
          const hard = cs.some((c) => c.type === 'hard')
          return (
            <div key={grp.id} className={`group-row${s.activeGroup === grp.id ? ' on' : ''}`} onClick={() => s.focusGroup(s.activeGroup === grp.id ? undefined : grp.id)}>
              <span className="sev" style={{ background: hard ? HARD : CLEARANCE }} />
              <div>
                <div className="title">{grp.title}</div>
                <div className="cause">{grp.cause}</div>
              </div>
              <span className="badge">{cs.length}</span>
            </div>
          )
        })}
      </div>
      <div className="detail">
        {!g ? (
          <div className="empty">
            {ar ? 'اختر مشكلة من القائمة لمراجعتها واقتراح حلول.' : 'Pick a problem from the list to review it and get fix options.'}
            <div className="loop" style={{ justifyContent: 'center', marginTop: 14 }}>
              <span className="step"><Lightbulb color="#a78bfa" /> {ar ? 'اقتراح' : 'Propose'}</span>→
              <span className="step"><ShieldCheck color="#36d399" /> {ar ? 'تحقق' : 'Verify'}</span>→
              <span className="step"><UserCheck color="#5aa2ff" /> {ar ? 'قرار' : 'Decide'}</span>
            </div>
          </div>
        ) : (
          <>
            <h3>{g.title}</h3>
            <div style={{ color: 'var(--text-2)' }}>{g.cause}</div>
            <div className="loop">
              <span className="step"><Lightbulb color="#a78bfa" /> {ar ? 'اقتراح' : 'Propose'}</span>→
              <span className="step"><ShieldCheck color="#36d399" /> {ar ? 'تحقق على نسخة' : 'Verify on a copy'}</span>→
              <span className="step"><UserCheck color="#5aa2ff" /> {ar ? 'أنت تقرر' : 'You decide'}</span>
              <span style={{ marginInlineStart: 'auto', display: 'flex', gap: 6 }}>
                <button className="btn primary" disabled={!!busy} onClick={() => void s.propose(g.id, 'rules')}><Bot /> {t('clash.propose')}</button>
                <button className="btn ai" disabled={!!busy} onClick={() => void s.propose(g.id, 'ai')}><Sparkles /> {t('clash.askAi')}</button>
                <button className="btn ghost" onClick={() => s.ignoreGroup(g.id)} title={t('clash.ignore')}><EyeOff /></button>
              </span>
            </div>
            {busy && <div className="note"><span className="spinner" />{t('clash.verifying')}</div>}
            {proposals?.map((p) => <ProposalCard key={p.id} p={p} groupId={g.id} />)}
            {proposals && !proposals.length && <div className="note">{ar ? 'لم يتم العثور على خيار صالح. جرّب الذكاء الاصطناعي أو عدّل النموذج يدوياً.' : 'No candidate could be generated. Try the AI, or edit the model by hand.'}</div>}
            <table className="grid" style={{ marginTop: 10 }}>
              <thead>
                <tr>
                  <th>{ar ? 'النوع' : 'Type'}</th>
                  <th>A</th>
                  <th>B</th>
                  <th className="num">{ar ? 'الفجوة' : 'Gap'}</th>
                  <th className="num">{ar ? 'المطلوب' : 'Required'}</th>
                </tr>
              </thead>
              <tbody>
                {g.clashIds.map((id) => clashById.get(id)).filter(Boolean).map((c) => (
                  <tr key={c!.id} onClick={() => s.select([c!.aId, c!.bId])} style={{ cursor: 'pointer' }}>
                    <td><span className="dot" style={{ background: c!.type === 'hard' ? HARD : CLEARANCE }} />{c!.type === 'hard' ? (ar ? 'صلب' : 'Hard') : ar ? 'خلوص' : 'Clearance'}</td>
                    <td><b>{byId.get(c!.aId)?.tag}</b> {byId.get(c!.aId)?.name}</td>
                    <td><b>{byId.get(c!.bId)?.tag}</b> {byId.get(c!.bId)?.name}</td>
                    <td className="num">{c!.type === 'hard' ? '—' : `${Math.round(c!.distance * 1000)} mm`}</td>
                    <td className="num">{Math.round(c!.required * 1000)} mm</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    </div>
  )
}
