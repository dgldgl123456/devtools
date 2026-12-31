import { randomUUID } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join, posix } from 'node:path'
import { app } from 'electron'
import { Client as SshClient } from 'ssh2'
import { x as extractTar } from 'tar'
import type { RobotModelFetchResult, SshModelFetchRequest } from '../shared/types'
import { normalizeSshAddress } from '../shared/wireless'
import { runAdb, scanAdbDevices } from './devices'
import { appendLog } from './logger'

/** Robot-side root that holds ROS packages (e.g. rpo_description). */
export const ROBOT_SHARE_ROOT = '/opt/roboparty/share'
const PREFERRED_PACKAGE = 'rpo_description'
const PULL_TIMEOUT_MS = 300_000
const SSH_READY_TIMEOUT_MS = 20_000
const ROOT_DEPTH = ROBOT_SHARE_ROOT.split('/').length
const PACKAGE_NAME = /^[A-Za-z0-9._-]+$/
const ROBOT_TYPE = /^[A-Za-z0-9_-]+$/

/** Prints the robot type from the config rp-server uses, e.g. `rp1`. Read-only. */
const ROBOT_TYPE_COMMAND = String.raw`cfg=$(for f in /etc/default/rp-server /etc/rp-server/rp-server.env; do [ -f "$f" ] && sed -n 's/^[[:space:]]*RP_ROBOT_CONFIG=//p' "$f" | tail -n1; done | tail -n1 | tr -d "\"'"); [ -n "$cfg" ] || cfg=/opt/roboparty/share/roboparty_inference/robots/rpo/robot.yaml; if [ -f "$cfg" ]; then awk '/^[[:space:]]*type:/{gsub(/["\r]/,"",$2); print $2; exit}' "$cfg"; fi`

function cacheRoot(): string {
  return join(app.getPath('userData'), 'robot-model')
}

function safeName(value: string): string {
  return value.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80) || 'device'
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error ?? '未知错误')
}

/** Package directory name directly below the share root, e.g. `rpo_description`. */
function packageOf(remoteFile: string): string | null {
  if (!remoteFile.startsWith(`${ROBOT_SHARE_ROOT}/`)) return null
  const name = remoteFile.slice(ROBOT_SHARE_ROOT.length + 1).split('/')[0]
  return name || null
}

function parseRobotType(stdout: string): string {
  const value =
    stdout
      .replace(/\r/g, '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .pop() ?? ''
  return ROBOT_TYPE.test(value) ? value : ''
}

/**
 * Pick the URDF that belongs to this robot: the description package named after
 * the robot type (e.g. `rp1` → `rp1_description`), else the default one.
 */
function pickUrdf(candidates: string[], robotType: string): string | null {
  if (!candidates.length) return null
  const base = robotType.split('_')[0]
  const preferred = base ? `${base}_description` : PREFERRED_PACKAGE
  const rank = (path: string): number => {
    let score = 0
    if (packageOf(path) === preferred) score -= 10
    if (/\/urdf\//.test(path)) score -= 2
    return score * 1000 + path.length
  }
  return [...candidates].sort((a, b) => rank(a) - rank(b))[0]
}

function parseUrdfCandidates(stdout: string): string[] {
  return stdout
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith(`${ROBOT_SHARE_ROOT}/`))
}

/**
 * URDFs on the robot may reference meshes by absolute path. Express those as
 * package:// so they resolve against the pulled package folders.
 */
export function rewriteRobotPaths(text: string): string {
  const root = ROBOT_SHARE_ROOT.replace(/\//g, '\\/')
  return text.replace(
    new RegExp(`(filename\\s*=\\s*["'])(?:file://)?${root}/`, 'gi'),
    '$1package://'
  )
}

function referencedPackages(text: string): string[] {
  const found = new Set<string>()
  for (const match of text.matchAll(/package:\/\/([A-Za-z0-9._-]+)\//g)) found.add(match[1])
  return [...found]
}

async function pullDirectory(
  adbPath: string,
  serial: string,
  remote: string,
  localParent: string
): Promise<{ ok: boolean; message: string }> {
  const result = await runAdb(
    adbPath,
    ['-s', serial, 'pull', remote, localParent],
    PULL_TIMEOUT_MS,
    16 * 1024 * 1024
  )
  const text = (result.stderr || result.stdout || result.error || '').replace(/\r/g, '').trim()
  return { ok: result.ok, message: text.split('\n').slice(-2).join(' ').slice(0, 300) }
}

interface LocalModelContext {
  transport: 'adb' | 'ssh'
  serial: string
  remoteUrdf: string
  candidates: number
  localRoot: string
  pulled: Set<string>
  downloadPackage: (name: string) => Promise<void>
}

/** Common post-download step: rewrite absolute mesh paths, fetch extra packages, count files. */
async function finalizeLocalModel(context: LocalModelContext): Promise<RobotModelFetchResult> {
  const { transport, serial, remoteUrdf, candidates, localRoot, pulled, downloadPackage } = context
  const localUrdf = join(localRoot, ...remoteUrdf.split('/').slice(ROOT_DEPTH))
  let text: string
  try {
    text = await readFile(localUrdf, 'utf8')
  } catch {
    throw new Error(`从机器人复制模型后没有找到 ${localUrdf}，请检查板端目录结构`)
  }
  const rewritten = rewriteRobotPaths(text)
  if (rewritten !== text) {
    text = rewritten
    await writeFile(localUrdf, text, 'utf8')
  }

  const warnings: string[] = []
  for (const name of referencedPackages(text)) {
    if (pulled.has(name)) continue
    pulled.add(name)
    try {
      await downloadPackage(name)
    } catch (error) {
      warnings.push(`未能从机器人复制依赖包 ${name}：${errorMessage(error)}`)
    }
  }

  let fileCount = 0
  const walk = async (directory: string): Promise<void> => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.isDirectory()) await walk(join(directory, entry.name))
      else fileCount += 1
    }
  }
  await walk(localRoot).catch(() => undefined)

  await appendLog({
    level: 'success',
    scope: transport === 'ssh' ? 'ssh' : 'adb',
    message: `已从机器人读取模型：${remoteUrdf}`,
    detail: `${transport === 'ssh' ? 'SSH' : 'ADB'} ${serial}，复制 ${fileCount} 个文件到 ${localRoot}`
  })

  return {
    transport,
    serial,
    remoteUrdf,
    localRoot,
    urdfPath: localUrdf,
    fileCount,
    candidates,
    warnings
  }
}

/**
 * Read the robot description from a USB/ADB-connected robot: locate the URDF
 * below /opt/roboparty/share, copy the owning ROS package(s) with `adb pull`
 * into a local cache and return the local URDF path for the normal loader.
 */
export async function fetchRobotModel(preferredSerial?: string): Promise<RobotModelFetchResult> {
  const scan = await scanAdbDevices()
  if (!scan.available || !scan.adbPath) {
    throw new Error('未找到 adb，请先完成环境诊断。无线连接请使用上方的 SSH 连接。')
  }
  const ready = scan.devices.filter((device) => device.state === 'device')
  const device =
    ready.find((item) => item.serial === preferredSerial) ??
    ready.find((item) => item.transport === 'USB') ??
    ready[0]
  if (!device) {
    throw new Error('没有已连接的 USB ADB 机器人；无线连接请在页面上方通过 SSH 连接。')
  }
  const adbPath = scan.adbPath

  const found = await runAdb(
    adbPath,
    [
      '-s',
      device.serial,
      'shell',
      `PATH=/usr/sbin:/usr/bin:/sbin:/bin:$PATH find ${shellQuote(
        ROBOT_SHARE_ROOT
      )} -maxdepth 6 -iname '*.urdf' 2>/dev/null`
    ],
    20000
  )
  const candidates = parseUrdfCandidates(found.stdout)
  const typeResult = await runAdb(
    adbPath,
    [
      '-s',
      device.serial,
      'shell',
      `PATH=/usr/sbin:/usr/bin:/sbin:/bin:$PATH; ${ROBOT_TYPE_COMMAND}`
    ],
    10000
  )
  const remoteUrdf = pickUrdf(candidates, parseRobotType(typeResult.stdout))
  if (!remoteUrdf) {
    throw new Error(
      `在机器人 ${ROBOT_SHARE_ROOT} 下没有找到 .urdf 文件（${device.serial}）。请确认已安装机器人的描述包（如 ${PREFERRED_PACKAGE}）。`
    )
  }
  const mainPackage = packageOf(remoteUrdf)
  if (!mainPackage) throw new Error(`无法识别 URDF 所在的 ROS 包：${remoteUrdf}`)

  const localRoot = join(cacheRoot(), safeName(device.serial))
  await rm(localRoot, { recursive: true, force: true })
  await mkdir(localRoot, { recursive: true })

  const pulled = new Set<string>()
  const downloadPackage = async (name: string): Promise<void> => {
    pulled.add(name)
    const result = await pullDirectory(
      adbPath,
      device.serial,
      posix.join(ROBOT_SHARE_ROOT, name),
      localRoot
    )
    if (!result.ok) throw new Error(result.message || 'adb pull 出错')
  }

  try {
    await downloadPackage(mainPackage)
  } catch (error) {
    throw new Error(`从机器人复制 ${mainPackage} 失败：${errorMessage(error)}`)
  }

  return finalizeLocalModel({
    transport: 'adb',
    serial: device.serial,
    remoteUrdf,
    candidates: candidates.length,
    localRoot,
    pulled,
    downloadPackage
  })
}

interface SshTunnelError extends Error {
  level?: string
  code?: string
}

function mapSshConnectError(
  error: SshTunnelError,
  host: string,
  port: number,
  username: string
): Error {
  const text = error.message || String(error)
  if (error.level === 'client-authentication' || /authentication/i.test(text)) {
    return new Error(`SSH 认证失败：用户名或密码不正确（${username}@${host}:${port}）。`)
  }
  if (error.code === 'ECONNREFUSED') {
    return new Error(`SSH 连接被拒绝（${host}:${port}）：请确认机器人已开启 SSH 服务。`)
  }
  if (error.code === 'ETIMEDOUT') {
    return new Error(`SSH 连接超时（${host}:${port}）：请确认机器人与电脑在同一网络且 IP 正确。`)
  }
  if (error.code === 'ENOTFOUND' || error.code === 'EAI_AGAIN') {
    return new Error(`找不到主机 ${host}，请检查 IP 或主机名是否正确。`)
  }
  return new Error(`SSH 连接 ${host}:${port} 失败：${text}`)
}

export function openSshConnection(
  host: string,
  port: number,
  username: string,
  password: string
): Promise<SshClient> {
  return new Promise((resolve, reject) => {
    const client = new SshClient()
    let settled = false
    const onError = (error: SshTunnelError): void => {
      if (settled) return
      settled = true
      client.removeAllListeners()
      client.end()
      reject(mapSshConnectError(error, host, port, username))
    }
    client.on('error', onError)
    client.once('ready', () => {
      if (settled) return
      settled = true
      client.removeListener('error', onError)
      client.on('error', () => undefined)
      resolve(client)
    })
    client.once('close', () => {
      if (!settled) onError(new Error('SSH 连接在认证完成前被关闭'))
    })
    client.connect({
      host,
      port,
      username,
      password,
      readyTimeout: SSH_READY_TIMEOUT_MS,
      keepaliveInterval: 5000,
      keepaliveCountMax: 3
    })
  })
}

interface SshExecResult {
  code: number | null
  stdout: string
  stderr: string
}

function execSsh(client: SshClient, command: string, timeoutMs = 20000): Promise<SshExecResult> {
  return new Promise((resolve, reject) => {
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      reject(new Error('SSH 命令执行超时'))
    }, timeoutMs)
    client.exec(command, (error, stream) => {
      if (error) {
        clearTimeout(timer)
        if (!settled) {
          settled = true
          reject(error)
        }
        return
      }
      let stdout = ''
      let stderr = ''
      stream.on('data', (chunk: Buffer) => {
        if (stdout.length < 1024 * 1024) stdout += chunk.toString('utf8')
      })
      stream.stderr.on('data', (chunk: Buffer) => {
        if (stderr.length < 65536) stderr += chunk.toString('utf8')
      })
      stream.on('error', (streamError: Error) => {
        clearTimeout(timer)
        if (!settled) {
          settled = true
          reject(streamError)
        }
      })
      stream.on('close', (code: number | null) => {
        clearTimeout(timer)
        if (settled) return
        settled = true
        resolve({ code, stdout, stderr })
      })
    })
  })
}

/** Stream `tar -czf - <package>` over SSH into a temp archive and extract it locally. */
async function downloadSshPackage(client: SshClient, packageName: string, localRoot: string): Promise<void> {
  if (!PACKAGE_NAME.test(packageName)) {
    throw new Error(`非法的 ROS 包名：${packageName}`)
  }
  const command = `PATH=/usr/sbin:/usr/bin:/sbin:/bin:$PATH tar -C ${shellQuote(
    ROBOT_SHARE_ROOT
  )} -czf - -- ${shellQuote(packageName)}`
  const archivePath = join(app.getPath('temp'), `rp-ssh-${randomUUID()}.tar.gz`)

  try {
    await new Promise<void>((resolve, reject) => {
      let settled = false
      const fail = (error: Error): void => {
        if (settled) return
        settled = true
        reject(error)
      }
      client.exec(command, (error, stream) => {
        if (error) {
          fail(error)
          return
        }
        const output = createWriteStream(archivePath)
        let stderr = ''
        let code: number | null = null
        let remoteClosed = false
        let outputClosed = false
        const finish = (): void => {
          if (settled || !remoteClosed || !outputClosed) return
          if (code === 0) {
            settled = true
            resolve()
          } else {
            settled = true
            reject(new Error(stderr.trim() || `tar 打包 ${packageName} 失败（退出码 ${code}）`))
          }
        }
        stream.stderr.on('data', (chunk: Buffer) => {
          stderr = (stderr + chunk.toString('utf8')).slice(-4000)
        })
        stream.on('error', (streamError: Error) => {
          output.destroy()
          fail(streamError)
        })
        output.on('error', (writeError: Error) => fail(writeError))
        stream.on('close', (exitCode: number | null) => {
          code = exitCode ?? 1
          remoteClosed = true
          finish()
        })
        output.on('close', () => {
          outputClosed = true
          finish()
        })
        stream.pipe(output)
      })
    })
    await extractTar({ file: archivePath, cwd: localRoot, strict: true })
  } finally {
    await rm(archivePath, { force: true }).catch(() => undefined)
  }
}

/**
 * Read the robot description over SSH (username + password). Uses the same
 * remote paths and local cache layout as the USB ADB path; no adb connect and
 * no ADB authorization are required for wireless model reading.
 */
export async function fetchRobotModelViaSsh(
  input: SshModelFetchRequest
): Promise<RobotModelFetchResult> {
  if (!input || typeof input !== 'object') throw new Error('SSH 连接参数无效')
  const username = String(input.username ?? '').trim()
  const password = String(input.password ?? '')
  if (!username) throw new Error('请输入 SSH 用户名')
  if (!password) throw new Error('请输入 SSH 密码')

  const address = normalizeSshAddress(input.address)
  if (!address) {
    throw new Error('IP 地址格式无效，请输入 IP 或“IP:端口”，例如 192.168.1.20 或 192.168.1.20:22。')
  }
  const split = address.lastIndexOf(':')
  const host = address.slice(0, split)
  const port = Number(address.slice(split + 1))
  const serial = `${username}@${address}`
  const client = await openSshConnection(host, port, username, password)

  try {
    const found = await execSsh(
      client,
      `PATH=/usr/sbin:/usr/bin:/sbin:/bin:$PATH find ${shellQuote(
        ROBOT_SHARE_ROOT
      )} -maxdepth 6 -iname '*.urdf' 2>/dev/null`,
      20000
    )
    const candidates = parseUrdfCandidates(found.stdout)
    const typeResult = await execSsh(
      client,
      `PATH=/usr/sbin:/usr/bin:/sbin:/bin:$PATH; ${ROBOT_TYPE_COMMAND}`,
      10000
    )
    const remoteUrdf = pickUrdf(candidates, parseRobotType(typeResult.stdout))
    if (!remoteUrdf) {
      const detail = found.stderr.trim() ? `（${found.stderr.trim().slice(0, 160)}）` : ''
      throw new Error(
        `已通过 SSH 登录 ${serial}，但在 ${ROBOT_SHARE_ROOT} 下没有找到 .urdf 文件${detail}。请确认已安装机器人的描述包（如 ${PREFERRED_PACKAGE}）。`
      )
    }
    const mainPackage = packageOf(remoteUrdf)
    if (!mainPackage) throw new Error(`无法识别 URDF 所在的 ROS 包：${remoteUrdf}`)

    const localRoot = join(cacheRoot(), safeName(serial))
    await rm(localRoot, { recursive: true, force: true })
    await mkdir(localRoot, { recursive: true })

    const pulled = new Set<string>()
    const downloadPackage = async (name: string): Promise<void> => {
      pulled.add(name)
      await downloadSshPackage(client, name, localRoot)
    }

    try {
      await downloadPackage(mainPackage)
    } catch (error) {
      throw new Error(`通过 SSH 复制 ${mainPackage} 失败：${errorMessage(error)}`)
    }

    return await finalizeLocalModel({
      transport: 'ssh',
      serial,
      remoteUrdf,
      candidates: candidates.length,
      localRoot,
      pulled,
      downloadPackage
    })
  } finally {
    client.end()
  }
}
