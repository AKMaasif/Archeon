import { useEffect } from 'react'
import { isDesktop, platform } from './platform'
import { useStore } from './store'
import { BottomDock } from './ui/panels/BottomDock'
import { Browser } from './ui/panels/Browser'
import { CommandPalette } from './ui/dialogs/CommandPalette'
import { Dialogs } from './ui/dialogs/Dialogs'
import { OptionsBar } from './ui/OptionsBar'
import { Properties } from './ui/panels/Properties'
import { Ribbon } from './ui/Ribbon'
import { StartScreen } from './ui/StartScreen'
import { StatusBar } from './ui/StatusBar'
import { Viewport } from './ui/viewport/Viewport'

export function App() {
  const screen = useStore((s) => s.screen)
  const toast = useStore((s) => s.toast)

  useEffect(() => {
    const s = useStore.getState()
    s.init()
    const off = platform.onMenu((a) => {
      const st = useStore.getState()
      switch (a) {
        case 'new': return st.newProject()
        case 'open': return void st.openProject()
        case 'save': return void st.save()
        case 'saveAs': return void st.save(true)
        case 'importIfc': return void st.importIfcFile()
        case 'exportIfc': return void st.exportIfcFile()
        case 'undo': return st.undo()
        case 'redo': return st.redo()
        case 'settings': return st.openDialog('settings')
        case 'command': return st.openDialog('command')
        case 'about': return st.openDialog('about')
      }
    })
    // In the browser build there is no native menu, so bind the same shortcuts here.
    const onKey = (e: KeyboardEvent) => {
      const st = useStore.getState()
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        st.openDialog('command')
        return
      }
      if (isDesktop || !mod) return
      const tgt = e.target as HTMLElement
      if (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA') return
      const k = e.key.toLowerCase()
      if (k === 'z') { e.preventDefault(); st.undo() }
      else if (k === 'y') { e.preventDefault(); st.redo() }
      else if (k === 's') { e.preventDefault(); void st.save(e.shiftKey) }
      else if (k === 'o') { e.preventDefault(); void st.openProject() }
      else if (k === 'd') { e.preventDefault(); st.duplicateSelection() }
    }
    window.addEventListener('keydown', onKey)
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (useStore.getState().dirty) e.preventDefault()
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      off()
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('beforeunload', onBeforeUnload)
    }
  }, [])

  return (
    <>
      {screen === 'start' ? (
        <StartScreen />
      ) : (
        <div className="app">
          <Ribbon />
          <OptionsBar />
          <div className="workspace">
            <Browser />
            <div className="center">
              <Viewport />
              <BottomDock />
            </div>
            <Properties />
          </div>
          <StatusBar />
        </div>
      )}
      <CommandPalette />
      <Dialogs />
      {toast && <div className={`toast ${toast.kind}`}>{toast.text}</div>}
    </>
  )
}
