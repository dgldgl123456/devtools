import { reactive } from 'vue'
import {
  DEFAULT_SETTINGS,
  type AdbScanResult,
  type AppInfo,
  type AppSettings,
  type EnvironmentReport,
  type LogEntry,
  type PageId,
  type ReportRecord,
  type SaveReportPayload
} from '@shared/types'
import { fileTimestamp } from '../utils/format'

interface EnvState {
  loading: boolean
  data: EnvironmentReport | null
  error: string | null
}

interface DevicesState {
  loading: boolean
  data: AdbScanResult | null
  error: string | null
}

export const store = reactive({
  booting: true,
  appInfo: null as AppInfo | null,
  settings: { ...DEFAULT_SETTINGS } as AppSettings,
  activePage: 'dashboard' as PageId,
  env: { loading: false, data: null, error: null } as EnvState,
  devices: { loading: false, data: null, error: null } as DevicesState,
  logs: [] as LogEntry[],
  logsLoading: false,
  logsError: null as string | null,
  reports: [] as ReportRecord[],
  reportsLoading: false,
  reportsError: null as string | null
})

let envRequest: Promise<EnvironmentReport> | null = null

/**
 * Electron's IPC bridge uses structured clone, which cannot serialise Vue 3
 * reactive Proxy objects. Convert payloads to plain JSON-compatible values
 * before handing them to the main process.
 */
function toPlain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export function toErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '未知错误')
  return raw
    .replace(/^Error invoking remote method '[^']+':\s*/i, '')
    .replace(/^Error:\s*/i, '')
    .trim()
}

export function goTo(page: PageId): void {
  store.activePage = page
}

export async function loadInitialData(): Promise<void> {
  try {
    const [info, settings] = await Promise.all([
      window.toolchain.appInfo(),
      window.toolchain.readSettings()
    ])
    store.appInfo = info
    store.settings = { ...settings }
    store.activePage = settings.startupPage
  } catch (error) {
    store.env.error = toErrorMessage(error)
  } finally {
    store.booting = false
  }

  void refreshLogs(120)
  void refreshReports()
  if (store.settings.autoDiagnose) {
    void refreshEnvironment(true).catch(() => undefined)
  }
}

export async function refreshEnvironment(force = false): Promise<EnvironmentReport | null> {
  if (envRequest) return envRequest
  if (!force && store.env.data) return store.env.data

  store.env.loading = true
  store.env.error = null
  envRequest = window.toolchain
    .probeEnvironment()
    .then((report) => {
      store.env.data = report
      return report
    })
    .catch((error) => {
      store.env.error = toErrorMessage(error)
      throw error
    })
    .finally(() => {
      store.env.loading = false
      envRequest = null
    })

  return envRequest
}

export async function refreshLogs(limit = 200): Promise<void> {
  store.logsLoading = true
  store.logsError = null
  try {
    store.logs = await window.toolchain.listLogs(limit)
  } catch (error) {
    store.logsError = toErrorMessage(error)
  } finally {
    store.logsLoading = false
  }
}

export async function refreshReports(): Promise<void> {
  store.reportsLoading = true
  store.reportsError = null
  try {
    store.reports = await window.toolchain.listReports()
  } catch (error) {
    store.reportsError = toErrorMessage(error)
  } finally {
    store.reportsLoading = false
  }
}

export async function refreshDevices(): Promise<AdbScanResult> {
  store.devices.loading = true
  store.devices.error = null
  try {
    const result = await window.toolchain.scanAdb()
    store.devices.data = result
    if (result.error) store.devices.error = result.error
    return result
  } catch (error) {
    store.devices.error = toErrorMessage(error)
    throw error
  } finally {
    store.devices.loading = false
  }
}

export async function saveEnvironmentReport(
  report: EnvironmentReport | null = store.env.data
): Promise<ReportRecord> {
  if (!report) throw new Error('请先完成环境诊断')
  const payload: SaveReportPayload = {
    name: `环境诊断报告 · ${fileTimestamp()}`,
    kind: 'environment',
    summary: `必装 ${report.requiredReady}/${report.requiredTotal} · 可选 ${report.optionalReady}/${report.optionalTotal} · 健康度 ${report.score}%`,
    data: {
      generatedBy: 'RoboParty 工具链助手',
      version: store.appInfo?.version ?? '',
      report
    }
  }
  const record = await window.toolchain.saveReport(toPlain(payload))
  await Promise.all([refreshReports(), refreshLogs(120)])
  return record
}

export async function saveReportAndRefresh(payload: SaveReportPayload): Promise<ReportRecord> {
  const record = await window.toolchain.saveReport(toPlain(payload))
  await Promise.all([refreshReports(), refreshLogs(120)])
  return record
}

export async function applySettings(settings: AppSettings): Promise<AppSettings> {
  const saved = await window.toolchain.writeSettings(toPlain(settings))
  store.settings = { ...saved }
  if (store.appInfo) {
    store.appInfo = {
      ...store.appInfo,
      paths: { ...store.appInfo.paths, workspace: saved.workspacePath }
    }
  }
  await refreshLogs(200)
  return saved
}
