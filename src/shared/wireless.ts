/**
 * Helpers shared by the main process, preload and renderer for wireless ADB
 * addresses. Kept dependency-free so every process can import it.
 */

export const DEFAULT_WIRELESS_ADB_PORT = 5555
export const DEFAULT_SSH_PORT = 22

const WIRELESS_ADDRESS = /^([A-Za-z0-9][A-Za-z0-9.-]*)(?::(\d{1,5}))?$/

function normalizeAddress(input: string, defaultPort: number): string | null {
  const raw = String(input ?? '').trim()
  if (!raw) return null
  const match = WIRELESS_ADDRESS.exec(raw)
  if (!match) return null
  const host = match[1]
  const port = match[2] === undefined ? defaultPort : Number(match[2])
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null
  return `${host}:${port}`
}

/**
 * Normalize an ADB-over-Wi-Fi address.
 * Accepts both "host:port" and a bare IP/hostname (default port 5555).
 */
export function normalizeWirelessAddress(input: string): string | null {
  return normalizeAddress(input, DEFAULT_WIRELESS_ADB_PORT)
}

/**
 * Normalize an SSH endpoint used by the wireless robot connection.
 * Accepts both "host:port" and a bare IP/hostname (default port 22).
 */
export function normalizeSshAddress(input: string): string | null {
  return normalizeAddress(input, DEFAULT_SSH_PORT)
}

export function sameWirelessAddress(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}