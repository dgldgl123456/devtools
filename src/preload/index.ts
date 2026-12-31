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
  ImuConfigInfo,
  ImuDebugSnapshot,
  ImuDiagnosis,
  ImuRobotInfo,
  KnowledgeCategory,
  KnowledgeDocument,
  KnowledgeImportResult,
  KnowledgePreview,
  LogEntry,
  ModelFilePayload,
  ModelSessionInfo,
  ModelSessionRequest,
  PickedFile,
  RobotPoseSnapshot,
  RobotModelFetchResult,
  SerialConnectRequest,
  SerialWiredConnectRequest,
  SerialWifiConnectRequest,
  SshCredentialState,
  SshModelFetchRequest,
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
  fetchRobotModel: (serial?: string): Promise<RobotModelFetchResult> =>
    ipcRenderer.invoke('model:fetch-robot', serial),
  fetchRobotModelViaSsh: (request: SshModelFetchRequest): Promise<RobotModelFetchResult> =>
    ipcRenderer.invoke('model:fetch-robot-ssh', request),
  getSshCredentials: (): Promise<SshCredentialState> => ipcRenderer.invoke('ssh:credentials-get'),
  connectImuRobot: (request: SshModelFetchRequest): Promise<ImuRobotInfo> =>
    ipcRenderer.invoke('imu:connect', request),
  fetchImuConfig: (): Promise<ImuConfigInfo> => ipcRenderer.invoke('imu:config'),
  startImuDebug: (config: ImuConfigInfo): Promise<void> =>
    ipcRenderer.invoke('imu:start', config),
  readImuSample: (): Promise<ImuDebugSnapshot> => ipcRenderer.invoke('imu:read'),
  runImuDiagnostics: (): Promise<ImuDiagnosis> => ipcRenderer.invoke('imu:diagnose'),
  stopImuDebug: (): Promise<void> => ipcRenderer.invoke('imu:stop'),
  disconnectImuRobot: (): Promise<void> => ipcRenderer.invoke('imu:disconnect'),
  startPoseStream: (request: SshModelFetchRequest): Promise<void> =>
    ipcRenderer.invoke('pose:start', request),
  readRobotPose: (): Promise<RobotPoseSnapshot> => ipcRenderer.invoke('pose:read'),
  stopPoseStream: (): Promise<void> => ipcRenderer.invoke('pose:stop'),
  listKnowledgeDocuments: (): Promise<KnowledgeDocument[]> => ipcRenderer.invoke('kb:list'),
  importKnowledgeDocuments: (category: KnowledgeCategory): Promise<KnowledgeImportResult> =>
    ipcRenderer.invoke('kb:import', category),
  readKnowledgeDocument: (id: string): Promise<KnowledgePreview> =>
    ipcRenderer.invoke('kb:read', id),
  removeKnowledgeDocument: (id: string): Promise<KnowledgeDocument[]> =>
    ipcRenderer.invoke('kb:remove', id),
  readSettings: (): Promise<AppSettings> => ipcRenderer.invoke('settings:read'),
  writeSettings: (settings: AppSettings): Promise<AppSettings> =>
    ipcRenderer.invoke('settings:write', settings),
  listLogs: (limit?: number): Promise<LogEntry[]> => ipcRenderer.invoke('logs:list', limit),
  clearLogs: (): Promise<void> => ipcRenderer.invoke('logs:clear'),
  openExternal: (url: string): Promise<void> => ipcRenderer.invoke('shell:open-external', url),
  openPath: (target: string): Promise<string> => ipcRenderer.invoke('shell:open-path', target),
  copyText: (text: string): Promise<void> => ipcRenderer.invoke('clipboard:write', text)
}

contextBridge.exposeInMainWorld('toolchain', api)
