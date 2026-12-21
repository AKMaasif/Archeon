import { app, safeStorage } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_SETTINGS, type Settings, type SettingsUpdate } from '../shared/api'

interface Stored extends Omit<Settings, 'apiKeySet'> {
  /** API key encrypted with the OS keychain (DPAPI on Windows), base64. */
  apiKeyEnc?: string
}

const file = () => join(app.getPath('userData'), 'settings.json')

function load(): Stored {
  try {
    if (existsSync(file())) return { ...DEFAULT_SETTINGS, ...JSON.parse(readFileSync(file(), 'utf8')) }
  } catch {
    /* fall through to defaults */
  }
  const { apiKeySet: _ignored, ...rest } = DEFAULT_SETTINGS
  void _ignored
  return { ...rest }
}

function save(s: Stored) {
  mkdirSync(app.getPath('userData'), { recursive: true })
  writeFileSync(file(), JSON.stringify(s, null, 2))
}

export function getSettings(): Settings {
  const { apiKeyEnc, ...rest } = load()
  return { ...rest, apiKeySet: !!apiKeyEnc || !!process.env.ANTHROPIC_API_KEY }
}

export function setSettings(u: SettingsUpdate): Settings {
  const cur = load()
  const { apiKey, ...rest } = u
  const next: Stored = { ...cur, ...rest }
  if (apiKey !== undefined) {
    if (!apiKey) delete next.apiKeyEnc
    else if (safeStorage.isEncryptionAvailable()) next.apiKeyEnc = safeStorage.encryptString(apiKey).toString('base64')
    else throw new Error('Secure storage is not available on this system; set ANTHROPIC_API_KEY instead.')
  }
  save(next)
  return getSettings()
}

/** Decrypted API key for use in the main process only. */
export function getApiKey(): string | undefined {
  const enc = load().apiKeyEnc
  if (enc && safeStorage.isEncryptionAvailable()) {
    try {
      return safeStorage.decryptString(Buffer.from(enc, 'base64'))
    } catch {
      return undefined
    }
  }
  return process.env.ANTHROPIC_API_KEY
}

export function addRecent(path: string) {
  const cur = load()
  cur.recent = [path, ...cur.recent.filter((p) => p !== path)].slice(0, 8)
  save(cur)
}
