import {
  Box,
  BoxSelect,
  BrickWall,
  Cable,
  Calculator,
  Columns3,
  Copy,
  Cylinder,
  FileInput,
  FileOutput,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Ghost,
  Grid3x3,
  Info,
  Languages,
  Layers,
  ListChecks,
  Maximize,
  MousePointer2,
  Move3d,
  Package,
  Play,
  Redo2,
  RotateCw,
  Ruler,
  Save,
  Scaling,
  Settings,
  Sparkles,
  Square,
  Table,
  Trash2,
  Undo2,
  View,
  Wind,
  RectangleHorizontal,
  Eye,
  Bot
} from 'lucide-react'
import type { ReactNode } from 'react'
import { BRAND } from '@shared/brand'
import { useStore, type RibbonTab, type Tool } from '../store'
import { catKey } from '../i18n'
import { viewer } from './viewer-bridge'

function Btn({ icon, label, on, onClick, disabled, small, ai, title }: { icon: ReactNode; label: string; on?: boolean; onClick: () => void; disabled?: boolean; small?: boolean; ai?: boolean; title?: string }) {
  return (
    <button className={`rbtn${on ? ' on' : ''}${small ? ' small' : ''}${ai ? ' ai' : ''}`} onClick={onClick} disabled={disabled} title={title ?? label}>
      {icon}
      <span>{label}</span>
    </button>
  )
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rgroup">
      <div className="rgroup-items">{children}</div>
      <div className="rgroup-label">{label}</div>
    </div>
  )
}

const TOOL_ICONS: Record<string, ReactNode> = {
  wall: <BrickWall />,
  slab: <Square />,
  column: <Columns3 />,
  beam: <RectangleHorizontal />,
  pipe: <Cylinder />,
  duct: <Wind />,
  tray: <Cable />,
  equipment: <Package />,
  generic: <Box />
}

export function Ribbon() {
  const s = useStore()
  const t = s.t
  const tabs: { id: RibbonTab; label: string }[] = [
    { id: 'home', label: t('tab.home') },
    { id: 'model', label: t('tab.model') },
    { id: 'coordinate', label: t('tab.coordinate') },
    { id: 'cost', label: t('tab.cost') },
    { id: 'view', label: t('tab.view') },
    { id: 'ai', label: t('tab.ai') }
  ]
  const tool = (id: Tool) => <Btn key={id} icon={TOOL_ICONS[id]} label={t(catKey(id as never))} on={s.tool === id} onClick={() => s.setTool(s.tool === id ? 'select' : id)} />
  const hasSel = s.selection.length > 0
  const openCount = s.clashes.filter((c) => c.status === 'open').length

  return (
    <div className="ribbon">
      <div className="ribbon-tabs">
        <div className="brand">
          <div className="brand-mark" />
          {BRAND.name.toUpperCase()}
          <small>{s.doc.info.name}</small>
        </div>
        {tabs.map((x) => (
          <button key={x.id} className={`rtab${s.ribbonTab === x.id ? ' on' : ''}${x.id === 'ai' ? ' ai' : ''}`} onClick={() => s.setRibbonTab(x.id)}>
            {x.label}
          </button>
        ))}
        <div className="spacer" />
        <button className="btn ai" onClick={() => s.openDialog('command')} title="Ctrl+K">
          <Sparkles /> {t('cmd.command')} <span style={{ opacity: 0.6, fontSize: 11 }}>Ctrl+K</span>
        </button>
        <button className="btn ghost" onClick={() => s.setLang(s.lang === 'ar' ? 'en' : 'ar')}>
          <Languages /> {s.lang === 'ar' ? 'EN' : 'ع'}
        </button>
      </div>
      <div className="ribbon-body">
        {s.ribbonTab === 'home' && (
          <>
            <Group label={t('grp.file')}>
              <Btn icon={<Save />} label={t('cmd.save')} onClick={() => void s.save()} />
              <Btn icon={<FolderOpen />} label={t('cmd.open')} onClick={() => void s.openProject()} />
              <div className="rstack">
                <Btn small icon={<FileInput />} label={t('cmd.import')} onClick={() => void s.importIfcFile()} />
                <Btn small icon={<FileOutput />} label={t('cmd.export')} onClick={() => void s.exportIfcFile()} />
                <Btn small icon={<Info />} label={s.lang === 'ar' ? 'معلومات المشروع' : 'Project info'} onClick={() => s.openDialog('project')} />
              </div>
            </Group>
            <Group label={t('grp.edit')}>
              <Btn icon={<Undo2 />} label={t('cmd.undo')} disabled={!s.past.length} onClick={s.undo} />
              <Btn icon={<Redo2 />} label={t('cmd.redo')} disabled={!s.future.length} onClick={s.redo} />
              <div className="rstack">
                <Btn small icon={<Copy />} label={t('cmd.duplicate')} disabled={!hasSel} onClick={s.duplicateSelection} />
                <Btn small icon={<Trash2 />} label={t('cmd.delete')} disabled={!hasSel} onClick={s.deleteSelection} />
              </div>
            </Group>
            <Group label={t('grp.transform')}>
              <Btn icon={<MousePointer2 />} label={t('cmd.select')} on={s.tool === 'select'} onClick={() => s.setTool('select')} />
              <Btn icon={<Move3d />} label={t('cmd.move')} on={s.tool === 'select' && s.transformMode === 'translate'} onClick={() => { s.setTool('select'); s.setTransformMode('translate') }} title="W" />
              <Btn icon={<RotateCw />} label={t('cmd.rotate')} on={s.tool === 'select' && s.transformMode === 'rotate'} onClick={() => { s.setTool('select'); s.setTransformMode('rotate') }} title="E" />
              <Btn icon={<Scaling />} label={t('cmd.scale')} on={s.tool === 'select' && s.transformMode === 'scale'} onClick={() => { s.setTool('select'); s.setTransformMode('scale') }} title="R" />
            </Group>
            <Group label={t('grp.clash')}>
              <Btn icon={<Play />} label={t('cmd.runClash')} onClick={s.runClash} />
              <Btn icon={<Calculator />} label={t('cmd.quantities')} onClick={() => s.setBottom('quantities', true)} />
            </Group>
          </>
        )}
        {s.ribbonTab === 'model' && (
          <>
            <Group label={t('grp.structure')}>{(['wall', 'slab', 'column', 'beam'] as Tool[]).map(tool)}</Group>
            <Group label={t('grp.mep')}>{(['pipe', 'duct', 'tray', 'equipment'] as Tool[]).map(tool)}</Group>
            <Group label={t('grp.general')}>
              {tool('generic')}
              <Btn icon={<Ruler />} label={t('cmd.measure')} on={s.tool === 'measure'} onClick={() => s.setTool(s.tool === 'measure' ? 'select' : 'measure')} />
            </Group>
            <Group label={t('grp.transform')}>
              <Btn icon={<Move3d />} label={t('cmd.move')} on={s.tool === 'select' && s.transformMode === 'translate'} onClick={() => { s.setTool('select'); s.setTransformMode('translate') }} />
              <Btn icon={<RotateCw />} label={t('cmd.rotate')} on={s.tool === 'select' && s.transformMode === 'rotate'} onClick={() => { s.setTool('select'); s.setTransformMode('rotate') }} />
              <Btn icon={<Scaling />} label={t('cmd.scale')} on={s.tool === 'select' && s.transformMode === 'scale'} onClick={() => { s.setTool('select'); s.setTransformMode('scale') }} />
              <div className="rstack">
                <Btn small icon={<Copy />} label={t('cmd.duplicate')} disabled={!hasSel} onClick={s.duplicateSelection} />
                <Btn small icon={<Trash2 />} label={t('cmd.delete')} disabled={!hasSel} onClick={s.deleteSelection} />
              </div>
            </Group>
          </>
        )}
        {s.ribbonTab === 'coordinate' && (
          <>
            <Group label={t('grp.clash')}>
              <Btn icon={<Play />} label={t('cmd.runClash')} onClick={s.runClash} />
              <Btn icon={<ListChecks />} label={`${t('panel.clashes')}${s.clashRan ? ` (${openCount})` : ''}`} onClick={() => s.setBottom('clashes', true)} />
            </Group>
            <Group label={t('grp.rules')}>
              <Btn icon={<Settings />} label={t('cmd.rules')} onClick={() => s.openDialog('rules')} />
            </Group>
            <Group label={t('grp.exchange')}>
              <Btn icon={<FileInput />} label={t('cmd.import')} onClick={() => void s.importIfcFile()} />
              <Btn icon={<FileOutput />} label={t('cmd.export')} onClick={() => void s.exportIfcFile()} />
            </Group>
            <Group label={t('cmd.report')}>
              <Btn icon={<FileText />} label="English" onClick={() => void s.writeReport('en')} />
              <Btn icon={<FileText />} label="العربية" onClick={() => void s.writeReport('ar')} />
            </Group>
          </>
        )}
        {s.ribbonTab === 'cost' && (
          <>
            <Group label={t('tab.cost')}>
              <Btn icon={<Calculator />} label={t('cmd.quantities')} onClick={() => s.setBottom('quantities', true)} />
              <Btn icon={<Table />} label={t('cmd.rateCard')} onClick={() => s.openDialog('rateCard')} />
              <Btn icon={<FileSpreadsheet />} label={t('cmd.exportCsv')} onClick={() => void s.exportCsv()} />
            </Group>
          </>
        )}
        {s.ribbonTab === 'view' && (
          <>
            <Group label={t('grp.views')}>
              <Btn icon={<Maximize />} label={t('cmd.fit')} onClick={() => viewer()?.fitAll()} />
              <Btn icon={<View />} label={t('cmd.iso')} onClick={() => viewer()?.setView('iso')} />
              <div className="rstack">
                <Btn small icon={<Layers />} label={t('cmd.top')} onClick={() => viewer()?.setView('top')} />
                <Btn small icon={<Layers />} label={t('cmd.front')} onClick={() => viewer()?.setView('front')} />
                <Btn small icon={<Layers />} label={t('cmd.right')} onClick={() => viewer()?.setView('right')} />
              </div>
            </Group>
            <Group label={t('grp.display')}>
              <Btn icon={<BoxSelect />} label={t('cmd.section')} on={s.view.section} onClick={() => s.setView({ section: !s.view.section })} />
              <Btn icon={<Ghost />} label={t('cmd.xray')} on={s.xray} onClick={() => s.setXray(!s.xray)} />
              <Btn icon={<Grid3x3 />} label={t('cmd.grid')} on={s.view.grid} onClick={() => s.setView({ grid: !s.view.grid })} />
              <Btn icon={<View />} label={t('cmd.ortho')} on={s.view.ortho} onClick={() => s.setView({ ortho: !s.view.ortho })} />
              <Btn icon={<Eye />} label={s.lang === 'ar' ? 'إظهار الكل' : 'Show all'} onClick={s.showAll} />
            </Group>
            <Group label={t('grp.tools')}>
              <Btn icon={<Ruler />} label={t('cmd.measure')} on={s.tool === 'measure'} onClick={() => s.setTool(s.tool === 'measure' ? 'select' : 'measure')} />
            </Group>
          </>
        )}
        {s.ribbonTab === 'ai' && (
          <>
            <Group label={t('grp.assistant')}>
              <Btn ai icon={<Sparkles />} label={t('cmd.command')} onClick={() => s.openDialog('command')} />
              <Btn ai icon={<Bot />} label={s.lang === 'ar' ? 'اقتراح حلول' : 'Fix clashes'} onClick={() => { if (!s.clashRan) s.runClash(); s.setBottom('clashes', true) }} />
              <Btn ai icon={<FileText />} label={t('cmd.report')} onClick={() => void s.writeReport(s.lang)} />
            </Group>
            <Group label={t('cmd.settings')}>
              <Btn icon={<Settings />} label={t('settings.ai')} onClick={() => s.openDialog('settings')} />
            </Group>
            <div style={{ alignSelf: 'center', padding: '0 16px', color: 'var(--text-3)', maxWidth: 420, lineHeight: 1.5 }}>
              {t('clash.loop')} {s.settings.provider === 'offline' ? (s.lang === 'ar' ? 'الوضع الحالي: دون اتصال.' : 'Current mode: offline.') : `${s.lang === 'ar' ? 'النموذج' : 'Model'}: ${s.settings.provider === 'anthropic' ? s.settings.model : s.settings.ollamaModel}`}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
