import { app } from 'electron'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { WirelessAddressRecord } from '../shared/types'
import { normalizeSshAddress } from '../shared/wireless'
import { appendLog } from './logger'

const MAX_RECORDS = 200
const FILE_VERSION = 1

interface WirelessAddressFile {
  version: number
  addresses: WirelessAddressRecord[]
}

/** Serialize read-modify-write cycles so concurrent scans cannot drop records. */
let writeQueue: Promise<unknown> = Promise.resolve()

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = writeQueue.then(task, task)
  writeQueue = run.then(
    () => undefined,
    () => undefined
  )
  return run
}

export function wirelessAddressesFilePath(): string {
  return join(app.getPath('userData'), 'wireless-addresses.json')
}

/**
 * History now stores SSH endpoints (default port 22). Early builds saved ADB
 * endpoints with the default 5555 port; migrate those to SSH default port 22
 * while keeping the original firstRecordedAt timestamp.
 */
function normalizeHistoryAddress(input: string): string | null {
  const raw = String(input ?? '').trim()
  if (!raw) return null
  const legacyAdb = /^([A-Za-z0-9][A-Za-z0-9.-]*):5555$/i.exec(raw)
  return legacyAdb ? normalizeSshAddress(legacyAdb[1]) : normalizeSshAddress(raw)
}

function toIsoTimestamp(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null
  const time = new Date(value).getTime()
  return Number.isNaN(time) ? null : new Date(time).toISOString()
}

function sortRecords(records: WirelessAddressRecord[]): WirelessAddressRecord[] {
  return [...records].sort((a, b) => {
    const recent = b.lastSeenAt.localeCompare(a.lastSeenAt)
    if (recent !== 0) return recent
    return b.firstRecordedAt.localeCompare(a.firstRecordedAt)
  })
}

export function sanitizeWirelessAddressRecords(input: unknown): WirelessAddressRecord[] {
  if (!Array.isArray(input)) return []
  const byAddress = new Map<string, WirelessAddressRecord>()

  for (const entry of input) {
    if (!entry || typeof entry !== 'object') continue
    const raw = entry as Partial<WirelessAddressRecord>
    const address = normalizeHistoryAddress(typeof raw.address === 'string' ? raw.address : '')
    if (!address) continue
    const first = toIsoTimestamp(raw.firstRecordedAt) ?? toIsoTimestamp(raw.lastSeenAt)
    if (!first) continue
    let last = toIsoTimestamp(raw.lastSeenAt) ?? first
    if (last < first) last = first
    const key = address.toLowerCase()
    const existing = byAddress.get(key)
    if (existing) {
      if (first < existing.firstRecordedAt) existing.firstRecordedAt = first
      if (last > existing.lastSeenAt) existing.lastSeenAt = last
      continue
    }
    byAddress.set(key, { address, firstRecordedAt: first, lastSeenAt: last })
  }

  return sortRecords([...byAddress.values()]).slice(0, MAX_RECORDS)
}

async function readRecords(): Promise<WirelessAddressRecord[]> {
  try {
    const raw = await readFile(wirelessAddressesFilePath(), 'utf8')
    const parsed = JSON.parse(raw) as Partial<WirelessAddressFile> | WirelessAddressRecord[]
    const list = Array.isArray(parsed) ? parsed : parsed?.addresses
    return sanitizeWirelessAddressRecords(list)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      await appendLog({
        level: 'warn',
        scope: 'adb',
        message: '读取已保存的无线 IP 记录失败，已忽略损坏的文件',
        detail: String(error)
      })
    }
    return []
  }
}

async function writeRecords(records: WirelessAddressRecord[]): Promise<void> {
  const file = wirelessAddressesFilePath()
  await mkdir(dirname(file), { recursive: true })
  const payload: WirelessAddressFile = { version: FILE_VERSION, addresses: records }
  await writeFile(file, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
}

/** All remembered SSH endpoints, most recently used first. */
export function listWirelessAddresses(): Promise<WirelessAddressRecord[]> {
  return enqueue(readRecords)
}

/**
 * Remember a wireless address. The first time an address is seen is kept
 * forever; later calls only refresh `lastSeenAt`.
 */
export function saveWirelessAddress(
  input: string,
  at: string | Date = new Date()
): Promise<WirelessAddressRecord[]> {
  return enqueue(async () => {
    const address = normalizeHistoryAddress(input)
    if (!address) {
      throw new Error('IP 地址格式无效，请输入 IP 或“IP:端口”，例如 192.168.1.20 或 192.168.1.20:22。')
    }
    const rawTimestamp = at instanceof Date ? at.toISOString() : at
    const timestamp = toIsoTimestamp(rawTimestamp) ?? new Date().toISOString()
    const records = await readRecords()
    const key = address.toLowerCase()
    const existing = records.find((record) => record.address.toLowerCase() === key)
    if (existing) {
      if (timestamp > existing.lastSeenAt) existing.lastSeenAt = timestamp
    } else {
      records.push({ address, firstRecordedAt: timestamp, lastSeenAt: timestamp })
      await appendLog({
        level: 'success',
        scope: 'adb',
        message: `已记住无线 IP（SSH）：${address}`,
        detail: `首次记录时间 ${timestamp}`
      })
    }
    const next = sortRecords(records).slice(0, MAX_RECORDS)
    await writeRecords(next)
    return next
  })
}

export function forgetWirelessAddress(input: string): Promise<WirelessAddressRecord[]> {
  return enqueue(async () => {
    const address = normalizeHistoryAddress(input)
    if (!address) return readRecords()
    const records = await readRecords()
    const next = records.filter((record) => record.address.toLowerCase() !== address.toLowerCase())
    if (next.length !== records.length) {
      await writeRecords(next)
      await appendLog({
        level: 'info',
        scope: 'adb',
        message: `已移除已记住的无线 IP（SSH）：${address}`
      })
    }
    return next
  })
}