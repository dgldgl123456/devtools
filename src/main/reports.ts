import { randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, stat, unlink, writeFile } from 'node:fs/promises'
import { basename, join, resolve, sep } from 'node:path'
import type {
  ReportDocument,
  ReportKind,
  ReportRecord,
  SaveReportPayload
} from '../shared/types'
import { app } from 'electron'

const REPORT_KINDS: ReportKind[] = ['environment', 'firmware-plan']

export function reportsDirectory(): string {
  return join(app.getPath('userData'), 'reports')
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function dateStamp(date = new Date()): string {
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(
    date.getHours()
  )}${pad(date.getMinutes())}${pad(date.getSeconds())}`
}

function ensureReportPath(filePath: string): string {
  if (typeof filePath !== 'string' || !filePath.trim()) {
    throw new Error('报告路径为空')
  }
  const base = resolve(reportsDirectory())
  const target = resolve(filePath)
  if (target !== base && !target.startsWith(`${base}${sep}`)) {
    throw new Error('不允许访问报告目录之外的文件')
  }
  return target
}

function isReportKind(value: unknown): value is ReportKind {
  return REPORT_KINDS.includes(value as ReportKind)
}

function documentToRecord(document: ReportDocument, filePath: string, size: number): ReportRecord {
  return {
    id: document.id,
    name: document.name,
    kind: document.kind,
    summary: document.summary || '',
    createdAt: document.createdAt,
    size,
    fileName: basename(filePath),
    filePath
  }
}

async function readRecord(filePath: string): Promise<ReportRecord | null> {
  try {
    const raw = await readFile(filePath, 'utf8')
    const document = JSON.parse(raw) as ReportDocument
    if (
      document.format !== 'roboparty-toolchain-report' ||
      !document.id ||
      !document.name ||
      !isReportKind(document.kind) ||
      !document.createdAt
    ) {
      return null
    }
    const info = await stat(filePath)
    return documentToRecord(document, filePath, info.size)
  } catch {
    return null
  }
}

export async function listReports(): Promise<ReportRecord[]> {
  await mkdir(reportsDirectory(), { recursive: true })
  const entries = await readdir(reportsDirectory(), { withFileTypes: true })
  const records: ReportRecord[] = []

  await Promise.all(
    entries
      .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.json'))
      .map(async (entry) => {
        const record = await readRecord(join(reportsDirectory(), entry.name))
        if (record) records.push(record)
      })
  )

  return records.sort(
    (left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()
  )
}

export async function saveReport(payload: SaveReportPayload): Promise<ReportRecord> {
  if (!payload || typeof payload.name !== 'string' || !payload.name.trim()) {
    throw new Error('报告名称不能为空')
  }
  if (!isReportKind(payload.kind)) {
    throw new Error('不支持的报告类型')
  }

  const createdAt = new Date()
  const id = randomUUID()
  const document: ReportDocument = {
    format: 'roboparty-toolchain-report',
    formatVersion: 1,
    id,
    name: payload.name.trim().slice(0, 120),
    kind: payload.kind,
    summary: typeof payload.summary === 'string' ? payload.summary.slice(0, 400) : '',
    createdAt: createdAt.toISOString(),
    data: payload.data ?? null
  }
  const content = `${JSON.stringify(document, null, 2)}\n`
  const fileName = `${payload.kind}-${dateStamp(createdAt)}-${id.slice(0, 6)}.json`
  const filePath = join(reportsDirectory(), fileName)

  await mkdir(reportsDirectory(), { recursive: true })
  await writeFile(filePath, content, 'utf8')
  return documentToRecord(document, filePath, Buffer.byteLength(content, 'utf8'))
}

export async function readReport(filePath: string): Promise<ReportDocument> {
  const target = ensureReportPath(filePath)
  const raw = await readFile(target, 'utf8')
  const document = JSON.parse(raw) as ReportDocument
  if (document.format !== 'roboparty-toolchain-report') {
    throw new Error('报告格式无效')
  }
  return document
}

export async function deleteReport(filePath: string): Promise<void> {
  const target = ensureReportPath(filePath)
  await unlink(target)
}

export { ensureReportPath }
