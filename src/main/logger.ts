import { app } from 'electron'
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { LogEntry, LogLevel } from '../shared/types'

let writeQueue: Promise<void> = Promise.resolve()

export function logsDirectory(): string {
  return join(app.getPath('userData'), 'logs')
}

export function logFilePath(): string {
  return join(logsDirectory(), 'app.log')
}

export function appendLog(input: Omit<LogEntry, 'time'> & { time?: string }): Promise<void> {
  const entry: LogEntry = {
    time: input.time ?? new Date().toISOString(),
    level: input.level,
    scope: input.scope,
    message: input.message,
    ...(input.detail ? { detail: input.detail } : {})
  }

  writeQueue = writeQueue
    .then(async () => {
      await mkdir(logsDirectory(), { recursive: true })
      await appendFile(logFilePath(), `${JSON.stringify(entry)}\n`, 'utf8')
      // Keep a lightweight trace in the terminal when running in dev.
      console.log(`[${entry.level}] [${entry.scope}] ${entry.message}`)
    })
    .catch((error) => {
      console.error('[logger] failed to append log entry', error)
    })

  return writeQueue
}

export async function readLogs(limit = 200, retentionDays = 14): Promise<LogEntry[]> {
  const safeLimit = Math.min(Math.max(Number(limit) || 200, 1), 2000)
  let raw = ''

  try {
    raw = await readFile(logFilePath(), 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }

  const cutoff = retentionDays > 0 ? Date.now() - retentionDays * 24 * 60 * 60 * 1000 : 0
  const entries: LogEntry[] = []

  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue
    try {
      const entry = JSON.parse(line) as LogEntry
      if (!entry.time || !entry.message) continue
      if (cutoff && new Date(entry.time).getTime() < cutoff) continue
      entries.push(entry)
    } catch {
      // Ignore a damaged line instead of breaking the whole log viewer.
    }
  }

  return entries.slice(-safeLimit).reverse()
}

export async function clearLogs(): Promise<void> {
  writeQueue = writeQueue
    .then(async () => {
      await mkdir(logsDirectory(), { recursive: true })
      await writeFile(logFilePath(), '', 'utf8')
    })
    .catch((error) => {
      console.error('[logger] failed to clear log file', error)
    })
  await writeQueue
}

export function normalizeLogLevel(value: unknown): LogLevel {
  return value === 'success' || value === 'warn' || value === 'error' ? value : 'info'
}
