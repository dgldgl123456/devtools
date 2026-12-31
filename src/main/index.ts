import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, protocol, shell } from 'electron'
import { createHash } from 'node:crypto'
import { createReadStream, existsSync } from 'node:fs'
import { mkdir, stat } from 'node:fs/promises'
import { basename, extname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type {
  AppInfo,
  AppSettings,
  BoardWifiConnectRequest,
  BoardWiredConnectRequest,
  FileFilterOption,
  ImuConfigInfo,
  ModelSessionRequest,
  PickedFile,
  SerialConnectRequest,
  SerialWifiConnectRequest,
  SerialWiredConnectRequest,
  SshModelFetchRequest
} from '../shared/types'
import { connectAdb, disconnectAdb, scanAdbDevices } from './devices'
import { probeEnvironment } from './environment'
import {
  connectImuRobot,
  disconnectImuRobot,
  fetchImuConfig,
  readImuSample,
  readRobotPose,
  runImuDiagnostics,
  startImuDebug,
  startPoseStream,
  stopImuDebug,
  stopPoseStream
} from './imuDebug'
import {
  importKnowledgeDocuments,
  listKnowledgeDocuments,
  readKnowledgeDocument,
  removeKnowledgeDocument
} from './knowledgeBase'
import { appendLog, clearLogs, logsDirectory, logFilePath, readLogs } from './logger'
import {
  handleModelProtocol,
  MODEL_SCHEME,
  readModelFile,
  registerModelSession
} from './models'
import { fetchRobotModel, fetchRobotModelViaSsh } from './robotModel'
import {
  connectBoardWifi,
  connectBoardWired,
  connectSerialConsole,
  connectSerialWifi,
  connectSerialWired,
  getBoardNetworkStatus,
  getSerialNetworkStatus,
  scanBoardWifi,
  scanSerialWifi
} from './network'
import {
  closeAllSerialSessions,
  closeSerialSession,
  listSerialPorts,
  setSerialBackendForTesting
} from './serial'
import { readSettings, settingsFilePath, writeSettings } from './settings'
import { readSshCredentials, saveSshCredentials } from './sshCredentials'
import {
  forgetWirelessAddress,
  listWirelessAddresses,
  saveWirelessAddress
} from './wirelessAddresses'

let mainWindow: BrowserWindow | null = null

const APP_NAME = 'RoboParty 工具链助手'
const isDev = !app.isPackaged

app.setName('RoboParty Toolchain')

// Allows automated UI checks and portable runs to use an isolated data profile.
if (process.env.RP_TOOLCHAIN_USER_DATA) {
  app.setPath('userData', resolve(process.env.RP_TOOLCHAIN_USER_DATA))
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: MODEL_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true
    }
  }
])

function sanitizeFilters(filters: unknown): FileFilterOption[] | undefined {
  if (!Array.isArray(filters)) return undefined
  const sanitized = filters
    .filter((filter): filter is FileFilterOption => {
      return (
        !!filter &&
        typeof filter === 'object' &&
        typeof (filter as FileFilterOption).name === 'string'
      )
    })
    .map((filter) => ({
      name: filter.name.slice(0, 60),
      extensions: Array.isArray(filter.extensions)
        ? filter.extensions
            .map((extension) => String(extension).replace(/^\./, '').trim())
            .filter(Boolean)
            .slice(0, 12)
        : []
    }))
    .filter((filter) => filter.extensions.length > 0)
  return sanitized.length ? sanitized : undefined
}

function hashFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(filePath)
    stream.on('error', reject)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('end', () => resolve(hash.digest('hex')))
  })
}

function externalUrlIsSafe(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

const KNOWLEDGE_IMPORT_FILTERS: FileFilterOption[] = [
  {
    name: '协议文档',
    extensions: [
      'pdf',
      'docx',
      'doc',
      'xlsx',
      'xls',
      'pptx',
      'ppt',
      'md',
      'txt',
      'csv',
      'json',
      'yaml',
      'yml',
      'xml',
      'png',
      'jpg',
      'jpeg'
    ]
  },
  { name: '所有文件', extensions: ['*'] }
]

function registerIpcHandlers(): void {
  ipcMain.handle('app:info', async (): Promise<AppInfo> => {
    const settings = await readSettings()
    return {
      name: APP_NAME,
      version: app.getVersion(),
      isPackaged: app.isPackaged,
      platform: process.platform,
      arch: process.arch,
      versions: {
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        node: process.versions.node,
        v8: process.versions.v8
      },
      paths: {
        userData: app.getPath('userData'),
        logs: logsDirectory(),
        settings: settingsFilePath(),
        workspace: settings.workspacePath
      },
      appPath: app.getAppPath()
    }
  })

  ipcMain.handle('env:probe', async () => {
    try {
      const report = await probeEnvironment()
      const missing = report.tools
        .filter((tool) => tool.required && tool.status !== 'ready')
        .map((tool) => tool.name)
      await appendLog({
        level: missing.length ? 'warn' : 'success',
        scope: 'env',
        message: `环境诊断完成：必装 ${report.requiredReady}/${report.requiredTotal}，可选 ${report.optionalReady}/${report.optionalTotal}`,
        detail: missing.length
          ? `待处理：${missing.join('、')}`
          : `核心工具链已就绪，健康度 ${report.score}%`
      })
      return report
    } catch (error) {
      await appendLog({
        level: 'error',
        scope: 'env',
        message: '环境诊断执行失败',
        detail: String(error)
      })
      throw error
    }
  })

  ipcMain.handle('devices:scan-adb', async () => {
    const result = await scanAdbDevices()
    if (!result.available) {
      await appendLog({
        level: 'warn',
        scope: 'adb',
        message: 'ADB 扫描未执行：未找到 adb',
        detail: result.error || ''
      })
    } else if (result.error) {
      await appendLog({
        level: 'error',
        scope: 'adb',
        message: 'ADB 设备扫描失败',
        detail: result.error
      })
    } else {
      await appendLog({
        level: 'info',
        scope: 'adb',
        message: `ADB 扫描完成：发现 ${result.devices.length} 台设备`,
        detail: result.devices.map((device) => `${device.serial} (${device.state})`).join('、')
      })
    }
    return result
  })

  ipcMain.handle('devices:connect-adb', async (_event, address: string) => {
    const result = await connectAdb(address)
    await appendLog({
      level: result.ok ? 'success' : 'warn',
      scope: 'adb',
      message: result.ok ? 'ADB 网络连接成功' : 'ADB 网络连接失败',
      detail: result.message
    })
    return result
  })

  ipcMain.handle('devices:addresses-list', async () => listWirelessAddresses())

  ipcMain.handle('devices:addresses-save', async (_event, address: string) =>
    saveWirelessAddress(address)
  )

  ipcMain.handle('devices:addresses-forget', async (_event, address: string) =>
    forgetWirelessAddress(address)
  )

  ipcMain.handle('devices:disconnect-adb', async (_event, address?: string) => {
    const result = await disconnectAdb(address)
    await appendLog({
      level: result.ok ? 'info' : 'warn',
      scope: 'adb',
      message: result.ok ? 'ADB 连接已断开' : 'ADB 断开失败',
      detail: result.message
    })
    return result
  })

  ipcMain.handle('network:status', async (_event, serial: string) => {
    return getBoardNetworkStatus(serial)
  })

  ipcMain.handle('network:scan-wifi', async (_event, serial: string, interfaceName?: string) => {
    return scanBoardWifi(serial, interfaceName)
  })

  ipcMain.handle('network:connect-wired', async (_event, request: BoardWiredConnectRequest) => {
    return connectBoardWired(request)
  })

  ipcMain.handle('network:connect-wifi', async (_event, request: BoardWifiConnectRequest) => {
    return connectBoardWifi(request)
  })

  ipcMain.handle('network:serial-ports', async () => {
    return listSerialPorts()
  })

  ipcMain.handle('network:serial-open', async (_event, request: SerialConnectRequest) => {
    return connectSerialConsole(request)
  })

  ipcMain.handle('network:serial-close', async (_event, sessionId: string) => {
    await closeSerialSession(sessionId)
  })

  ipcMain.handle('network:serial-status', async (_event, sessionId: string) => {
    return getSerialNetworkStatus(sessionId)
  })

  ipcMain.handle('network:serial-scan-wifi', async (_event, sessionId: string, interfaceName?: string) => {
    return scanSerialWifi(sessionId, interfaceName)
  })

  ipcMain.handle('network:serial-connect-wired', async (_event, request: SerialWiredConnectRequest) => {
    return connectSerialWired(request)
  })

  ipcMain.handle('network:serial-connect-wifi', async (_event, request: SerialWifiConnectRequest) => {
    return connectSerialWifi(request)
  })

  ipcMain.handle('dialog:pick-file', async (_event, filters?: unknown): Promise<PickedFile | null> => {
    const owner = BrowserWindow.getFocusedWindow() ?? mainWindow
    if (!owner) return null
    const result = await dialog.showOpenDialog(owner, {
      title: '选择文件',
      properties: ['openFile'],
      filters: sanitizeFilters(filters)
    })
    if (result.canceled || !result.filePaths[0]) return null
    const filePath = result.filePaths[0]
    const info = await stat(filePath)
    const name = basename(filePath)
    return {
      path: filePath,
      name,
      extension: extname(name).replace(/^\./, '').toLowerCase(),
      size: info.size,
      modifiedAt: info.mtime.toISOString()
    }
  })

  ipcMain.handle('dialog:pick-directory', async (): Promise<string | null> => {
    const owner = BrowserWindow.getFocusedWindow() ?? mainWindow
    if (!owner) return null
    const result = await dialog.showOpenDialog(owner, {
      title: '选择目录',
      properties: ['openDirectory', 'createDirectory']
    })
    if (result.canceled || !result.filePaths[0]) return null
    return result.filePaths[0]
  })

  ipcMain.handle('file:hash', async (_event, filePath: string): Promise<string> => {
    if (typeof filePath !== 'string' || !filePath) throw new Error('文件路径为空')
    const digest = await hashFileSha256(filePath)
    await appendLog({
      level: 'info',
      scope: 'file',
      message: '文件 SHA-256 计算完成',
      detail: `${basename(filePath)} · ${digest}`
    })
    return digest
  })

  ipcMain.handle('model:read-file', async (_event, filePath: string) => {
    return readModelFile(filePath)
  })

  ipcMain.handle('model:fetch-robot', async (_event, serial?: string) => {
    try {
      return await fetchRobotModel(typeof serial === 'string' ? serial : undefined)
    } catch (error) {
      await appendLog({
        level: 'warn',
        scope: 'model3d',
        message: '从机器人读取模型失败',
        detail: String(error)
      })
      throw error
    }
  })

  ipcMain.handle('model:fetch-robot-ssh', async (_event, request: SshModelFetchRequest) => {
    try {
      const result = await fetchRobotModelViaSsh(request)
      await saveSshCredentials({
        username: String(request?.username ?? ''),
        password: String(request?.password ?? ''),
        rememberPassword: !!request?.rememberPassword
      })
      try {
        await saveWirelessAddress(request.address)
      } catch {
        // 记录 IP 历史失败不应影响已经成功的模型读取
      }
      return result
    } catch (error) {
      await appendLog({
        level: 'warn',
        scope: 'ssh',
        message: '通过 SSH 读取机器人模型失败',
        detail: String(error)
      })
      throw error
    }
  })

  ipcMain.handle('ssh:credentials-get', async () => readSshCredentials())

  ipcMain.handle('imu:connect', async (_event, request: SshModelFetchRequest) => {
    try {
      const info = await connectImuRobot(request)
      await saveSshCredentials({
        username: String(request?.username ?? ''),
        password: String(request?.password ?? ''),
        rememberPassword: !!request?.rememberPassword
      })
      try {
        await saveWirelessAddress(request.address)
      } catch {
        // 记录 IP 历史失败不应影响已经建立的连接
      }
      return info
    } catch (error) {
      await appendLog({
        level: 'warn',
        scope: 'imu',
        message: '连接机器人失败',
        detail: String(error)
      })
      throw error
    }
  })

  ipcMain.handle('imu:config', async () => fetchImuConfig())

  ipcMain.handle('imu:start', async (_event, config: ImuConfigInfo) => {
    try {
      await startImuDebug(config)
    } catch (error) {
      await appendLog({
        level: 'warn',
        scope: 'imu',
        message: '启动 IMU 读取失败',
        detail: String(error)
      })
      throw error
    }
  })

  ipcMain.handle('imu:read', async () => readImuSample())

  ipcMain.handle('imu:diagnose', async () => runImuDiagnostics())

  ipcMain.handle('imu:stop', async () => {
    await stopImuDebug()
  })

  ipcMain.handle('imu:disconnect', async () => {
    await disconnectImuRobot()
  })

  ipcMain.handle('pose:start', async (_event, request: SshModelFetchRequest) => {
    await startPoseStream(request)
  })

  ipcMain.handle('pose:read', async () => readRobotPose())

  ipcMain.handle('pose:stop', async () => {
    await stopPoseStream()
  })

  ipcMain.handle('kb:list', async () => listKnowledgeDocuments())

  ipcMain.handle('kb:import', async (_event, category: unknown) => {
    if (category !== 'motor' && category !== 'imu') throw new Error('知识库分类无效')
    const owner = BrowserWindow.getFocusedWindow() ?? mainWindow
    if (!owner) return { canceled: true, imported: [], skipped: [] }

    const result = await dialog.showOpenDialog(owner, {
      title: category === 'motor' ? '导入电机协议文档' : '导入 IMU 协议文档',
      properties: ['openFile', 'multiSelections'],
      filters: KNOWLEDGE_IMPORT_FILTERS
    })
    if (result.canceled || !result.filePaths.length) {
      return { canceled: true, imported: [], skipped: [] }
    }

    const imported = await importKnowledgeDocuments(category, result.filePaths)
    await appendLog({
      level: imported.skipped.length ? 'warn' : 'success',
      scope: 'kb',
      message: `知识库导入完成：成功 ${imported.imported.length} 个，跳过 ${imported.skipped.length} 个`,
      detail: [
        ...imported.imported.map((document) => `${document.name}（${document.size} 字节）`),
        ...imported.skipped.map((file) => `${file.name}：${file.reason}`)
      ].join('；')
    })
    return imported
  })

  ipcMain.handle('kb:read', async (_event, id: unknown) => readKnowledgeDocument(id))

  ipcMain.handle('kb:remove', async (_event, id: unknown) => {
    const existing = (await listKnowledgeDocuments()).find((document) => document.id === id)
    const documents = await removeKnowledgeDocument(id)
    await appendLog({
      level: 'info',
      scope: 'kb',
      message: '知识库文档已删除',
      detail: existing ? existing.name : String(id)
    })
    return documents
  })

  ipcMain.handle('model:create-session', async (_event, request: ModelSessionRequest) => {
    try {
      const session = await registerModelSession(request)
      const resolved = session.assets.filter((asset) => asset.url).length
      await appendLog({
        level: session.assets.some((asset) => !asset.url) ? 'warn' : 'success',
        scope: 'model3d',
        message: `真机调试模型资源已注册：${resolved}/${session.assets.length} 个可读取资源`,
        detail: session.warnings.length
          ? session.warnings.slice(0, 6).join('；')
          : 'URDF 与本地资源已交由渲染端加载'
      })
      return session
    } catch (error) {
      await appendLog({
        level: 'error',
        scope: 'model3d',
        message: '真机调试模型资源注册失败',
        detail: String(error)
      })
      throw error
    }
  })

  ipcMain.handle('settings:read', async (): Promise<AppSettings> => {
    return readSettings()
  })

  ipcMain.handle('settings:write', async (_event, settings: AppSettings): Promise<AppSettings> => {
    return writeSettings(settings)
  })

  ipcMain.handle('logs:list', async (_event, limit?: number) => {
    const settings = await readSettings()
    return readLogs(limit, settings.logRetentionDays)
  })

  ipcMain.handle('logs:clear', async () => {
    await clearLogs()
    await appendLog({
      level: 'info',
      scope: 'logs',
      message: '操作日志已清空'
    })
  })

  ipcMain.handle('shell:open-external', async (_event, url: string) => {
    if (typeof url !== 'string' || !externalUrlIsSafe(url)) {
      throw new Error('已阻止不安全的链接')
    }
    await shell.openExternal(url)
  })

  ipcMain.handle('shell:open-path', async (_event, target: string) => {
    if (typeof target !== 'string' || !target.trim()) return '路径为空'
    if (!existsSync(target)) return '路径不存在'
    return shell.openPath(target)
  })

  ipcMain.handle('clipboard:write', async (_event, text: string) => {
    clipboard.writeText(String(text ?? ''))
  })
}

function createWindow(): void {
  const iconPath = join(__dirname, '../../resources/icon.png')
  const rendererUrl = process.env['ELECTRON_RENDERER_URL']

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1180,
    minHeight: 720,
    show: false,
    center: true,
    title: APP_NAME,
    backgroundColor: '#F5F7FC',
    autoHideMenuBar: true,
    icon: existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.on('closed', () => {
    mainWindow = null
    void closeAllSerialSessions()
    void disconnectImuRobot()
    void stopPoseStream()
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (externalUrlIsSafe(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url === mainWindow?.webContents.getURL()) return
    if (rendererUrl && url.startsWith(rendererUrl)) return
    event.preventDefault()
  })

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return
    if (input.key === 'F12') {
      mainWindow?.webContents.toggleDevTools()
      event.preventDefault()
    }
    if (isDev && input.key === 'F5') {
      mainWindow?.webContents.reload()
      event.preventDefault()
    }
  })

  if (isDev && rendererUrl) {
    void mainWindow.loadURL(rendererUrl)
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

const hasSingleInstanceLock = app.requestSingleInstanceLock()

if (!hasSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  })

  app.whenReady().then(async () => {
    // 开发版用单独的 AppUserModelID：与已安装版共用时，Windows 会沿用已安装版快捷方式的图标和分组。
    app.setAppUserModelId(isDev ? 'com.roboparty.toolchain.dev' : 'com.roboparty.toolchain')
    Menu.setApplicationMenu(null)
    protocol.handle(MODEL_SCHEME, handleModelProtocol)
    await mkdir(logsDirectory(), { recursive: true }).catch(() => undefined)
    if (isDev && process.env.RP_TOOLCHAIN_SERIAL_BACKEND) {
      try {
        const module = await import(
          pathToFileURL(resolve(process.env.RP_TOOLCHAIN_SERIAL_BACKEND)).href
        )
        const factory =
          module.createSerialBackend ??
          module.default?.createSerialBackend ??
          module.default ??
          null
        setSerialBackendForTesting(typeof factory === 'function' ? factory() : factory)
      } catch (error) {
        await appendLog({
          level: 'error',
          scope: 'serial',
          message: '串口测试后端加载失败',
          detail: String(error)
        })
      }
    }
    registerIpcHandlers()
    createWindow()
    await appendLog({
      level: 'info',
      scope: 'app',
      message: `${APP_NAME} 启动`,
      detail: `v${app.getVersion()} · Electron ${process.versions.electron} · ${process.platform}-${process.arch}`
    })

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('before-quit', () => {
    void closeAllSerialSessions()
    void disconnectImuRobot()
    void stopPoseStream()
  })
}
