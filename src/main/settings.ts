import { app } from 'electron'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import {
  DEFAULT_SETTINGS,
  PAGE_IDS,
  type AppSettings,
  type PageId,
  type TransportId
} from '../shared/types'
import { appendLog } from './logger'

function defaultSettings(): AppSettings {
  let documents = ''
  try {
    documents = app.getPath('documents')
  } catch {
    documents = app.getPath('home')
  }

  return {
    ...DEFAULT_SETTINGS,
    workspacePath: documents
  }
}

export function settingsFilePath(): string {
  return join(app.getPath('userData'), 'toolchain-settings.json')
}

function normalizeTransport(value: unknown): TransportId {
  return value === 'serial' || value === 'can' ? value : 'adb'
}

function normalizeStartupPage(value: unknown): PageId {
  return PAGE_IDS.includes(value as PageId) ? (value as PageId) : 'dashboard'
}

function sanitize(input: Partial<AppSettings> | null | undefined): AppSettings {
  const fallback = defaultSettings()
  const candidate = input ?? {}
  const workspace =
    typeof candidate.workspacePath === 'string' && candidate.workspacePath.trim()
      ? candidate.workspacePath
      : fallback.workspacePath
  const retention = Number(candidate.logRetentionDays)

  return {
    workspacePath: workspace,
    defaultTransport: normalizeTransport(candidate.defaultTransport),
    autoDiagnose: candidate.autoDiagnose !== false,
    startupPage: normalizeStartupPage(candidate.startupPage),
    logRetentionDays: Number.isFinite(retention)
      ? Math.min(Math.max(Math.round(retention), 1), 365)
      : fallback.logRetentionDays
  }
}

export async function readSettings(): Promise<AppSettings> {
  try {
    const raw = await readFile(settingsFilePath(), 'utf8')
    const parsed = JSON.parse(raw) as Partial<AppSettings>
    return sanitize(parsed)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      await appendLog({
        level: 'warn',
        scope: 'settings',
        message: '读取设置失败，已回退到默认配置',
        detail: String(error)
      })
    }
    return defaultSettings()
  }
}

export async function writeSettings(input: Partial<AppSettings>): Promise<AppSettings> {
  const settings = sanitize(input)
  const file = settingsFilePath()
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, `${JSON.stringify(settings, null, 2)}\n`, 'utf8')
  await appendLog({
    level: 'success',
    scope: 'settings',
    message: '设置已保存',
    detail: JSON.stringify({
      defaultTransport: settings.defaultTransport,
      autoDiagnose: settings.autoDiagnose,
      startupPage: settings.startupPage,
      logRetentionDays: settings.logRetentionDays
    })
  })
  return settings
}
