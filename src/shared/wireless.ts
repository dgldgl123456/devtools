/**
 * Helpers shared by the main process, preload and renderer for wireless ADB
 * addresses. Kept dependency-free so every process can import it.
 */

export const DEFAULT_WIRELESS_ADB_PORT = 5555

const WIRELESS_ADDRESS = /^([A-Za-z0-9][A-Za-z0-9.-]*)(?::(\d{1,5}))?$/

/**
 * Normalize a user supplied wireless address.
 * Accepts both "host:port" and a bare IP/hostname (default port 5555).
 */
export function normalizeWirelessAddress(input: string): string | null {
  const raw = String(input ?? '').trim()
  if (!raw) return null
  const match = WIRELESS_ADDRESS.exec(raw)
  if (!match) return null
  const host = match[1]
  const port = match[2] === undefined ? DEFAULT_WIRELESS_ADB_PORT : Number(match[2])
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null
  return `${host}:${port}`
}

export function sameWirelessAddress(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}