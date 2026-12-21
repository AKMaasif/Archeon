import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, shell, type MenuItemConstructorOptions } from 'electron'
import { readFile, writeFile } from 'node:fs/promises'
import { basename, join, normalize, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { FileFilter, MenuAction, SettingsUpdate } from '../shared/api'
import { BRAND } from '../shared/brand'
import { aiCommand, aiPropose, aiReport } from './ai'
import { addRecent, getSettings, setSettings } from './settings'

let win: BrowserWindow | null = null
const PROJECT_FILTER: FileFilter[] = [{ name: `${BRAND.name} project`, extensions: [BRAND.fileExtension] }]

function send(action: MenuAction) {
  win?.webContents.send('menu', action)
}

function buildMenu() {
  const isMac = process.platform === 'darwin'
  const template: MenuItemConstructorOptions[] = [
    ...(isMac ? [{ role: 'appMenu' as const }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'New project', accelerator: 'CmdOrCtrl+N', click: () => send('new') },
        { label: 'Open…', accelerator: 'CmdOrCtrl+O', click: () => send('open') },
        { label: 'Save', accelerator: 'CmdOrCtrl+S', click: () => send('save') },
        { label: 'Save as…', accelerator: 'CmdOrCtrl+Shift+S', click: () => send('saveAs') },
        { type: 'separator' },
        { label: 'Import IFC…', accelerator: 'CmdOrCtrl+I', click: () => send('importIfc') },
        { label: 'Export IFC…', accelerator: 'CmdOrCtrl+E', click: () => send('exportIfc') },
        { type: 'separator' },
        { label: 'Settings…', accelerator: 'CmdOrCtrl+,', click: () => send('settings') },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        // Undo/redo are handled by the app (model history), not by text fields.
        { label: 'Undo', accelerator: 'CmdOrCtrl+Z', click: () => send('undo') },
        { label: 'Redo', accelerator: 'CmdOrCtrl+Y', click: () => send('redo') },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { type: 'separator' },
        { label: 'Command bar', accelerator: 'CmdOrCtrl+K', click: () => send('command') }
      ]
    },
    { label: 'View', submenu: [{ label: 'Reset panel layout', click: () => send('resetLayout') }, { type: 'separator' }, { role: 'reload' }, { role: 'toggleDevTools' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { label: 'Help', submenu: [{ label: 'Keyboard shortcuts', accelerator: 'F1', click: () => send('shortcuts') }, { type: 'separator' }, { label: `About ${BRAND.name}`, click: () => send('about') }] }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function createWindow() {
  win = new BrowserWindow({
    width: 1600,
    height: 960,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    backgroundColor: '#0f1318',
    title: BRAND.name,
    icon: join(__dirname, '../../resources/icon.png'),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })
  // The UI blocks unload while there are unsaved changes. Electron shows nothing on its own
  // in that case (the window would just refuse to close), so ask here.
  win.webContents.on('will-prevent-unload', (e) => {
    const choice = dialog.showMessageBoxSync(win!, {
      type: 'warning',
      buttons: ['Close without saving', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
      title: BRAND.name,
      message: 'You have unsaved changes.',
      detail: `Close ${BRAND.name} and lose the changes made since your last save?`,
    })
    if (choice === 0) e.preventDefault()
  })
  win.once('ready-to-show', () => {
    win?.maximize()
    win?.show()
  })
  // Open external links in the user's browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadURL('app://renderer/index.html')
}

function registerIpc() {
  ipcMain.handle('project:open', async () => {
    const r = await dialog.showOpenDialog(win!, { filters: PROJECT_FILTER, properties: ['openFile'] })
    if (r.canceled || !r.filePaths[0]) return null
    const path = r.filePaths[0]
    addRecent(path)
    return { path, content: await readFile(path, 'utf8') }
  })
  ipcMain.handle('project:read', async (_e, path: string) => {
    try {
      const content = await readFile(path, 'utf8')
      addRecent(path)
      return { path, content }
    } catch {
      return null
    }
  })
  ipcMain.handle('project:save', async (_e, content: string, path?: string) => {
    let target = path
    if (!target) {
      const r = await dialog.showSaveDialog(win!, { filters: PROJECT_FILTER, defaultPath: `project.${BRAND.fileExtension}` })
      if (r.canceled || !r.filePath) return null
      target = r.filePath
    }
    await writeFile(target, content, 'utf8')
    addRecent(target)
    return target
  })
  ipcMain.handle('ifc:open', async () => {
    const r = await dialog.showOpenDialog(win!, { filters: [{ name: 'IFC model', extensions: ['ifc'] }], properties: ['openFile'] })
    if (r.canceled || !r.filePaths[0]) return null
    const data = await readFile(r.filePaths[0])
    return { name: basename(r.filePaths[0]), data: new Uint8Array(data) }
  })
  ipcMain.handle('file:save', async (_e, name: string, content: string | Uint8Array, filters: FileFilter[]) => {
    const r = await dialog.showSaveDialog(win!, { defaultPath: name, filters })
    if (r.canceled || !r.filePath) return null
    await writeFile(r.filePath, content)
    return r.filePath
  })
  ipcMain.handle('settings:get', () => getSettings())
  ipcMain.handle('settings:set', (_e, u: SettingsUpdate) => setSettings(u))
  ipcMain.handle('ai:command', (_e, text: string, ctx: unknown) => aiCommand(text, ctx))
  ipcMain.handle('ai:propose', (_e, ctx: unknown, fb: unknown) => aiPropose(ctx, fb))
  ipcMain.handle('ai:report', (_e, facts: unknown, lang: 'en' | 'ar') => aiReport(facts, lang))
  ipcMain.on('window:title', (_e, title: string) => win?.setTitle(title))
}

// Serve the renderer from a privileged custom scheme so fetch() and WebAssembly
// streaming work the same way as on the web (file:// URLs do not support them).
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }])

function registerAppProtocol() {
  const root = normalize(join(__dirname, '../renderer'))
  protocol.handle('app', (req) => {
    const { pathname } = new URL(req.url)
    const file = normalize(join(root, decodeURIComponent(pathname)))
    if (file !== root && !file.startsWith(root + sep)) return new Response('Not found', { status: 404 })
    return net.fetch(pathToFileURL(file).toString())
  })
}

app.setAppUserModelId(`com.${BRAND.name.toLowerCase()}.app`)
app.whenReady().then(() => {
  registerAppProtocol()
  registerIpc()
  buildMenu()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
