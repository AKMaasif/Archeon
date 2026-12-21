import { CheckCircle2, FileBox, FolderOpen, Languages, Lightbulb, PlusSquare, Settings, ShieldCheck, Sparkles, UserCheck } from 'lucide-react'
import { BRAND } from '@shared/brand'
import { useStore } from '../store'

export function StartScreen() {
  const s = useStore()
  const t = s.t
  const ar = s.lang === 'ar'
  return (
    <div className="start">
      <div className="start-hero">
        <div className="brand" style={{ border: 0 }}>
          <div className="brand-mark" style={{ width: 34, height: 34, borderRadius: 9 }} />
        </div>
        <h1>{BRAND.name.toUpperCase()}</h1>
        <div className="tag">{ar ? 'تنسيق التصميم بمساعدة الذكاء الاصطناعي لمشاريع البنية التحتية والطاقة' : `${BRAND.tagline} for infrastructure and energy projects`}</div>
        <div className="motto">
          {ar
            ? 'نمذجة ثلاثية الأبعاد، وكشف التعارضات، وحلول يقترحها الذكاء الاصطناعي ويتحقق منها محرك الهندسة قبل أن يقرر المهندس، مع حصر الكميات والتكلفة.'
            : 'Model in 3D, find clashes, and resolve them with fixes the AI proposes and the geometry engine verifies before you decide, with quantities and cost tied to every change.'}
        </div>
        <div className="loop-big">
          <div><Lightbulb color="#a78bfa" /> {ar ? 'الذكاء الاصطناعي يقترح' : 'AI proposes'}</div>
          <div><ShieldCheck color="#36d399" /> {ar ? 'الهندسة تتحقق' : 'Geometry verifies'}</div>
          <div><UserCheck color="#5aa2ff" /> {ar ? 'المهندس يقرر' : 'Engineer decides'}</div>
        </div>
      </div>
      <div className="start-actions">
        <h3 style={{ margin: '0 0 6px', color: 'var(--text-2)', fontWeight: 500 }}>{t('app.welcome')}</h3>
        <button className="start-card" onClick={s.openSample}>
          <Sparkles />
          <div>
            <b>{t('app.demo')}</b>
            <span>{ar ? 'غرفة معدات من طابقين مع تعارضات حقيقية للتجربة' : 'Two-storey plant room with real coordination problems to try'}</span>
          </div>
        </button>
        <button className="start-card" onClick={s.newProject}>
          <PlusSquare />
          <div>
            <b>{t('app.new')}</b>
            <span>{ar ? 'ابدأ بالنمذجة من الصفر' : 'Start modelling from scratch'}</span>
          </div>
        </button>
        <button className="start-card" onClick={() => void s.importIfcFile()}>
          <FileBox />
          <div>
            <b>{t('app.importIfc')}</b>
            <span>{ar ? 'افتح نموذج IFC2x3 أو IFC4 أو IFC4.3' : 'Open an IFC2x3, IFC4 or IFC4.3 model'}</span>
          </div>
        </button>
        <button className="start-card" onClick={() => void s.openProject()}>
          <FolderOpen />
          <div>
            <b>{t('app.open')}</b>
            <span>{`.${BRAND.fileExtension}`}</span>
          </div>
        </button>
        {s.settings.recent.length > 0 && (
          <div style={{ marginTop: 8 }}>
            <div className="section-title" style={{ padding: '6px 0' }}>{t('app.recent')}</div>
            {s.settings.recent.slice(0, 4).map((p) => (
              <button key={p} className="btn ghost" style={{ display: 'flex', width: '100%' }} onClick={() => void s.openProject(p)}>
                <CheckCircle2 /> {p}
              </button>
            ))}
          </div>
        )}
        <div className="start-foot">
          <button className="btn" onClick={() => s.setLang(ar ? 'en' : 'ar')}>
            <Languages /> {ar ? 'English' : 'العربية'}
          </button>
          <button className="btn" onClick={() => s.openDialog('settings')}>
            <Settings /> {t('cmd.settings')}
          </button>
          <span style={{ marginInlineStart: 'auto' }}>v{BRAND.version}</span>
        </div>
      </div>
    </div>
  )
}
