import { execFile } from 'node:child_process'
import { performance } from 'node:perf_hooks'
import type { AdbActionResult, AdbDevice, AdbScanResult } from '../shared/types'
import { resolveExecutable } from './environment'

export interface AdbCommandResult {
  ok: boolean
  stdout: string
  stderr: string
  error: string | null
  code: number | null
}

export function runAdb(
  adbPath: string,
  args: string[],
  timeout = 15000
): Promise<AdbCommandResult> {
  return new Promise((resolve) => {
    execFile(
      adbPath,
      args,
      {
        windowsHide: true,
        timeout,
        maxBuffer: 2 * 1024 * 1024,
        encoding: 'utf8'
      },
      (error, stdout, stderr) => {
        const code =
          error && typeof (error as NodeJS.ErrnoException & { code?: number }).code === 'number'
            ? ((error as NodeJS.ErrnoException & { code?: number }).code ?? null)
            : error
              ? 1
              : 0
        resolve({
          ok: !error,
          code,
          stdout: String(stdout ?? ''),
          stderr: String(stderr ?? ''),
          error: error ? error.message : null
        })
      }
    )
  })
}

function cleanText(value: string): string {
  return value.replace(/\r/g, '').trim()
}

/** `adb connect` 建立的 TCP 传输，序列号永远是 `主机:端口`。 */
const TCP_SERIAL = /^[^\s:]+:\d{1,5}$/
const EMULATOR_SERIAL = /^emulator-\d+$/i

/**
 * `adb devices -l` 不一定输出 `usb:` 字段（部分 Windows 驱动下的板卡只输出
 * 序列号、状态与 transport_id）。TCP 传输的序列号必然是 `主机:端口`，因此按
 * 序列号格式判断比依赖 `usb:` 字段可靠。
 */
function resolveTransport(serial: string, usbAttribute: string | undefined): string | null {
  if (usbAttribute) return 'USB'
  if (TCP_SERIAL.test(serial)) return '网络'
  if (EMULATOR_SERIAL.test(serial)) return null
  return 'USB'
}

function parseDevices(output: string): AdbDevice[] {
  const devices: AdbDevice[] = []

  for (const rawLine of output.split('\n')) {
    const line = rawLine.trim()
    if (!line) continue
    if (line.startsWith('List of devices') || line.startsWith('*')) continue

    const parts = line.split(/\s+/)
    if (parts.length < 2) continue
    const [serial, state, ...rest] = parts

    const attributes: Record<string, string> = {}
    for (const chunk of rest) {
      const separator = chunk.indexOf(':')
      if (separator <= 0) continue
      attributes[chunk.slice(0, separator)] = chunk.slice(separator + 1)
    }

    const model = attributes.model ? attributes.model.replace(/_/g, ' ') : null
    const product = attributes.product ? attributes.product.replace(/_/g, ' ') : null
    const transport = resolveTransport(serial, attributes.usb)

    devices.push({
      serial,
      state,
      model,
      product,
      transport,
      description: model || product || serial
    })
  }

  return devices
}

/**
 * 部分 adb 版本不会在 `devices -l` 里带 model/product，这里向板端补一次只读
 * `getprop`，让界面显示可读的板卡名称。失败时保持序列号不变。
 */
async function fillDeviceDescription(adbPath: string, device: AdbDevice): Promise<void> {
  if (device.state !== 'device' || (device.model && device.product)) return
  const result = await runAdb(
    adbPath,
    ['-s', device.serial, 'shell', 'getprop ro.product.model; getprop ro.product.name'],
    6000
  )
  if (!result.ok) return
  const [model, product] = cleanText(result.stdout).split('\n').map((line) => line.trim())
  if (!device.model && model) device.model = model
  if (!device.product && product) device.product = product
  device.description = device.model || device.product || device.serial
}

export async function scanAdbDevices(): Promise<AdbScanResult> {
  const checkedAt = new Date().toISOString()
  const adbPath = await resolveExecutable('adb')

  if (!adbPath) {
    return {
      available: false,
      checkedAt,
      devices: [],
      adbPath: null,
      error: '未在 PATH 中找到 adb，请先安装 Android Platform Tools。'
    }
  }

  const result = await runAdb(adbPath, ['devices', '-l'])
  if (!result.ok) {
    const detail = cleanText(result.stderr || result.stdout || result.error || '')
    return {
      available: true,
      checkedAt,
      devices: [],
      adbPath,
      error: detail ? detail.slice(0, 260) : 'adb devices 执行失败'
    }
  }

  const devices = parseDevices(result.stdout)
  await Promise.all(devices.map((device) => fillDeviceDescription(adbPath, device)))

  return { available: true, checkedAt, devices, adbPath, error: null }
}

function normalizeAddress(input: string): string | null {
  const address = String(input ?? '').trim()
  if (!/^[A-Za-z0-9][A-Za-z0-9.-]*:\d{1,5}$/.test(address)) return null
  const port = Number(address.split(':').pop())
  if (!Number.isFinite(port) || port < 1 || port > 65535) return null
  return address
}

function commandMessage(result: AdbCommandResult, fallback: string): string {
  const text = cleanText(result.stdout || result.stderr || result.error || '')
  return text ? text.slice(0, 320) : fallback
}

export async function connectAdb(addressInput: string): Promise<AdbActionResult> {
  const checkedAt = new Date().toISOString()
  const address = normalizeAddress(addressInput)
  if (!address) {
    return {
      ok: false,
      message: '请输入“主机:端口”格式的地址，例如 192.168.1.20:5555。',
      checkedAt
    }
  }

  const adbPath = await resolveExecutable('adb')
  if (!adbPath) {
    return { ok: false, message: '未找到 adb，请先完成环境诊断。', checkedAt }
  }

  const result = await runAdb(adbPath, ['connect', address], 20000)
  const message = commandMessage(result, result.ok ? '已执行 adb connect' : '连接失败')
  const ok = result.ok && /connected to/i.test(`${result.stdout}\n${result.stderr}`)

  return {
    ok,
    message: ok ? `已连接 ${address}` : message || `无法连接 ${address}`,
    checkedAt
  }
}

export async function disconnectAdb(addressInput?: string): Promise<AdbActionResult> {
  const checkedAt = new Date().toISOString()
  const adbPath = await resolveExecutable('adb')
  if (!adbPath) {
    return { ok: false, message: '未找到 adb，请先完成环境诊断。', checkedAt }
  }

  let args = ['disconnect']
  if (addressInput) {
    const address = normalizeAddress(addressInput)
    if (!address) {
      return { ok: false, message: '断开地址格式无效。', checkedAt }
    }
    args = ['disconnect', address]
  }

  const started = performance.now()
  const result = await runAdb(adbPath, args, 12000)
  const elapsed = Math.round(performance.now() - started)
  if (!result.ok) {
    return {
      ok: false,
      message: commandMessage(result, `adb disconnect 执行失败（${elapsed} ms）`),
      checkedAt
    }
  }

  return {
    ok: true,
    message: commandMessage(result, '已断开 ADB 连接'),
    checkedAt
  }
}
