/**
 * Types shared by the Electron main process, the preload bridge and the
 * renderer. Keep this file free of Node/DOM imports so it can be consumed by
 * every process in the app.
 */

export type PageId =
  | 'env'
  | 'network'
  | 'model3d'
  | 'imu'
  | 'kb'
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
  startupPage: 'env',
  logRetentionDays: 14,
  boardWirelessIp: '',
  boardAdbPort: 5555
}

export const PAGE_IDS: PageId[] = [
  'env',
  'network',
  'model3d',
  'imu',
  'kb',
  'logs',
  'settings',
  'about'
]

export type KnowledgeCategory = 'motor' | 'imu'

export const KNOWLEDGE_CATEGORIES: KnowledgeCategory[] = ['motor', 'imu']

/**
 * How a stored document can be shown inside the app. `none` means the file is
 * kept safely but has no in-app viewer.
 */
export type KnowledgePreviewKind = 'pdf' | 'image' | 'text' | 'docx' | 'none'

export interface KnowledgeDocument {
  id: string
  category: KnowledgeCategory
  /** Original file name, shown as the document title. */
  name: string
  /** Lower-case extension without the leading dot. */
  extension: string
  size: number
  addedAt: string
  previewKind: KnowledgePreviewKind
}

export interface KnowledgeSkippedFile {
  name: string
  reason: string
}

export interface KnowledgeImportResult {
  canceled: boolean
  imported: KnowledgeDocument[]
  skipped: KnowledgeSkippedFile[]
}

export interface KnowledgePreview {
  id: string
  kind: KnowledgePreviewKind
  /** Plain text for `text` and `docx` previews. */
  text: string | null
  /** Base64 file content for `pdf` and `image` previews. */
  base64: string | null
  /** MIME type that goes with `base64`. */
  mimeType: string | null
  /** True when a text preview was cut at the size limit. */
  truncated: boolean
  /** Extra note for the viewer, e.g. why no content is shown. */
  note: string | null
}

export interface VersionInfo {
  electron: string
  chrome: string
  node: string
  v8: string
}

export interface AppPaths {
  userData: string
  logs: string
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

export interface RobotModelFetchResult {
  /** How the model files were read from the robot. */
  transport: 'adb' | 'ssh'
  /** ADB serial, or `username@host:port` for SSH. */
  serial: string
  /** URDF path on the robot, e.g. /opt/roboparty/share/rpo_description/urdf/rpo.urdf */
  remoteUrdf: string
  /** Local cache directory containing the pulled ROS package(s). */
  localRoot: string
  /** Local URDF path ready for readModelFile / createModelSession. */
  urdfPath: string
  /** Number of files copied from the robot into localRoot. */
  fileCount: number
  /** Total URDF candidates found below /opt/roboparty/share. */
  candidates: number
  warnings: string[]
}

export interface SshModelFetchRequest {
  /** SSH endpoint: "host" (port 22 by default) or "host:port". */
  address: string
  username: string
  password: string
  /** When true the password is encrypted with Electron safeStorage on success. */
  rememberPassword: boolean
}

export interface SshCredentialState {
  username: string
  /** Empty when no password is remembered or safeStorage is unavailable. */
  password: string
  rememberPassword: boolean
  encryptionAvailable: boolean
}

export type ImuInterfaceType = 'serial' | 'can' | 'canfd'

export interface ImuConfigInfo {
  /** Robot config file the IMU settings were read from. */
  configPath: string
  /** IMU model as named in the robot config, e.g. `FSS`. */
  imuType: string
  /** Transport the IMU is wired to on the robot. */
  interfaceType: ImuInterfaceType
  /** Serial device path or SocketCAN interface name on the robot. */
  interfaceName: string
  /** Serial baud rate; 0 on CAN / CAN FD. */
  baudrate: number
  /** CAN node ID. */
  imuId: number
  /** IMU-to-body mounting rotation from the robot config; empty when not configured. */
  extrinsicR: number[]
  /** Arbitration bit rate read from the CAN interface; 0 for serial. */
  bitrate: number
  /** Data bit rate read from the CAN FD interface; 0 when not CAN FD. */
  dataBitrate: number
}

export interface ImuRobotInfo {
  /** `username@host:port` of the connected robot. */
  serial: string
  /** Whether the board-side `imu_py` module can be imported. */
  imuPy: boolean
  /** Installed roboparty-imu package version, empty when unknown. */
  packageVersion: string
}

export interface ImuSample {
  /** Quaternion as w, x, y, z. */
  quat: [number, number, number, number]
  /** Angular velocity in rad/s. */
  angVel: [number, number, number]
  /** Linear acceleration in m/s². */
  linAcc: [number, number, number]
}

export interface RobotJointState {
  name: string
  /** Joint position in radians. */
  position: number
  velocity: number
  effort: number
}

export interface RobotAttitude {
  /** Roll, pitch, yaw in degrees, in the robot body frame (x forward, y left, z up). */
  roll: number
  pitch: number
  yaw: number
}

export interface RobotPoseSnapshot {
  /** False once the stream is stopped or the connection is gone. */
  running: boolean
  joints: RobotJointState[]
  /** Body attitude from the IMU; null while no IMU data arrived. */
  attitude: RobotAttitude | null
  /** Why the joint angles are missing. */
  jointError: string | null
  /** Why the IMU part is missing. */
  imuError: string | null
}

export interface ImuDebugSnapshot {
  /** False once the SSH connection is gone. */
  connected: boolean
  /** False once the robot-side reader has stopped. */
  running: boolean
  /** Latest sample in the robot body frame that is still updating; null while no frame arrives. */
  sample: ImuSample | null
  /** Connection details while connected. */
  robot: ImuRobotInfo | null
  /** IMU settings last used for reading. */
  config: ImuConfigInfo | null
  /** Lines the robot-side driver printed to stderr while reading, newest last. */
  warnings: string[]
}

export interface ImuFrameCount {
  /** CAN identifier without the flag bits. */
  id: number
  extended: boolean
  len: number
  count: number
}

/** Facts read from the robot during a diagnosis; nothing here is inferred. */
export interface ImuDiagnosisFacts {
  interfaceType: ImuInterfaceType
  interfaceName: string
  /** Length of the passive listen window in seconds. */
  window: number
  // Serial
  deviceFound?: boolean
  isCharDevice?: boolean
  readable?: boolean
  writable?: boolean
  holders?: string[]
  // CAN / CAN FD
  allInterfaces?: string[]
  interfaceFound?: boolean
  operstate?: string
  state?: string
  fd?: boolean
  bitrate?: number
  dbitrate?: number
  rxPacketsBefore?: number
  rxPacketsAfter?: number
  rxErrors?: number
  rxDropped?: number
  busErrors?: number
  restarted?: number
  frames?: ImuFrameCount[]
  errorFrames?: number
  errorClasses?: string[]
  listenError?: string | null
  others?: Array<{
    name: string
    operstate: string
    rxPacketsBefore: number
    rxPacketsAfter: number
    frames: ImuFrameCount[]
    errorFrames: number
    listenError?: string | null
  }>
}

export interface ImuFinding {
  level: 'error' | 'warning' | 'info'
  title: string
  /** Facts from the robot that this conclusion rests on. */
  evidence: string[]
  suggestion?: string
}

export interface ImuDiagnosis {
  /** Epoch milliseconds when the diagnosis ran. */
  checkedAt: number
  findings: ImuFinding[]
  /** Warnings the robot-side driver printed while reading. */
  driverWarnings: string[]
  facts: ImuDiagnosisFacts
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
  fetchRobotModel(serial?: string): Promise<RobotModelFetchResult>
  fetchRobotModelViaSsh(request: SshModelFetchRequest): Promise<RobotModelFetchResult>
  getSshCredentials(): Promise<SshCredentialState>
  connectImuRobot(request: SshModelFetchRequest): Promise<ImuRobotInfo>
  fetchImuConfig(): Promise<ImuConfigInfo>
  startImuDebug(config: ImuConfigInfo): Promise<void>
  readImuSample(): Promise<ImuDebugSnapshot>
  runImuDiagnostics(): Promise<ImuDiagnosis>
  stopImuDebug(): Promise<void>
  disconnectImuRobot(): Promise<void>
  startPoseStream(request: SshModelFetchRequest): Promise<void>
  readRobotPose(): Promise<RobotPoseSnapshot>
  stopPoseStream(): Promise<void>
  listKnowledgeDocuments(): Promise<KnowledgeDocument[]>
  importKnowledgeDocuments(category: KnowledgeCategory): Promise<KnowledgeImportResult>
  readKnowledgeDocument(id: string): Promise<KnowledgePreview>
  removeKnowledgeDocument(id: string): Promise<KnowledgeDocument[]>
  readSettings(): Promise<AppSettings>
  writeSettings(settings: AppSettings): Promise<AppSettings>
  listLogs(limit?: number): Promise<LogEntry[]>
  clearLogs(): Promise<void>
  openExternal(url: string): Promise<void>
  openPath(target: string): Promise<string>
  copyText(text: string): Promise<void>
}
