/**
 * Types shared by the Electron main process, the preload bridge and the
 * renderer. Keep this file free of Node/DOM imports so it can be consumed by
 * every process in the app.
 */

export type PageId =
  | 'dashboard'
  | 'env'
  | 'toolbox'
  | 'devices'
  | 'network'
  | 'model3d'
  | 'reports'
  | 'logs'
  | 'settings'
  | 'about'

export type TransportId = 'adb' | 'serial' | 'can'

export type ToolId =
  | 'node'
  | 'npm'
  | 'git'
  | 'adb'
  | 'python'
  | 'dotnet'
  | 'pnpm'
  | 'code'

export type ToolStatus = 'ready' | 'missing' | 'error'

export interface ToolInfo {
  id: ToolId
  name: string
  command: string
  required: boolean
  purpose: string
  installHint: string
  installUrl: string
  status: ToolStatus
  version: string | null
  path: string | null
  durationMs: number
  error: string | null
}

export interface SystemInfo {
  osName: string
  release: string
  platform: string
  arch: string
  hostname: string
  cpuModel: string
  cpuCount: number
  totalMemoryGb: number
  freeMemoryGb: number
  homeDir: string
}

export interface EnvironmentReport {
  checkedAt: string
  system: SystemInfo
  tools: ToolInfo[]
  score: number
  readyCount: number
  totalCount: number
  requiredReady: number
  requiredTotal: number
  optionalReady: number
  optionalTotal: number
}

export interface AdbDevice {
  serial: string
  state: string
  model: string | null
  product: string | null
  transport: string | null
  description: string
}

export interface AdbScanResult {
  available: boolean
  checkedAt: string
  devices: AdbDevice[]
  adbPath: string | null
  error: string | null
}

export interface AdbActionResult {
  ok: boolean
  message: string
  checkedAt: string
}

export interface WirelessAddressRecord {
  /** Normalized address, e.g. 192.168.1.20:5555 */
  address: string
  /** First time this address was recorded (ISO 8601). Never overwritten. */
  firstRecordedAt: string
  /** Last successful connect, online scan observation or manual save (ISO 8601). */
  lastSeenAt: string
}

export type BoardNetworkPrivilege = 'root' | 'sudo' | 'none' | 'unknown'
export type BoardNetworkInterfaceType = 'ethernet' | 'wifi' | 'other'

export interface BoardNetworkInterface {
  name: string
  type: BoardNetworkInterfaceType
  state: string
  connection: string | null
  ipv4: string | null
  gateway: string | null
  connected: boolean
}

export interface BoardNetworkStatus {
  serial: string
  checkedAt: string
  os: string | null
  hostname: string | null
  nmcliVersion: string | null
  nmcliAvailable: boolean
  nmcliRunning: boolean | null
  privilege: BoardNetworkPrivilege
  ipAvailable: boolean
  wifiEnabled: boolean | null
  interfaces: BoardNetworkInterface[]
  warnings: string[]
  error: string | null
}

export interface BoardWifiNetwork {
  ssid: string
  signal: number
  security: string
  inUse: boolean
  requiresPassword: boolean
  connectionSupported: boolean
  unsupportedReason: string | null
}

export interface BoardWifiScanResult {
  serial: string
  checkedAt: string
  networks: BoardWifiNetwork[]
  wifiEnabled: boolean | null
  warnings: string[]
  error: string | null
}

export interface BoardWiredConnectRequest {
  serial: string
  interfaceName?: string
}

export interface BoardWifiConnectRequest {
  serial: string
  interfaceName?: string
  ssid: string
  password: string
  hidden: boolean
}

export interface BoardNetworkApplyResult {
  ok: boolean
  message: string
  checkedAt: string
  serial: string
  interfaceName: string | null
  ipv4: string | null
  gateway: string | null
  status: BoardNetworkStatus | null
}

export interface SerialPortDescriptor {
  path: string
  friendlyName: string | null
  manufacturer: string | null
  serialNumber: string | null
  pnpId: string | null
  vendorId: string | null
  productId: string | null
}

export const SERIAL_BAUD_OPTIONS: number[] = [
  115200, 921600, 460800, 230400, 1500000, 57600, 38400, 19200, 9600
]

export const SERIAL_DEFAULT_BAUD = 115200

export interface SerialConnectRequest {
  path: string
  baudRate: number
  autoBaud: boolean
  username: string
  password: string
  passwordless: boolean
}

export interface SerialSessionSummary {
  sessionId: string
  path: string
  baudRate: number
  username: string
  passwordless: boolean
  connectedAt: string
}

export interface SerialConnectResult {
  ok: boolean
  message: string
  session: SerialSessionSummary | null
  status: BoardNetworkStatus | null
}

export interface SerialWiredConnectRequest {
  sessionId: string
  interfaceName?: string
}

export interface SerialWifiConnectRequest {
  sessionId: string
  interfaceName?: string
  ssid: string
  password: string
  hidden: boolean
}

export interface PickedFile {
  path: string
  name: string
  extension: string
  size: number
  modifiedAt: string
}

export interface FileFilterOption {
  name: string
  extensions: string[]
}

export type LogLevel = 'info' | 'success' | 'warn' | 'error'

export interface LogEntry {
  time: string
  level: LogLevel
  scope: string
  message: string
  detail?: string
}

export type ReportKind = 'environment' | 'firmware-plan'

export interface ReportRecord {
  id: string
  name: string
  kind: ReportKind
  summary: string
  createdAt: string
  size: number
  fileName: string
  filePath: string
}

export interface SaveReportPayload {
  name: string
  kind: ReportKind
  summary?: string
  data: unknown
}

export interface ReportDocument {
  format: 'roboparty-toolchain-report'
  formatVersion: 1
  id: string
  name: string
  kind: ReportKind
  summary: string
  createdAt: string
  data: unknown
}

export interface AppSettings {
  workspacePath: string
  defaultTransport: TransportId
  autoDiagnose: boolean
  startupPage: PageId
  logRetentionDays: number
  boardWirelessIp: string
  boardAdbPort: number
}

export const DEFAULT_SETTINGS: AppSettings = {
  workspacePath: '',
  defaultTransport: 'adb',
  autoDiagnose: true,
  startupPage: 'dashboard',
  logRetentionDays: 14,
  boardWirelessIp: '',
  boardAdbPort: 5555
}

export const PAGE_IDS: PageId[] = [
  'dashboard',
  'env',
  'toolbox',
  'devices',
  'network',
  'model3d',
  'reports',
  'logs',
  'settings',
  'about'
]

export interface VersionInfo {
  electron: string
  chrome: string
  node: string
  v8: string
}

export interface AppPaths {
  userData: string
  logs: string
  reports: string
  settings: string
  workspace: string
}

export interface AppInfo {
  name: string
  version: string
  isPackaged: boolean
  platform: string
  arch: string
  versions: VersionInfo
  paths: AppPaths
  appPath: string
}

export interface ModelFilePayload {
  path: string
  name: string
  size: number
  text: string
}

export interface ModelSessionRequest {
  urdfPath: string
  assetFilenames: string[]
}

export interface ModelAssetBinding {
  filename: string
  exists: boolean
  url: string | null
  warning: string | null
}

export interface ModelSessionInfo {
  sessionId: string
  assets: ModelAssetBinding[]
  warnings: string[]
}

/**
 * The complete surface exposed on `window.toolchain` by the preload script.
 */
export interface ToolchainApi {
  appInfo(): Promise<AppInfo>
  probeEnvironment(): Promise<EnvironmentReport>
  scanAdb(): Promise<AdbScanResult>
  connectAdb(address: string): Promise<AdbActionResult>
  disconnectAdb(address?: string): Promise<AdbActionResult>
  listWirelessAddresses(): Promise<WirelessAddressRecord[]>
  saveWirelessAddress(address: string): Promise<WirelessAddressRecord[]>
  forgetWirelessAddress(address: string): Promise<WirelessAddressRecord[]>
  getBoardNetworkStatus(serial: string): Promise<BoardNetworkStatus>
  scanBoardWifi(serial: string, interfaceName?: string): Promise<BoardWifiScanResult>
  connectBoardWired(request: BoardWiredConnectRequest): Promise<BoardNetworkApplyResult>
  connectBoardWifi(request: BoardWifiConnectRequest): Promise<BoardNetworkApplyResult>
  listSerialPorts(): Promise<SerialPortDescriptor[]>
  connectSerialConsole(request: SerialConnectRequest): Promise<SerialConnectResult>
  closeSerialConsole(sessionId: string): Promise<void>
  getSerialNetworkStatus(sessionId: string): Promise<BoardNetworkStatus>
  scanSerialWifi(sessionId: string, interfaceName?: string): Promise<BoardWifiScanResult>
  connectSerialWired(request: SerialWiredConnectRequest): Promise<BoardNetworkApplyResult>
  connectSerialWifi(request: SerialWifiConnectRequest): Promise<BoardNetworkApplyResult>
  pickFile(filters?: FileFilterOption[]): Promise<PickedFile | null>
  pickDirectory(): Promise<string | null>
  hashFile(filePath: string): Promise<string>
  readModelFile(filePath: string): Promise<ModelFilePayload>
  createModelSession(request: ModelSessionRequest): Promise<ModelSessionInfo>
  readSettings(): Promise<AppSettings>
  writeSettings(settings: AppSettings): Promise<AppSettings>
  listLogs(limit?: number): Promise<LogEntry[]>
  clearLogs(): Promise<void>
  listReports(): Promise<ReportRecord[]>
  readReport(filePath: string): Promise<ReportDocument>
  saveReport(payload: SaveReportPayload): Promise<ReportRecord>
  openReport(filePath: string): Promise<void>
  revealReport(filePath: string): Promise<void>
  deleteReport(filePath: string): Promise<void>
  openExternal(url: string): Promise<void>
  openPath(target: string): Promise<string>
  copyText(text: string): Promise<void>
}
