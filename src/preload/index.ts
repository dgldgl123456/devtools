import { contextBridge, ipcRenderer } from 'electron'
import type {
  AdbActionResult,
  AdbScanResult,
  AppInfo,
  AppSettings,
  BoardNetworkApplyResult,
  BoardNetworkStatus,
  BoardWifiConnectRequest,
  BoardWifiScanResult,
  BoardWiredConnectRequest,
  EnvironmentReport,
  FileFilterOption,
  LogEntry,
  ModelFilePayload,
  ModelSessionInfo,
  ModelSessionRequest,
  PickedFile,
  ReportDocument,
  ReportRecord,
  SaveReportPayload,
  SerialConnectRequest,
  SerialWiredConnectRequest,
  SerialWifiConnectRequest,
  ToolchainApi,
  WirelessAddressRecord
} from '../shared/types'

const api: ToolchainApi = {
  appInfo: (): Promise<AppInfo> => ipcRenderer.invoke('app:info'),
  probeEnvironment: (): Promise<EnvironmentReport> => ipcRenderer.invoke('env:probe'),
  scanAdb: (): Promise<AdbScanResult> => ipcRenderer.invoke('devices:scan-adb'),
  connectAdb: (address: string): Promise<AdbActionResult> =>
    ipcRenderer.invoke('devices:connect-adb', address),
  disconnectAdb: (address?: string): Promise<AdbActionResult> =>
    ipcRenderer.invoke('devices:disconnect-adb', address),
  listWirelessAddresses: (): Promise<WirelessAddressRecord[]> =>
    ipcRenderer.invoke('devices:addresses-list'),
  saveWirelessAddress: (address: string): Promise<WirelessAddressRecord[]> =>
    ipcRenderer.invoke('devices:addresses-save', address),
  forgetWirelessAddress: (address: string): Promise<WirelessAddressRecord[]> =>
    ipcRenderer.invoke('devices:addresses-forget', address),
  getBoardNetworkStatus: (serial: string): Promise<BoardNetworkStatus> =>
    ipcRenderer.invoke('network:status', serial),
  scanBoardWifi: (serial: string, interfaceName?: string): Promise<BoardWifiScanResult> =>
    ipcRenderer.invoke('network:scan-wifi', serial, interfaceName),
  connectBoardWired: (request: BoardWiredConnectRequest): Promise<BoardNetworkApplyResult> =>
    ipcRenderer.invoke('network:connect-wired', request),
  connectBoardWifi: (request: BoardWifiConnectRequest): Promise<BoardNetworkApplyResult> =>
    ipcRenderer.invoke('network:connect-wifi', request),
  listSerialPorts: () => ipcRenderer.invoke('network:serial-ports'),
  connectSerialConsole: (request: SerialConnectRequest) =>
    ipcRenderer.invoke('network:serial-open', request),
  closeSerialConsole: (sessionId: string): Promise<void> =>
    ipcRenderer.invoke('network:serial-close', sessionId),
  getSerialNetworkStatus: (sessionId: string): Promise<BoardNetworkStatus> =>
    ipcRenderer.invoke('network:serial-status', sessionId),
  scanSerialWifi: (sessionId: string, interfaceName?: string): Promise<BoardWifiScanResult> =>
    ipcRenderer.invoke('network:serial-scan-wifi', sessionId, interfaceName),
  connectSerialWired: (request: SerialWiredConnectRequest): Promise<BoardNetworkApplyResult> =>
    ipcRenderer.invoke('network:serial-connect-wired', request),
  connectSerialWifi: (request: SerialWifiConnectRequest): Promise<BoardNetworkApplyResult> =>
    ipcRenderer.invoke('network:serial-connect-wifi', request),
  pickFile: (filters?: FileFilterOption[]): Promise<PickedFile | null> =>
    ipcRenderer.invoke('dialog:pick-file', filters),
  pickDirectory: (): Promise<string | null> => ipcRenderer.invoke('dialog:pick-directory'),
  hashFile: (filePath: string): Promise<string> => ipcRenderer.invoke('file:hash', filePath),
  readModelFile: (filePath: string): Promise<ModelFilePayload> =>
    ipcRenderer.invoke('model:read-file', filePath),
  createModelSession: (request: ModelSessionRequest): Promise<ModelSessionInfo> =>
    ipcRenderer.invoke('model:create-session', request),
  readSettings: (): Promise<AppSettings> => ipcRenderer.invoke('settings:read'),
  writeSettings: (settings: AppSettings): Promise<AppSettings> =>
    ipcRenderer.invoke('settings:write', settings),
  listLogs: (limit?: number): Promise<LogEntry[]> => ipcRenderer.invoke('logs:list', limit),
  clearLogs: (): Promise<void> => ipcRenderer.invoke('logs:clear'),
  listReports: (): Promise<ReportRecord[]> => ipcRenderer.invoke('reports:list'),
  readReport: (filePath: string): Promise<ReportDocument> =>
    ipcRenderer.invoke('reports:read', filePath),
  saveReport: (payload: SaveReportPayload): Promise<ReportRecord> =>
    ipcRenderer.invoke('reports:save', payload),
  openReport: (filePath: string): Promise<void> => ipcRenderer.invoke('reports:open', filePath),
  revealReport: (filePath: string): Promise<void> => ipcRenderer.invoke('reports:reveal', filePath),
  deleteReport: (filePath: string): Promise<void> => ipcRenderer.invoke('reports:delete', filePath),
  openExternal: (url: string): Promise<void> => ipcRenderer.invoke('shell:open-external', url),
  openPath: (target: string): Promise<string> => ipcRenderer.invoke('shell:open-path', target),
  copyText: (text: string): Promise<void> => ipcRenderer.invoke('clipboard:write', text)
}

contextBridge.exposeInMainWorld('toolchain', api)
