import type { ArcheonAPI, FileFilter, MenuAction, Settings, SettingsUpdate } from '@shared/api'
import { DEFAULT_SETTINGS } from '@shared/api'

declare global {
  interface Window {
    archeon?: ArcheonAPI
  }
}

/** True inside the desktop app; false when the renderer runs in a plain browser. */
export const isDesktop = typeof window !== 'undefined' && !!window.archeon

function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.onchange = () => resolve(input.files?.[0] ?? null)
    input.click()
  })
}

function download(name: string, content: string | Uint8Array) {
  const blob = new Blob([content as BlobPart])
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

const LS = 'archeon.settings'

/** Browser fallback so the workspace can run without Electron (demos, UI tests). */
const web: ArcheonAPI = {
  platform: 'web',
  async openProject() {
    const f = await pickFile('.archeon,.json')
    return f ? { path: f.name, content: await f.text() } : null
  },
  async readProject() {
    return null
  },
  async saveProject(content, path) {
    const name = path ?? 'project.archeon'
    download(name, content)
    return name
  },
  async openIfc() {
    const f = await pickFile('.ifc')
    return f ? { name: f.name, data: new Uint8Array(await f.arrayBuffer()) } : null
  },
  async saveFile(name: string, content: string | Uint8Array, _filters: FileFilter[]) {
    download(name, content)
    return name
  },
  async getSettings(): Promise<Settings> {
    try {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(LS) ?? '{}'), provider: 'offline', apiKeySet: false }
    } catch {
      return DEFAULT_SETTINGS
    }
  },
  async setSettings(u: SettingsUpdate) {
    const { apiKey: _k, ...rest } = u
    void _k
    const next = { ...(await web.getSettings()), ...rest }
    localStorage.setItem(LS, JSON.stringify(next))
    return { ...next, provider: 'offline', apiKeySet: false }
  },
  async aiCommand() {
    return { ok: false, error: 'offline' }
  },
  async aiPropose() {
    return { ok: false, error: 'offline' }
  },
  async aiReport() {
    return { ok: false, error: 'offline' }
  },
  onMenu(_cb: (a: MenuAction) => void) {
    return () => {}
  },
  setTitle(title: string) {
    document.title = title
  }
}

export const platform: ArcheonAPI = (typeof window !== 'undefined' && window.archeon) || web
