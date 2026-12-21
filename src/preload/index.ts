import { contextBridge, ipcRenderer } from 'electron'
import type { ArcheonAPI, MenuAction } from '../shared/api'

const api: ArcheonAPI = {
  platform: process.platform,
  openProject: () => ipcRenderer.invoke('project:open'),
  readProject: (path) => ipcRenderer.invoke('project:read', path),
  saveProject: (content, path) => ipcRenderer.invoke('project:save', content, path),
  openIfc: () => ipcRenderer.invoke('ifc:open'),
  saveFile: (name, content, filters) => ipcRenderer.invoke('file:save', name, content, filters),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (u) => ipcRenderer.invoke('settings:set', u),
  aiCommand: (text, context) => ipcRenderer.invoke('ai:command', text, context),
  aiPropose: (context, feedback) => ipcRenderer.invoke('ai:propose', context, feedback),
  aiReport: (facts, language) => ipcRenderer.invoke('ai:report', facts, language),
  onMenu: (cb) => {
    const h = (_: unknown, a: MenuAction) => cb(a)
    ipcRenderer.on('menu', h)
    return () => ipcRenderer.removeListener('menu', h)
  },
  setTitle: (title) => ipcRenderer.send('window:title', title)
}

contextBridge.exposeInMainWorld('archeon', api)
