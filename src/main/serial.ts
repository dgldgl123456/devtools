import { randomBytes } from 'node:crypto'
import { StringDecoder } from 'node:string_decoder'
import type { AdbCommandResult } from './devices'
import {
  SERIAL_BAUD_OPTIONS,
  SERIAL_DEFAULT_BAUD,
  type SerialConnectRequest,
  type SerialConnectResult,
  type SerialPortDescriptor,
  type SerialSessionSummary
} from '../shared/types'

const MAX_BUFFER = 512 * 1024
const INITIAL_PROMPT_TIMEOUT_MS = 1600
const LOGIN_RESPONSE_TIMEOUT_MS = 10000
const SHELL_CONFIRM_TIMEOUT_MS = 2500

export interface SerialPortHandle {
  readonly isOpen: boolean
  on(event: string, listener: (...args: any[]) => void): unknown
  open(callback: (error: Error | null) => void): void
  close(callback: (error?: Error | null) => void): void
  write(data: string, callback?: (error?: Error | null) => void): boolean
}

export interface SerialBackend {
  list(): Promise<SerialPortDescriptor[]>
  open(path: string, baudRate: number): Promise<SerialPortHandle>
}

class SerialLoginFailure extends Error {}

interface SerialFrame {
  code: number
  output: string
}

let backendOverride: SerialBackend | null = null
let serialPortModule: Promise<typeof import('serialport')> | null = null

export function setSerialBackendForTesting(backend: SerialBackend | null): void {
  backendOverride = backend
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function loadSerialPortModule(): Promise<typeof import('serialport')> {
  if (!serialPortModule) {
    serialPortModule = import('serialport').catch((error) => {
      serialPortModule = null
      throw new Error(`串口组件加载失败：${error instanceof Error ? error.message : String(error)}`)
    })
  }
  return serialPortModule
}

const productionBackend: SerialBackend = {
  async list(): Promise<SerialPortDescriptor[]> {
    const { SerialPort } = await loadSerialPortModule()
    const ports = await SerialPort.list()
    return ports.map((port) => ({
      path: port.path,
      friendlyName: port.friendlyName ?? null,
      manufacturer: port.manufacturer ?? null,
      serialNumber: port.serialNumber ?? null,
      pnpId: port.pnpId ?? null,
      vendorId: port.vendorId ?? null,
      productId: port.productId ?? null
    }))
  },
  async open(path: string, baudRate: number): Promise<SerialPortHandle> {
    const { SerialPort } = await loadSerialPortModule()
    const port = new SerialPort({
      path,
      baudRate,
      autoOpen: false,
      dataBits: 8,
      stopBits: 1,
      parity: 'none',
      rtscts: false,
      lock: true
    })
    await new Promise<void>((resolve, reject) => {
      port.open((error) => (error ? reject(error) : resolve()))
    })
    return port as unknown as SerialPortHandle
  }
}

function activeBackend(): SerialBackend {
  return backendOverride ?? productionBackend
}

function normalizeText(value: string): string {
  return value
    .replace(/\u001b\][^\u0007]*(?:\u0007|\u001b\\)/g, '')
    .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/\u001b[()][A-Za-z0-9]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u0000/g, '')
}

function lastPromptLine(value: string): string {
  const lines = normalizeText(value).split('\n')
  return lines.length ? lines[lines.length - 1].trimEnd() : ''
}

function detectPrompt(value: string): 'login' | 'password' | 'shell' | null {
  const line = lastPromptLine(value)
  if (!line) return null
  if (/(?:login|用户名)\s*[:：]\s*$/i.test(line)) return 'login'
  if (/(?:password|密码)\s*[:：]\s*$/i.test(line)) return 'password'
  if (line.length <= 180 && /[#$]\s*$/.test(line)) return 'shell'
  return null
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function parseSerialFrame(text: string, begin: string, endPrefix: string): SerialFrame | null {
  const lines = normalizeText(text).split('\n')
  const beginIndex = lines.lastIndexOf(begin)
  if (beginIndex < 0) return null
  const endPattern = new RegExp(`^${escapeRegExp(endPrefix)}(\\d+)__$`)
  for (let index = beginIndex + 1; index < lines.length; index += 1) {
    const match = lines[index].trimEnd().match(endPattern)
    if (!match) continue
    return {
      code: Number(match[1]),
      output: lines.slice(beginIndex + 1, index).join('\n')
    }
  }
  return null
}

class SerialChannel {
  private readonly decoder = new StringDecoder('utf8')
  private buffer = ''
  private failure: Error | null = null
  private closed = false

  constructor(private readonly port: SerialPortHandle) {
    port.on('data', (chunk: Buffer | string) => {
      const text = typeof chunk === 'string' ? chunk : this.decoder.write(chunk)
      this.buffer += text
      if (this.buffer.length > MAX_BUFFER) {
        this.buffer = this.buffer.slice(-Math.floor(MAX_BUFFER / 2))
      }
    })
    port.on('error', (error: Error) => {
      this.failure = error instanceof Error ? error : new Error(String(error))
    })
    port.on('close', () => {
      this.closed = true
    })
  }

  snapshot(): string {
    return this.buffer
  }

  clear(): void {
    this.buffer = ''
  }

  assertUsable(): void {
    if (this.failure) throw new Error(`串口连接错误：${this.failure.message}`)
    if (this.closed || !this.port.isOpen) throw new Error('串口连接已断开，请重新连接串口。')
  }

  async write(text: string): Promise<void> {
    this.assertUsable()
    await new Promise<void>((resolve, reject) => {
      try {
        this.port.write(text, (error) => {
          if (error) reject(error)
          else resolve()
        })
      } catch (error) {
        reject(error)
      }
    })
  }

  async waitFor<T>(pick: (text: string) => T | null, timeoutMs: number): Promise<T | null> {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      this.assertUsable()
      const value = pick(this.buffer)
      if (value !== null) return value
      await delay(40)
    }
    this.assertUsable()
    return null
  }
}

async function waitForPrompt(channel: SerialChannel, timeoutMs: number): Promise<string | null> {
  return channel.waitFor((text) => detectPrompt(text), timeoutMs)
}

async function waitForInitialPrompt(channel: SerialChannel): Promise<string | null> {
  channel.clear()
  await channel.write('\r')
  let nextNudge = Date.now() + 550
  const deadline = Date.now() + INITIAL_PROMPT_TIMEOUT_MS
  while (Date.now() < deadline) {
    channel.assertUsable()
    const prompt = detectPrompt(channel.snapshot())
    if (prompt) return prompt
    if (Date.now() >= nextNudge) {
      await channel.write('\r')
      nextNudge = Date.now() + 550
    }
    await delay(40)
  }
  channel.assertUsable()
  return null
}

async function confirmShell(channel: SerialChannel): Promise<boolean> {
  channel.clear()
  const token = `__RP_LOGIN_${randomBytes(5).toString('hex')}__`
  await channel.write(`echo ${token}\r`)
  const seen = await channel.waitFor((text) => {
    return normalizeText(text)
      .split('\n')
      .some((line) => line.trim() === token)
      ? true
      : null
  }, SHELL_CONFIRM_TIMEOUT_MS)
  return seen === true
}

async function loginAtBaud(channel: SerialChannel, request: SerialConnectRequest): Promise<boolean> {
  let prompt = await waitForInitialPrompt(channel)

  if (prompt === 'password') {
    // A previous terminal session may have been left at a password prompt.
    channel.clear()
    await channel.write('\x03')
    await delay(200)
    channel.clear()
    await channel.write('\r')
    prompt = await waitForPrompt(channel, 1500)
  }

  if (prompt === 'shell') {
    if (await confirmShell(channel)) return true
    const after = detectPrompt(channel.snapshot())
    if (after !== 'login') return false
    prompt = 'login'
  }

  if (prompt !== 'login') return false

  channel.clear()
  await channel.write(`${request.username}\r`)
  let next = await waitForPrompt(channel, LOGIN_RESPONSE_TIMEOUT_MS)
  if (next === 'shell') {
    if (await confirmShell(channel)) return true
    throw new SerialLoginFailure('串口登录后无法执行 Shell 命令，请检查账号权限或终端状态。')
  }
  if (next !== 'password') {
    throw new SerialLoginFailure('串口登录未进入密码提示，请检查用户名或镜像的登录配置。')
  }

  channel.clear()
  await channel.write(`${request.passwordless ? '' : request.password}\r`)
  next = await waitForPrompt(channel, LOGIN_RESPONSE_TIMEOUT_MS)
  if (next === 'shell') {
    if (await confirmShell(channel)) return true
    throw new SerialLoginFailure('串口登录后无法执行 Shell 命令，请检查账号权限或终端状态。')
  }
  if (next === 'login') {
    throw new SerialLoginFailure('串口登录失败：用户名或密码不正确。')
  }
  throw new SerialLoginFailure('串口登录超时，请检查账号密码或镜像的串口登录配置。')
}

function validateRequest(request: SerialConnectRequest): string | null {
  const path = String(request?.path ?? '').trim()
  if (!path) return '请选择串口。'
  if (/[\u0000-\u001f\u007f-\u009f]/.test(path)) return '串口路径包含不支持的控制字符。'

  const baudRate = Number(request?.baudRate)
  if (!Number.isInteger(baudRate) || baudRate < 300 || baudRate > 4_000_000) {
    return '波特率必须是 300–4000000 之间的整数。'
  }

  const username = String(request?.username ?? '').trim()
  if (!username) return '请输入串口登录用户名。'
  if (/[\u0000-\u001f\u007f-\u009f]/.test(username) || /\s/.test(username)) {
    return '串口用户名不能包含空白或控制字符。'
  }

  if (!request.passwordless) {
    const password = String(request?.password ?? '')
    if (!password) return '请输入串口登录密码，或勾选免密登录。'
    if (password.length > 128) return '串口密码最多 128 个字符。'
    if (/[\u0000-\u001f\u007f-\u009f]/.test(password)) return '串口密码不能包含控制字符。'
  }
  return null
}

function describeOpenError(error: unknown, path: string): string {
  const message = String((error as Error)?.message ?? error ?? '')
  if (/access denied|resource busy|busy|拒绝访问|占用/i.test(message)) {
    return `无法打开串口 ${path}，它可能被其它程序占用。请关闭串口助手后重试。`
  }
  if (/cannot open|no such file|file not found|not found|找不到/i.test(message)) {
    return `无法打开串口 ${path}，请确认设备已插入并刷新串口列表。`
  }
  return `无法打开串口 ${path}：${message || '未知错误'}`
}

async function closePort(port: SerialPortHandle): Promise<void> {
  if (!port.isOpen) return
  await new Promise<void>((resolve) => {
    try {
      port.close(() => resolve())
    } catch {
      resolve()
    }
  })
}

interface ActiveSerialSession {
  readonly id: string
  readonly path: string
  readonly summary: SerialSessionSummary
  readonly port: SerialPortHandle
  readonly channel: SerialChannel
  queue: Promise<void>
  closed: boolean
}

const sessions = new Map<string, ActiveSerialSession>()
let sessionCounter = 0

function newSessionId(): string {
  sessionCounter += 1
  return `serial-${Date.now().toString(36)}-${sessionCounter.toString(36)}-${randomBytes(4).toString('hex')}`
}

export async function listSerialPorts(): Promise<SerialPortDescriptor[]> {
  const ports = await activeBackend().list()
  const unique = new Map<string, SerialPortDescriptor>()
  for (const port of ports) {
    if (!port.path) continue
    unique.set(port.path, {
      path: port.path,
      friendlyName: port.friendlyName ?? null,
      manufacturer: port.manufacturer ?? null,
      serialNumber: port.serialNumber ?? null,
      pnpId: port.pnpId ?? null,
      vendorId: port.vendorId ?? null,
      productId: port.productId ?? null
    })
  }
  const isLikelyUsb = (port: SerialPortDescriptor): boolean => {
    const pnp = (port.pnpId ?? '').toUpperCase()
    if (pnp.startsWith('BTHENUM') || /蓝牙|bluetooth/i.test(port.friendlyName ?? '')) {
      return false
    }
    return pnp.startsWith('USB') || Boolean(port.vendorId)
  }
  return [...unique.values()].sort((a, b) => {
    const rank = Number(isLikelyUsb(b)) - Number(isLikelyUsb(a))
    if (rank !== 0) return rank
    return a.path.localeCompare(b.path, undefined, { numeric: true })
  })
}

async function prepareShell(channel: SerialChannel): Promise<void> {
  channel.clear()
  await channel.write('stty -echo 2>/dev/null; export TERM=dumb PAGER=cat LC_ALL=C\r')
  await delay(160)
  channel.clear()
}

export async function openSerialSession(request: SerialConnectRequest): Promise<SerialConnectResult> {
  const validationError = validateRequest(request)
  if (validationError) {
    return { ok: false, message: validationError, session: null, status: null }
  }

  const path = request.path.trim()
  const startBaud = Number(request.baudRate) || SERIAL_DEFAULT_BAUD
  const baudRates = request.autoBaud
    ? [...new Set([startBaud, ...SERIAL_BAUD_OPTIONS])]
    : [startBaud]
  let lastError = ''
  const backend = activeBackend()

  for (const baudRate of baudRates) {
    let port: SerialPortHandle
    try {
      port = await backend.open(path, baudRate)
    } catch (error) {
      return { ok: false, message: describeOpenError(error, path), session: null, status: null }
    }

    try {
      const channel = new SerialChannel(port)
      const loggedIn = await loginAtBaud(channel, request)
      if (!loggedIn) {
        await closePort(port)
        await delay(70)
        continue
      }

      await prepareShell(channel)
      const sessionId = newSessionId()
      const connectedAt = new Date().toISOString()
      const summary: SerialSessionSummary = {
        sessionId,
        path,
        baudRate,
        username: request.username.trim(),
        passwordless: request.passwordless,
        connectedAt
      }
      const session: ActiveSerialSession = {
        id: sessionId,
        path,
        summary,
        port,
        channel,
        queue: Promise.resolve(),
        closed: false
      }
      sessions.set(sessionId, session)
      const automatic = request.autoBaud && baudRate !== startBaud
      return {
        ok: true,
        message: `串口控制台已登录：${path} @ ${baudRate} bps${automatic ? '（自动识别）' : ''}`,
        session: summary,
        status: null
      }
    } catch (error) {
      await closePort(port)
      if (error instanceof SerialLoginFailure) {
        return { ok: false, message: error.message, session: null, status: null }
      }
      const message = String((error as Error)?.message ?? error ?? '')
      if (/串口连接已断开|串口连接错误|无法打开串口/.test(message)) {
        return { ok: false, message, session: null, status: null }
      }
      lastError = message || lastError
    }
  }

  const tried = baudRates.join('、')
  const detail = lastError ? `（${lastError}）` : ''
  return {
    ok: false,
    message: `未能连接串口 ${path}：已尝试 ${tried} bps，仍未检测到可用的登录提示或 Shell。请确认板卡已启动、端口选择正确，并可先用串口助手确认参数。${detail}`,
    session: null,
    status: null
  }
}

export function getSerialSessionSummary(sessionId: string): SerialSessionSummary | null {
  const session = sessions.get(sessionId)
  if (!session || session.closed) return null
  return { ...session.summary }
}

function failureResult(message: string): AdbCommandResult {
  return { ok: false, stdout: '', stderr: message, error: null, code: null }
}

async function executeOnSession(
  session: ActiveSerialSession,
  script: string,
  timeoutMs: number
): Promise<AdbCommandResult> {
  if (session.closed) return failureResult('串口会话已关闭，请重新连接串口。')
  const token = randomBytes(6).toString('hex')
  const begin = `__RPX_BEGIN_${token}__`
  const endPrefix = `__RPX_END_${token}__`
  const command =
    `printf '\\n%s\\n' '${begin}'; ` +
    `__rpx_net_exec() { ${script}; }; __rpx_net_exec; __rpx_rc=$?; ` +
    `printf '\\n%s%s__\\n' '${endPrefix}' "$__rpx_rc"`

  session.channel.clear()
  try {
    await session.channel.write(`${command}\r`)
    const frame = await session.channel.waitFor(
      (text) => parseSerialFrame(text, begin, endPrefix),
      timeoutMs
    )
    if (!frame) {
      try {
        await session.channel.write('\x03')
        await delay(150)
        session.channel.clear()
      } catch {
        // Closing the session below will surface the real transport error.
      }
      return failureResult('串口命令响应超时，请稍后重试；若持续失败，请断开串口后重新连接。')
    }
    return {
      ok: frame.code === 0,
      stdout: frame.output,
      stderr: '',
      error: null,
      code: frame.code
    }
  } catch (error) {
    return failureResult(String((error as Error)?.message ?? error ?? '串口命令执行失败。'))
  }
}

export async function serialExec(
  sessionId: string,
  script: string,
  timeoutMs = 20000
): Promise<AdbCommandResult> {
  const session = sessions.get(sessionId)
  if (!session || session.closed) return failureResult('串口会话不存在或已关闭，请重新连接串口。')
  const run = (): Promise<AdbCommandResult> => executeOnSession(session, script, timeoutMs)
  const queued = session.queue.then(run, run)
  session.queue = queued.then(
    () => undefined,
    () => undefined
  )
  return queued
}

export async function closeSerialSession(sessionId: string): Promise<void> {
  const session = sessions.get(sessionId)
  if (!session) return
  sessions.delete(sessionId)
  session.closed = true
  await Promise.race([session.queue, delay(1500)])
  try {
    if (session.port.isOpen) {
      await session.channel.write('stty echo 2>/dev/null; exit\r')
      await delay(100)
    }
  } catch {
    // The port may already be gone; closing the handle below is sufficient.
  }
  await closePort(session.port)
}

export async function closeAllSerialSessions(): Promise<void> {
  await Promise.all([...sessions.keys()].map((id) => closeSerialSession(id).catch(() => undefined)))
}
