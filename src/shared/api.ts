/** Contract between the Electron main process and the renderer (exposed by preload). */

export type AIProvider = 'offline' | 'anthropic' | 'ollama'

export interface Settings {
  provider: AIProvider
  /** True when an API key is stored (the key itself never reaches the renderer). */
  apiKeySet: boolean
  model: string
  ollamaUrl: string
  ollamaModel: string
  user: string
  lang: 'en' | 'ar'
  recent: string[]
}

export interface SettingsUpdate extends Partial<Omit<Settings, 'apiKeySet'>> {
  /** New API key; an empty string clears it. */
  apiKey?: string
}

export const DEFAULT_SETTINGS: Settings = {
  provider: 'offline',
  apiKeySet: false,
  model: 'claude-opus-5-5',
  ollamaUrl: 'http://127.0.0.1:11434',
  ollamaModel: 'qwen3:14b',
  user: 'Engineer',
  lang: 'en',
  recent: []
}

export interface FileFilter {
  name: string
  extensions: string[]
}

export interface AIResult<T> {
  ok: boolean
  data?: T
  error?: string
}

export type MenuAction =
  | 'new'
  | 'open'
  | 'save'
  | 'saveAs'
  | 'importIfc'
  | 'exportIfc'
  | 'undo'
  | 'redo'
  | 'settings'
  | 'command'
  | 'about'
  | 'shortcuts'
  | 'resetLayout'

export interface ArcheonAPI {
  platform: string
  openProject(): Promise<{ path: string; content: string } | null>
  readProject(path: string): Promise<{ path: string; content: string } | null>
  saveProject(content: string, path?: string): Promise<string | null>
  openIfc(): Promise<{ name: string; data: Uint8Array } | null>
  saveFile(defaultName: string, content: string | Uint8Array, filters: FileFilter[]): Promise<string | null>
  getSettings(): Promise<Settings>
  setSettings(update: SettingsUpdate): Promise<Settings>
  /** Map free text (English or Arabic) to the command schema. */
  aiCommand(text: string, context: unknown): Promise<AIResult<unknown>>
  /** Ask the model for candidate fixes for one clash group (propose step only). */
  aiPropose(context: unknown, feedback: unknown): Promise<AIResult<unknown>>
  /** Write a coordination report from structured facts. */
  aiReport(facts: unknown, language: 'en' | 'ar'): Promise<AIResult<string>>
  onMenu(cb: (action: MenuAction) => void): () => void
  setTitle(title: string): void
}
