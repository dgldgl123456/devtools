import type {
  AdbDevice,
  BoardNetworkApplyResult,
  BoardNetworkInterface,
  BoardNetworkInterfaceType,
  BoardNetworkPrivilege,
  BoardNetworkStatus,
  BoardWifiConnectRequest,
  BoardWifiNetwork,
  BoardWifiScanResult,
  BoardWiredConnectRequest,
  SerialConnectRequest,
  SerialConnectResult,
  SerialWifiConnectRequest,
  SerialWiredConnectRequest
} from '../shared/types'
import { scanAdbDevices, runAdb, type AdbCommandResult } from './devices'
import { appendLog } from './logger'
import {
  closeSerialSession,
  getSerialSessionSummary,
  openSerialSession,
  serialExec
} from './serial'

const PROBE_MARKERS = {
  nmcli: '__RPNET_NMCLI__',
  version: '__RPNET_VERSION__',
  running: '__RPNET_RUNNING__',
  radio: '__RPNET_RADIO__',
  devices: '__RPNET_DEVICES__',
  uid: '__RPNET_UID__',
  sudo: '__RPNET_SUDO__',
  ip: '__RPNET_IP__',
  route: '__RPNET_ROUTE__',
  ipCommand: '__RPNET_IP_COMMAND__',
  os: '__RPNET_OS__',
  host: '__RPNET_HOST__',
  end: '__RPNET_END__'
} as const

const IP_WAIT_TIMEOUT_MS = 20000

interface UsbTarget {
  adbPath: string
  device: AdbDevice
}

interface NetworkShell {
  kind: 'adb' | 'serial'
  label: string
  exec(script: string, timeoutMs: number): Promise<AdbCommandResult>
}

function nowIso(): string {
  return new Date().toISOString()
}

function cleanOutput(value: string): string {
  return String(value ?? '')
    .replace(/\u001b\[[0-9;]*m/g, '')
    .replace(/\r/g, '')
    .trim()
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function firstLine(value: string): string {
  return (
    cleanOutput(value)
      .split('\n')
      .map((line) => line.trim())
      .find(Boolean) ?? ''
  )
}

function errorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '')
  return raw.replace(/^Error:\s*/i, '').trim() || '网络操作失败'
}

function redactSecrets(text: string, secrets: string[]): string {
  let output = text
  for (const secret of secrets) {
    if (!secret) continue
    output = output.split(secret).join('***')
    const quoted = shellQuote(secret)
    if (quoted !== secret) output = output.split(quoted).join('***')
  }
  return output
}

function splitTerseLine(line: string): string[] {
  const fields: string[] = []
  let current = ''
  let escaped = false
  for (const char of line) {
    if (escaped) {
      current += char
      escaped = false
      continue
    }
    if (char === '\\') {
      escaped = true
      continue
    }
    if (char === ':') {
      fields.push(current)
      current = ''
      continue
    }
    current += char
  }
  if (escaped) current += '\\'
  fields.push(current)
  return fields
}

function parseSections(output: string): Record<string, string> {
  const byMarker = new Map<string, string>(
    Object.entries(PROBE_MARKERS).map(([key, marker]) => [marker, key])
  )
  const sections: Record<string, string[]> = {}
  let current: string | null = null
  for (const line of output.replace(/\r/g, '').split('\n')) {
    const key = byMarker.get(line.trim())
    if (key) {
      current = key
      sections[key] = []
      continue
    }
    if (current) sections[current].push(line)
  }
  return Object.fromEntries(Object.entries(sections).map(([key, lines]) => [key, lines.join('\n')]))
}

function interfaceType(raw: string): BoardNetworkInterfaceType {
  const type = raw.trim().toLowerCase()
  if (type.includes('ethernet')) return 'ethernet'
  if (type.includes('wifi') || type.includes('wireless')) return 'wifi'
  return 'other'
}

function interfaceState(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ') || 'unknown'
}

function parsePrivilege(section: string): BoardNetworkPrivilege {
  const value = firstLine(section).toLowerCase()
  if (value === 'root') return 'root'
  if (value === 'sudo') return 'sudo'
  if (value === 'none') return 'none'
  return 'unknown'
}

function parseWifiRadio(section: string): boolean | null {
  const value = firstLine(section).toLowerCase()
  if (value === 'enabled') return true
  if (value === 'disabled') return false
  return null
}

function parseRunning(section: string): boolean | null {
  const value = firstLine(section).toLowerCase()
  if (value === 'running') return true
  if (
    value === 'not running' ||
    value.includes('not running') ||
    value.includes('not-running') ||
    value.includes('stopped') ||
    value.includes('inactive')
  ) {
    return false
  }
  return null
}

function parseIpv4Map(section: string): Record<string, string> {
  const addresses: Record<string, string> = {}
  for (const line of section.split('\n')) {
    const match = line.match(/^\d+:\s+(\S+)\s+inet\s+([0-9.]+)\/(\d+)/)
    if (!match) continue
    const name = match[1].split('@')[0]
    if (!addresses[name]) addresses[name] = match[2]
  }
  return addresses
}

function parseGatewayMap(section: string): Record<string, string> {
  const gateways: Record<string, string> = {}
  for (const line of section.split('\n')) {
    const match = line.match(/^default\s+via\s+([0-9.]+)\s+dev\s+(\S+)/)
    if (!match) continue
    if (!gateways[match[2]]) gateways[match[2]] = match[1]
  }
  return gateways
}

function parseInterfaces(
  section: string,
  addresses: Record<string, string>,
  gateways: Record<string, string>
): BoardNetworkInterface[] {
  const interfaces: BoardNetworkInterface[] = []
  const seen = new Set<string>()
  for (const rawLine of section.split('\n')) {
    const line = rawLine.trim()
    if (!line || line.startsWith('Error:') || line.startsWith('Warning:')) continue
    const fields = splitTerseLine(line)
    if (fields.length < 3) continue
    const name = fields[0].trim()
    const type = interfaceType(fields[1])
    if (!name || !type || type === 'other') continue
    // NetworkManager 的 Wi-Fi Direct 虚拟设备（p2p-dev-*）不能用于连接网络。
    if (name.startsWith('p2p-dev-')) continue
    if (seen.has(name)) continue
    seen.add(name)
    const state = interfaceState(fields[2])
    interfaces.push({
      name,
      type,
      state,
      connection: fields[3]?.trim() || null,
      ipv4: addresses[name] || null,
      gateway: gateways[name] || null,
      connected: state === 'connected'
    })
  }
  return interfaces
}

function parseOs(section: string): string | null {
  const match = cleanOutput(section).match(/^PRETTY_NAME=(?:"([^"]*)"|(.*))$/m)
  const value = (match?.[1] ?? match?.[2] ?? '').trim()
  return value || null
}

function buildProbeScript(): string {
  return [
    'export LC_ALL=C',
    'export NO_COLOR=1',
    'export TERM=dumb',
    'export PAGER=cat',
    `echo ${PROBE_MARKERS.nmcli}`,
    'command -v nmcli 2>/dev/null || echo MISSING',
    `echo ${PROBE_MARKERS.version}`,
    'nmcli --version 2>/dev/null | head -n 1 || true',
    `echo ${PROBE_MARKERS.running}`,
    'nmcli -t -f RUNNING general 2>&1 || true',
    `echo ${PROBE_MARKERS.radio}`,
    'nmcli radio wifi 2>&1 || true',
    `echo ${PROBE_MARKERS.devices}`,
    'nmcli -t -f DEVICE,TYPE,STATE,CONNECTION device status 2>&1 || true',
    `echo ${PROBE_MARKERS.uid}`,
    'id -u 2>&1 || true',
    `echo ${PROBE_MARKERS.sudo}`,
    'if [ "$(id -u 2>/dev/null)" = "0" ]; then echo root; elif sudo -n true >/dev/null 2>&1; then echo sudo; else echo none; fi',
    `echo ${PROBE_MARKERS.ip}`,
    'ip -4 -o addr show scope global 2>&1 || true',
    `echo ${PROBE_MARKERS.route}`,
    'ip route show default 2>&1 || true',
    `echo ${PROBE_MARKERS.ipCommand}`,
    'command -v ip 2>/dev/null || echo MISSING',
    `echo ${PROBE_MARKERS.os}`,
    'grep "^PRETTY_NAME=" /etc/os-release 2>/dev/null | head -n 1 || true',
    `echo ${PROBE_MARKERS.host}`,
    'hostname 2>&1 || true',
    `echo ${PROBE_MARKERS.end}`
  ].join('; ')
}

function parseNetworkProbe(serial: string, output: string): BoardNetworkStatus {
  const checkedAt = nowIso()
  const cleaned = cleanOutput(output)
  const hasEnd = cleaned.split('\n').some((line) => line.trim() === PROBE_MARKERS.end)
  const sections = parseSections(cleaned)

  const nmcliPath = firstLine(sections.nmcli || '')
  const nmcliAvailable = Boolean(nmcliPath && nmcliPath !== 'MISSING')
  const nmcliRunning = nmcliAvailable ? parseRunning(sections.running || '') : null
  const ipAvailable = Boolean(
    firstLine(sections.ipCommand || '') && firstLine(sections.ipCommand || '') !== 'MISSING'
  )
  const privilege = parsePrivilege(sections.sudo || '')
  const wifiEnabled = nmcliAvailable ? parseWifiRadio(sections.radio || '') : null
  const addresses = ipAvailable ? parseIpv4Map(sections.ip || '') : {}
  const gateways = ipAvailable ? parseGatewayMap(sections.route || '') : {}
  const interfaces =
    nmcliAvailable && nmcliRunning !== false
      ? parseInterfaces(sections.devices || '', addresses, gateways)
      : []

  const errors: string[] = []
  if (!nmcliAvailable) {
    errors.push('未检测到 nmcli（NetworkManager），当前板端镜像暂不支持一键配网。')
  } else if (nmcliRunning !== true) {
    errors.push('板端 NetworkManager 服务未运行或无法确认运行状态。')
  }
  if (!ipAvailable) errors.push('未检测到 ip 命令，无法读取板端的 IPv4 地址。')
  if (!hasEnd) errors.push('板端网络探测返回不完整。')

  const warnings: string[] = []
  if (privilege === 'none') {
    warnings.push('当前 USB ADB 会话没有 root 权限，也未检测到免密 sudo；修改网络配置可能失败。')
  } else if (privilege === 'unknown') {
    warnings.push('无法确认板端 ADB 权限；修改网络配置时可能提示权限不足。')
  }
  if (wifiEnabled === false) {
    warnings.push('Wi-Fi 射频当前处于关闭状态，开始扫描或连接时会尝试开启。')
  }

  return {
    serial,
    checkedAt,
    os: parseOs(sections.os || ''),
    hostname: firstLine(sections.host || '') || null,
    nmcliVersion:
      nmcliAvailable && firstLine(sections.version || '')
        ? firstLine(sections.version || '')
        : null,
    nmcliAvailable,
    nmcliRunning,
    privilege,
    ipAvailable,
    wifiEnabled,
    interfaces,
    warnings,
    error: errors.length ? errors.join(' ') : null
  }
}

function emptyStatus(serial: string, error: string, checkedAt = nowIso()): BoardNetworkStatus {
  return {
    serial,
    checkedAt,
    os: null,
    hostname: null,
    nmcliVersion: null,
    nmcliAvailable: false,
    nmcliRunning: null,
    privilege: 'unknown',
    ipAvailable: false,
    wifiEnabled: null,
    interfaces: [],
    warnings: [],
    error
  }
}

function emptyScan(serial: string, error: string): BoardWifiScanResult {
  return {
    serial,
    checkedAt: nowIso(),
    networks: [],
    wifiEnabled: null,
    warnings: [],
    error
  }
}

function emptyApply(serial: string, message: string): BoardNetworkApplyResult {
  return {
    ok: false,
    message,
    checkedAt: nowIso(),
    serial,
    interfaceName: null,
    ipv4: null,
    gateway: null,
    status: null
  }
}

function isSafeInterfaceName(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,31}$/.test(value)
}

function validateSsid(value: string): string | null {
  if (!value.trim()) return '请填写 Wi-Fi 名称（SSID）。'
  if (/[\u0000-\u001f\u007f-\u009f]/.test(value)) return 'SSID 不能包含控制字符。'
  if (Buffer.byteLength(value, 'utf8') > 32) return 'SSID 最长 32 字节。'
  return null
}

function validatePassword(value: string): string | null {
  if (/[\u0000-\u001f\u007f-\u009f]/.test(value)) return 'Wi-Fi 密码不能包含控制字符。'
  if (value.length > 64) return 'Wi-Fi 密码过长（最多 64 个字符）。'
  return null
}

function describeFailure(
  result: AdbCommandResult,
  fallback: string,
  secrets: string[] = []
): string {
  const raw = redactSecrets(
    cleanOutput([result.stderr, result.stdout].filter(Boolean).join('\n')),
    secrets
  )
  if (!raw) {
    if (/timed out/i.test(result.error || '')) return '板端操作超时，请检查 USB ADB 连接后重试。'
    return fallback
  }
  const errorLine =
    raw
      .split('\n')
      .map((line) => line.trim())
      .find((line) => /^Error:|^Failed|not authorized|permission denied/i.test(line)) ||
    raw.split('\n')[0].trim()
  const detail = errorLine.slice(0, 260)

  if (/NetworkManager is not running/i.test(raw)) {
    return '板端 NetworkManager 服务未运行，请先确认服务状态。'
  }
  if (/not authorized|insufficient privileges|permission denied|not permitted|operation not permitted/i.test(raw)) {
    return '板端权限不足：USB ADB 会话需要 root 或免密 sudo 才能修改网络。'
  }
  if (/No network with SSID.*found/i.test(raw)) {
    return '未找到该 Wi-Fi，请确认名称，或先扫描附近网络。'
  }
  if (/Secrets were required|No secrets|password.*not provided/i.test(raw)) {
    return '该 Wi-Fi 需要密码，或填写的密码不正确。'
  }
  if (/802\.1X|EAP/i.test(raw)) {
    return '该 Wi-Fi 使用企业认证（802.1X），当前暂不支持。'
  }
  if (/Scanning not allowed|scan.*not allowed|too (?:soon|frequent)/i.test(raw)) {
    return '扫描请求过于频繁，请稍等几秒后重试。'
  }
  if (/command not found|not found.*nmcli|nmcli.*not found/i.test(raw)) {
    return '板端未安装 nmcli（NetworkManager）。'
  }
  if (/timed out|timeout/i.test(raw)) {
    return '板端操作超时，请检查 USB ADB 连接后重试。'
  }
  return detail ? `${fallback}：${detail}` : fallback
}

async function resolveUsbTarget(serialInput: string): Promise<UsbTarget> {
  const serial = String(serialInput ?? '').trim()
  if (!serial) throw new Error('缺少目标板卡序列号。')

  const scan = await scanAdbDevices()
  if (!scan.available || !scan.adbPath) {
    throw new Error(scan.error || '未找到 adb，请先完成环境诊断。')
  }
  if (scan.error) throw new Error(scan.error)

  const device = scan.devices.find((item) => item.serial === serial)
  if (!device) throw new Error('未找到目标板卡，请刷新板卡列表。')
  if (device.transport === '网络' || /^[^\s:]+:\d{1,5}$/.test(serial)) {
    throw new Error('一键配网的 ADB 通道仅支持 USB ADB；请改用调试串口。')
  }
  if (device.transport !== 'USB') {
    throw new Error('目标不是 USB ADB 设备（如模拟器），一键配网仅支持 USB ADB；请改用调试串口。')
  }
  if (device.state !== 'device') {
    const label =
      device.state === 'unauthorized'
        ? 'ADB 未授权（unauthorized）'
        : device.state === 'offline'
          ? '设备离线'
          : device.state
    throw new Error(`目标板卡尚未就绪（${label}）。可改用调试串口。`)
  }
  return { adbPath: scan.adbPath, device }
}

function adbNetworkShell(adbPath: string, serial: string): NetworkShell {
  return {
    kind: 'adb',
    label: serial,
    exec(script: string, timeoutMs: number): Promise<AdbCommandResult> {
      const wrapped = `__rpx_net_exec() { ${script}; }; __rpx_net_exec; exit $?`
      return runAdb(adbPath, ['-s', serial, 'shell', wrapped], timeoutMs)
    }
  }
}

function serialNetworkShell(sessionId: string, label: string): NetworkShell {
  return {
    kind: 'serial',
    label,
    exec(script: string, timeoutMs: number): Promise<AdbCommandResult> {
      return serialExec(sessionId, script, timeoutMs)
    }
  }
}

function shellDescription(shell: NetworkShell): string {
  return shell.kind === 'serial' ? '串口控制台' : 'USB ADB'
}

async function probeBoardNetwork(shell: NetworkShell): Promise<BoardNetworkStatus> {
  const result = await shell.exec(buildProbeScript(), 20000)
  if (!result.ok) {
    throw new Error(describeFailure(result, '无法读取板端网络状态'))
  }
  const status = parseNetworkProbe(shell.label, result.stdout)
  if (!status.nmcliAvailable && !status.ipAvailable) {
    throw new Error(
      '板端网络探测失败：未检测到 nmcli 和 ip 命令。请确认板端系统使用 NetworkManager。'
    )
  }
  return status
}

function pickInterface(
  status: BoardNetworkStatus,
  type: 'ethernet' | 'wifi',
  requestedName?: string
): BoardNetworkInterface {
  const candidates = status.interfaces.filter((item) => item.type === type)
  if (requestedName) {
    const match = candidates.find((item) => item.name === requestedName)
    if (!match) throw new Error('所选网卡不存在，请刷新板卡状态后重试。')
    return match
  }
  if (!candidates.length) {
    throw new Error(type === 'ethernet' ? '未检测到有线网卡。' : '未检测到无线网卡。')
  }
  if (candidates.length > 1) {
    throw new Error(
      type === 'ethernet'
        ? '检测到多个有线网卡，请选择要配置的网卡。'
        : '检测到多个无线网卡，请选择要配置的网卡。'
    )
  }
  return candidates[0]
}

function privilegePrefix(privilege: BoardNetworkPrivilege): string {
  if (privilege === 'root') return ''
  if (privilege === 'sudo') return 'sudo -n '
  return ''
}

function parseWifiNetworkLine(line: string): BoardWifiNetwork | null {
  const fields = splitTerseLine(line)
  if (fields.length < 4) return null
  const ssid = fields[1]
  if (!ssid.trim() || /[\u0000-\u001f\u007f-\u009f]/.test(ssid)) return null
  if (Buffer.byteLength(ssid, 'utf8') > 32) return null
  const signal = Math.max(0, Math.min(100, Number(fields[2]) || 0))
  const security = fields[3].trim()
  const unsupported = wifiSecuritySupport(security)
  return {
    ssid,
    signal,
    security,
    inUse: fields[0].trim() === '*',
    requiresPassword: Boolean(security),
    connectionSupported: unsupported === null,
    unsupportedReason: unsupported
  }
}

function wifiSecuritySupport(security: string): string | null {
  if (!security) return null
  if (/802\.1X|EAP/i.test(security)) return '企业认证（802.1X）暂不支持'
  if (/WEP/i.test(security)) return 'WEP 加密已过旧，请改用 WPA2/WPA3'
  return null
}

function parseWifiNetworks(section: string): BoardWifiNetwork[] {
  const best = new Map<string, BoardWifiNetwork>()
  for (const rawLine of section.split('\n')) {
    const line = rawLine.trim()
    if (!line || !line.includes(':')) continue
    const network = parseWifiNetworkLine(line)
    if (!network) continue
    const existing = best.get(network.ssid)
    if (!existing) {
      best.set(network.ssid, network)
      continue
    }
    const mergedInUse = existing.inUse || network.inUse
    const chooseNew =
      (network.connectionSupported && !existing.connectionSupported) ||
      (network.connectionSupported === existing.connectionSupported &&
        network.signal > existing.signal)
    best.set(network.ssid, {
      ...(chooseNew ? network : existing),
      inUse: mergedInUse
    })
  }
  return Array.from(best.values()).sort((a, b) => {
    if (a.inUse !== b.inUse) return a.inUse ? -1 : 1
    if (b.signal !== a.signal) return b.signal - a.signal
    return a.ssid.localeCompare(b.ssid)
  })
}

function scanErrorFromResult(result: AdbCommandResult): string | null {
  const output = cleanOutput([result.stderr, result.stdout].filter(Boolean).join('\n'))
  if (!result.ok) return describeFailure(result, '扫描 Wi-Fi 失败')
  if (/^Error:/m.test(output)) return describeFailure(result, '扫描 Wi-Fi 失败')
  return null
}

function hasInterfaceIp(output: string): boolean {
  return /^\s*\d+:\s+\S+\s+inet\s+[0-9.]+\//m.test(cleanOutput(output))
}

async function waitForInterfaceIp(
  shell: NetworkShell,
  interfaceName: string
): Promise<boolean> {
  const started = Date.now()
  while (Date.now() - started < IP_WAIT_TIMEOUT_MS) {
    const script = `LC_ALL=C ip -4 -o addr show dev ${shellQuote(
      interfaceName
    )} scope global 2>/dev/null`
    const result = await shell.exec(script, 8000)
    if (result.ok && hasInterfaceIp(result.stdout)) return true
    await delay(1000)
  }
  return false
}

function finalizeResult(
  ok: boolean,
  message: string,
  serial: string,
  interfaceName: string | null,
  status: BoardNetworkStatus | null,
  checkedAt = nowIso()
): BoardNetworkApplyResult {
  const profile = interfaceName
    ? status?.interfaces.find((item) => item.name === interfaceName)
    : undefined
  return {
    ok,
    message,
    checkedAt,
    serial,
    interfaceName,
    ipv4: profile?.ipv4 ?? null,
    gateway: profile?.gateway ?? null,
    status
  }
}

async function logNetwork(
  level: 'info' | 'success' | 'warn' | 'error',
  message: string,
  detail?: string
): Promise<void> {
  await appendLog({
    level,
    scope: 'network',
    message,
    ...(detail ? { detail } : {})
  })
}

export async function getBoardNetworkStatus(serialInput: string): Promise<BoardNetworkStatus> {
  const serial = String(serialInput ?? '').trim()
  try {
    const target = await resolveUsbTarget(serial)
    return await probeBoardNetwork(adbNetworkShell(target.adbPath, serial))
  } catch (error) {
    return emptyStatus(serial, errorMessage(error))
  }
}

export async function getSerialNetworkStatus(sessionIdInput: string): Promise<BoardNetworkStatus> {
  const sessionId = String(sessionIdInput ?? '').trim()
  const summary = getSerialSessionSummary(sessionId)
  if (!summary) return emptyStatus(sessionId, '串口会话已关闭，请重新连接串口。')
  try {
    return await probeBoardNetwork(serialNetworkShell(sessionId, summary.path))
  } catch (error) {
    return emptyStatus(summary.path, errorMessage(error))
  }
}

export async function connectSerialConsole(
  request: SerialConnectRequest
): Promise<SerialConnectResult> {
  let opened: SerialConnectResult
  try {
    opened = await openSerialSession(request)
  } catch (error) {
    opened = { ok: false, message: errorMessage(error), session: null, status: null }
  }
  if (!opened.ok || !opened.session) {
    await logNetwork(
      'warn',
      `串口控制台连接失败：${opened.message}`,
      String(request?.path ?? '').trim() || undefined
    )
    return opened
  }

  const session = opened.session
  await logNetwork(
    'info',
    `串口控制台已登录：${session.path} @ ${session.baudRate} bps`,
    session.path
  )
  try {
    const status = await probeBoardNetwork(
      serialNetworkShell(session.sessionId, session.path)
    )
    return { ...opened, status }
  } catch (error) {
    const message = errorMessage(error)
    await closeSerialSession(session.sessionId)
    await logNetwork(
      'warn',
      `串口已登录，但无法读取板端网络状态：${message}`,
      session.path
    )
    return {
      ok: false,
      message: `串口已登录，但无法读取板端网络状态：${message}`,
      session: null,
      status: null
    }
  }
}

async function scanWifiWithShell(
  shell: NetworkShell,
  interfaceName?: string
): Promise<BoardWifiScanResult> {
  const serial = shell.label
  try {
    const status = await probeBoardNetwork(shell)
    if (status.error) {
      return {
        ...emptyScan(serial, status.error),
        wifiEnabled: status.wifiEnabled,
        warnings: status.warnings
      }
    }
    const adapter = pickInterface(status, 'wifi', interfaceName)
    if (!isSafeInterfaceName(adapter.name)) throw new Error('无线网卡名称不受支持。')

    const prefix = privilegePrefix(status.privilege)
    const iface = shellQuote(adapter.name)
    const makeScript = (rescan: boolean): string =>
      [
        'export LC_ALL=C',
        'export NO_COLOR=1',
        'export TERM=dumb',
        'export PAGER=cat',
        `${prefix}nmcli radio wifi on >/dev/null 2>&1 || true`,
        `${prefix}nmcli -t -f IN-USE,SSID,SIGNAL,SECURITY device wifi list ifname ${iface}${
          rescan ? ' --rescan yes' : ''
        } 2>&1`
      ].join('; ')

    let result = await shell.exec(makeScript(true), 45000)
    let usingCache = false
    if (!result.ok || /^Error:/m.test(cleanOutput([result.stderr, result.stdout].join('\n')))) {
      const cached = await shell.exec(makeScript(false), 30000)
      if (cached.ok) {
        result = cached
        usingCache = true
      }
    }

    const output = cleanOutput([result.stderr, result.stdout].filter(Boolean).join('\n'))
    const error = scanErrorFromResult(result)
    if (error && !output) {
      return { ...emptyScan(serial, error), wifiEnabled: status.wifiEnabled, warnings: status.warnings }
    }
    const networks = parseWifiNetworks(output)
    const warnings = [...status.warnings]
    if (usingCache) warnings.push('未能触发新的即时扫描，当前显示的是板端缓存结果。')
    return {
      serial,
      checkedAt: nowIso(),
      networks,
      wifiEnabled: result.ok ? true : status.wifiEnabled,
      warnings,
      error: error || null
    }
  } catch (error) {
    return emptyScan(serial, errorMessage(error))
  }
}

export async function scanBoardWifi(
  serialInput: string,
  interfaceName?: string
): Promise<BoardWifiScanResult> {
  const serial = String(serialInput ?? '').trim()
  try {
    const target = await resolveUsbTarget(serial)
    return await scanWifiWithShell(adbNetworkShell(target.adbPath, serial), interfaceName)
  } catch (error) {
    return emptyScan(serial, errorMessage(error))
  }
}

export async function scanSerialWifi(
  sessionId: string,
  interfaceName?: string
): Promise<BoardWifiScanResult> {
  const summary = getSerialSessionSummary(sessionId)
  if (!summary) return emptyScan(sessionId, '串口会话已关闭，请重新连接串口。')
  return scanWifiWithShell(serialNetworkShell(sessionId, summary.path), interfaceName)
}

async function connectWiredWithShell(
  shell: NetworkShell,
  requestedInterfaceName?: string
): Promise<BoardNetworkApplyResult> {
  const serial = shell.label
  let interfaceName = String(requestedInterfaceName ?? '').trim() || null
  let status: BoardNetworkStatus | null = null
  try {
    status = await probeBoardNetwork(shell)
    if (status.error) {
      return finalizeResult(false, status.error, serial, interfaceName, status)
    }
    const adapter = pickInterface(status, 'ethernet', interfaceName || undefined)
    interfaceName = adapter.name
    if (!isSafeInterfaceName(adapter.name)) throw new Error('有线网卡名称不受支持。')

    const prefix = privilegePrefix(status.privilege)
    const profile = `roboparty-ethernet-${adapter.name}`
    const quotedProfile = shellQuote(profile)
    const quotedIface = shellQuote(adapter.name)
    const show = `${prefix}nmcli -t -f NAME connection show "$NAME" >/dev/null 2>&1`
    const modify = `${prefix}nmcli --wait 30 connection modify "$NAME" ipv4.method auto connection.autoconnect yes 2>&1 || return 21`
    const add = `${prefix}nmcli --wait 30 connection add type ethernet con-name "$NAME" ifname "$IF" ipv4.method auto connection.autoconnect yes 2>&1 || return 22`
    const up = `${prefix}nmcli --wait 30 connection up "$NAME" ifname "$IF" 2>&1 || return 23`
    const script = [
      'export LC_ALL=C',
      'export NO_COLOR=1',
      'export TERM=dumb',
      'export PAGER=cat',
      `NAME=${quotedProfile}`,
      `IF=${quotedIface}`,
      `if ${show}; then ${modify}; else ${add}; fi`,
      up
    ].join('; ')

    await logNetwork('info', `开始通过 ${shellDescription(shell)} 配置有线网络：${adapter.name}`, serial)
    const result = await shell.exec(script, 60000)
    const output = cleanOutput([result.stderr, result.stdout].filter(Boolean).join('\n'))
    if (!result.ok || /^Error:/m.test(output)) {
      const message = describeFailure(result, '有线网络连接失败')
      await logNetwork('warn', `有线网络连接失败：${message}`, serial)
      const latest = await probeBoardNetwork(shell).catch(() => null)
      return finalizeResult(false, message, serial, adapter.name, latest ?? status)
    }

    const gotIp = await waitForInterfaceIp(shell, adapter.name)
    const latest = await probeBoardNetwork(shell).catch(() => null)
    if (!gotIp) {
      const message = '有线连接已激活，但 20 秒内未获取到 IPv4 地址；请检查网线和 DHCP 服务。'
      await logNetwork('warn', '有线连接未获取到 IPv4', serial)
      return finalizeResult(false, message, serial, adapter.name, latest ?? status)
    }
    const message = `有线网络已连接：${adapter.name}`
    await logNetwork('success', message, serial)
    return finalizeResult(true, message, serial, adapter.name, latest ?? status)
  } catch (error) {
    const message = errorMessage(error)
    await logNetwork('warn', `有线网络配置失败：${message}`, serial || undefined)
    const latest = status
    return finalizeResult(false, message, serial, interfaceName, latest)
  }
}

export async function connectBoardWired(
  request: BoardWiredConnectRequest
): Promise<BoardNetworkApplyResult> {
  const serial = String(request?.serial ?? '').trim()
  try {
    const target = await resolveUsbTarget(serial)
    return await connectWiredWithShell(
      adbNetworkShell(target.adbPath, serial),
      request?.interfaceName
    )
  } catch (error) {
    const message = errorMessage(error)
    await logNetwork('warn', `有线网络配置失败：${message}`, serial || undefined)
    return finalizeResult(false, message, serial, request?.interfaceName?.trim() || null, null)
  }
}

export async function connectSerialWired(
  request: SerialWiredConnectRequest
): Promise<BoardNetworkApplyResult> {
  const sessionId = String(request?.sessionId ?? '').trim()
  const summary = getSerialSessionSummary(sessionId)
  if (!summary) {
    const message = '串口会话已关闭，请重新连接串口。'
    await logNetwork('warn', `有线网络配置失败：${message}`, sessionId || undefined)
    return finalizeResult(false, message, sessionId, request?.interfaceName?.trim() || null, null)
  }
  return connectWiredWithShell(
    serialNetworkShell(sessionId, summary.path),
    request?.interfaceName
  )
}

async function connectWifiWithShell(
  shell: NetworkShell,
  input: {
    ssid: string
    password: string
    hidden: boolean
    interfaceName?: string
  }
): Promise<BoardNetworkApplyResult> {
  const serial = shell.label
  const ssid = input.ssid
  const password = input.password
  const hidden = input.hidden
  let interfaceName = String(input.interfaceName ?? '').trim() || null
  let status: BoardNetworkStatus | null = null

  try {
    status = await probeBoardNetwork(shell)
    if (status.error) {
      return finalizeResult(false, status.error, serial, interfaceName, status)
    }
    const adapter = pickInterface(status, 'wifi', interfaceName || undefined)
    interfaceName = adapter.name
    if (!isSafeInterfaceName(adapter.name)) throw new Error('无线网卡名称不受支持。')

    const prefix = privilegePrefix(status.privilege)
    const iface = shellQuote(adapter.name)
    const hiddenOption = hidden ? ' hidden yes' : ''
    const connectWithPassword = `${prefix}nmcli --wait 30 device wifi connect "$SSID" password "$PW" ifname ${iface}${hiddenOption} 2>&1 || return 21`
    const connectOpen = `${prefix}nmcli --wait 30 device wifi connect "$SSID" ifname ${iface}${hiddenOption} 2>&1 || return 22`
    const script = [
      'export LC_ALL=C',
      'export NO_COLOR=1',
      'export TERM=dumb',
      'export PAGER=cat',
      `SSID=${shellQuote(ssid)}`,
      `PW=${shellQuote(password)}`,
      `${prefix}nmcli radio wifi on >/dev/null 2>&1 || true`,
      `if [ -n "$PW" ]; then ${connectWithPassword}; else ${connectOpen}; fi`
    ].join('; ')

    await logNetwork('info', `开始通过 ${shellDescription(shell)} 连接 Wi-Fi：${ssid}`, serial)
    const result = await shell.exec(script, 60000)
    const output = cleanOutput([result.stderr, result.stdout].filter(Boolean).join('\n'))
    if (!result.ok || /^Error:/m.test(output)) {
      const message = describeFailure(result, 'Wi-Fi 连接失败', [password])
      await logNetwork('warn', `Wi-Fi 连接失败：${ssid}`, serial)
      const latest = await probeBoardNetwork(shell).catch(() => null)
      return finalizeResult(false, message, serial, adapter.name, latest ?? status)
    }

    const gotIp = await waitForInterfaceIp(shell, adapter.name)
    const latest = await probeBoardNetwork(shell).catch(() => null)
    if (!gotIp) {
      const message = 'Wi-Fi 已关联，但 20 秒内未获取到 IPv4 地址；请检查路由器 DHCP 或密码。'
      await logNetwork('warn', `Wi-Fi 未获取到 IPv4：${ssid}`, serial)
      return finalizeResult(false, message, serial, adapter.name, latest ?? status)
    }
    const message = `Wi-Fi 已连接：${ssid}`
    await logNetwork('success', message, serial)
    return finalizeResult(true, message, serial, adapter.name, latest ?? status)
  } catch (error) {
    const message = errorMessage(error)
    await logNetwork('warn', `Wi-Fi 配置失败：${message}`, serial || undefined)
    return finalizeResult(false, message, serial, interfaceName, status)
  }
}

export async function connectBoardWifi(
  request: BoardWifiConnectRequest
): Promise<BoardNetworkApplyResult> {
  const serial = String(request?.serial ?? '').trim()
  const ssid = String(request?.ssid ?? '')
  const password = String(request?.password ?? '')
  const hidden = Boolean(request?.hidden)
  const interfaceName = String(request?.interfaceName ?? '').trim() || null
  const validationError = validateSsid(ssid) || validatePassword(password)
  if (validationError) return emptyApply(serial, validationError)

  try {
    const target = await resolveUsbTarget(serial)
    return await connectWifiWithShell(adbNetworkShell(target.adbPath, serial), {
      ssid,
      password,
      hidden,
      interfaceName: interfaceName || undefined
    })
  } catch (error) {
    const message = errorMessage(error)
    await logNetwork('warn', `Wi-Fi 配置失败：${message}`, serial || undefined)
    return finalizeResult(false, message, serial, interfaceName, null)
  }
}

export async function connectSerialWifi(
  request: SerialWifiConnectRequest
): Promise<BoardNetworkApplyResult> {
  const sessionId = String(request?.sessionId ?? '').trim()
  const summary = getSerialSessionSummary(sessionId)
  const label = summary?.path ?? (sessionId || 'serial')
  const ssid = String(request?.ssid ?? '')
  const password = String(request?.password ?? '')
  const hidden = Boolean(request?.hidden)
  const interfaceName = String(request?.interfaceName ?? '').trim() || null
  const validationError = validateSsid(ssid) || validatePassword(password)
  if (validationError) return emptyApply(label, validationError)

  if (!summary) {
    const message = '串口会话已关闭，请重新连接串口。'
    await logNetwork('warn', `Wi-Fi 配置失败：${message}`, sessionId || undefined)
    return finalizeResult(false, message, label, interfaceName, null)
  }

  return connectWifiWithShell(serialNetworkShell(sessionId, summary.path), {
    ssid,
    password,
    hidden,
    interfaceName: interfaceName || undefined
  })
}
