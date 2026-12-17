import type { LogLevel, ReportKind, TransportId } from '@shared/types'

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function asDate(input: string | number | Date): Date | null {
  const date = input instanceof Date ? input : new Date(input)
  return Number.isNaN(date.getTime()) ? null : date
}

export function formatDateTime(input: string | number | Date | null | undefined): string {
  if (input === null || input === undefined) return '—'
  const date = asDate(input)
  if (!date) return '—'
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`
}

export function formatClock(input: string | number | Date | null | undefined): string {
  if (input === null || input === undefined) return '—'
  const date = asDate(input)
  if (!date) return '—'
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

export function formatFullDateTime(input: string | number | Date | null | undefined): string {
  if (input === null || input === undefined) return '—'
  const date = asDate(input)
  if (!date) return '—'
  return `${formatDateTime(date)}:${pad(date.getSeconds())}`
}

export function formatRelative(input: string | number | Date | null | undefined): string {
  if (input === null || input === undefined) return '—'
  const date = asDate(input)
  if (!date) return '—'
  const diff = Date.now() - date.getTime()
  if (diff < 0) return '刚刚'
  const seconds = Math.floor(diff / 1000)
  if (seconds < 60) return '刚刚'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days} 天前`
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(
    date.getMinutes()
  )}`
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`
}

export function fileTimestamp(date = new Date()): string {
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(
    date.getHours()
  )}${pad(date.getMinutes())}`
}

export function reportKindLabel(kind: ReportKind | string): string {
  if (kind === 'environment') return '环境诊断'
  if (kind === 'firmware-plan') return '烧录计划'
  return '其他报告'
}

export function logLevelLabel(level: LogLevel): string {
  switch (level) {
    case 'success':
      return '成功'
    case 'warn':
      return '警告'
    case 'error':
      return '错误'
    default:
      return '信息'
  }
}

export function transportLabel(transport: TransportId | string): string {
  if (transport === 'serial') return '串口'
  if (transport === 'can') return 'CAN FD'
  return 'ADB'
}

export function adbStateLabel(state: string): string {
  switch (state) {
    case 'device':
      return '在线'
    case 'unauthorized':
      return '待授权'
    case 'offline':
      return '离线'
    case 'connecting':
      return '连接中'
    case 'recovery':
      return '恢复模式'
    case 'sideload':
      return '侧载模式'
    default:
      return state || '未知'
  }
}

export function shortHash(value: string, length = 12): string {
  if (!value) return '—'
  return value.length > length ? `${value.slice(0, length)}…` : value
}

export function clampText(value: string, length = 64): string {
  if (!value) return ''
  return value.length > length ? `${value.slice(0, length)}…` : value
}

export function workspaceName(path: string | null | undefined): string {
  if (!path) return '未设置'
  const parts = path.split(/[\\/]/).filter(Boolean)
  return parts.length ? parts[parts.length - 1] : path
}
