import { app } from 'electron'
import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { copyFile, mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import {
  KNOWLEDGE_CATEGORIES,
  type KnowledgeCategory,
  type KnowledgeDocument,
  type KnowledgeImportResult,
  type KnowledgePreview,
  type KnowledgePreviewKind,
  type KnowledgeSkippedFile
} from '../shared/types'

/** Largest source file that is accepted by an import. */
export const KNOWLEDGE_MAX_FILE_BYTES = 100 * 1024 * 1024

const MAX_IMPORT_FILES = 50
const MAX_TEXT_PREVIEW_BYTES = 2 * 1024 * 1024
const MAX_BINARY_PREVIEW_BYTES = 48 * 1024 * 1024
const MAX_DOCX_BYTES = 32 * 1024 * 1024
const MAX_ZIP_ENTRY_BYTES = 64 * 1024 * 1024

const ID_PATTERN = /^[0-9a-f-]{36}$/i
const EXTENSION_PATTERN = /^[a-z0-9]+$/

const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'csv',
  'tsv',
  'json',
  'yaml',
  'yml',
  'xml',
  'html',
  'htm',
  'log',
  'ini',
  'cfg',
  'conf',
  'c',
  'h',
  'cpp',
  'hpp',
  'py'
])

const IMAGE_MIME_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  svg: 'image/svg+xml'
}

/** Stored without an in-app viewer; kept so vendor documents are not rejected. */
const ARCHIVE_DOCUMENT_EXTENSIONS = new Set(['doc', 'xls', 'xlsx', 'ppt', 'pptx'])

interface KnowledgeRecord extends KnowledgeDocument {
  sha256: string
  /** `<id>.<extension>` inside `files/<category>/`. */
  storedName: string
}

interface KnowledgeIndexFile {
  version: 1
  documents: KnowledgeRecord[]
}

let mutationQueue: Promise<unknown> = Promise.resolve()

/**
 * Index reads and writes must not interleave: two imports running at the same
 * time would otherwise overwrite each other's entries.
 */
function serialize<T>(task: () => Promise<T>): Promise<T> {
  const run = mutationQueue.then(task, task)
  mutationQueue = run.then(
    () => undefined,
    () => undefined
  )
  return run
}

export function knowledgeBaseDirectory(): string {
  return join(app.getPath('userData'), 'knowledge-base')
}

function indexFilePath(): string {
  return join(knowledgeBaseDirectory(), 'index.json')
}

function filesDirectory(category: KnowledgeCategory): string {
  return join(knowledgeBaseDirectory(), 'files', category)
}

function storedFilePath(record: KnowledgeRecord): string {
  return join(filesDirectory(record.category), record.storedName)
}

function isInsideOrEqual(root: string, target: string): boolean {
  const rel = resolve(root) === resolve(target) ? '' : relative(root, target)
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel))
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function previewKindFor(extension: string): KnowledgePreviewKind {
  if (extension === 'pdf') return 'pdf'
  if (extension === 'docx') return 'docx'
  if (IMAGE_MIME_TYPES[extension]) return 'image'
  if (TEXT_EXTENSIONS.has(extension)) return 'text'
  return 'none'
}

function isAllowedExtension(extension: string): boolean {
  return previewKindFor(extension) !== 'none' || ARCHIVE_DOCUMENT_EXTENSIONS.has(extension)
}

function toDocument(record: KnowledgeRecord): KnowledgeDocument {
  return {
    id: record.id,
    category: record.category,
    name: record.name,
    extension: record.extension,
    size: record.size,
    addedAt: record.addedAt,
    previewKind: previewKindFor(record.extension)
  }
}

function sortDocuments(records: KnowledgeRecord[]): KnowledgeDocument[] {
  return records
    .map(toDocument)
    .sort((left, right) => right.addedAt.localeCompare(left.addedAt))
}

function isValidRecord(value: unknown): value is KnowledgeRecord {
  if (!value || typeof value !== 'object') return false
  const record = value as Partial<KnowledgeRecord>
  if (typeof record.id !== 'string' || !ID_PATTERN.test(record.id)) return false
  if (!KNOWLEDGE_CATEGORIES.includes(record.category as KnowledgeCategory)) return false
  if (typeof record.name !== 'string' || !record.name) return false
  if (typeof record.sha256 !== 'string' || !record.sha256) return false
  if (typeof record.extension !== 'string' || !EXTENSION_PATTERN.test(record.extension)) return false
  if (record.storedName !== `${record.id}.${record.extension}`) return false
  if (typeof record.size !== 'number' || !Number.isFinite(record.size)) return false
  return typeof record.addedAt === 'string'
}

async function readIndex(): Promise<KnowledgeRecord[]> {
  let raw: string
  try {
    raw = await readFile(indexFilePath(), 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }

  let parsed: Partial<KnowledgeIndexFile>
  try {
    parsed = JSON.parse(raw) as Partial<KnowledgeIndexFile>
  } catch {
    throw new Error(`知识库索引损坏，无法读取：${indexFilePath()}`)
  }
  if (!Array.isArray(parsed.documents)) return []
  return parsed.documents.filter(isValidRecord)
}

async function writeIndex(records: KnowledgeRecord[]): Promise<void> {
  const file = indexFilePath()
  const temporary = `${file}.tmp`
  const payload: KnowledgeIndexFile = { version: 1, documents: records }
  await mkdir(knowledgeBaseDirectory(), { recursive: true })
  await writeFile(temporary, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
  await rename(temporary, file)
}

function hashFileSha256(filePath: string): Promise<string> {
  return new Promise((resolveHash, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(filePath)
    stream.on('error', reject)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('end', () => resolveHash(hash.digest('hex')))
  })
}

/**
 * Drops a trailing multi-byte sequence that was cut by the preview size limit,
 * so a truncated UTF-8 file is not mistaken for another encoding.
 */
function trimIncompleteUtf8Tail(buffer: Buffer): Buffer {
  let index = buffer.length - 1
  let continuation = 0
  while (index >= 0 && (buffer[index] & 0xc0) === 0x80 && continuation < 3) {
    index -= 1
    continuation += 1
  }
  if (index < 0) return buffer

  const lead = buffer[index]
  let expected = 0
  if ((lead & 0x80) === 0) expected = 0
  else if ((lead & 0xe0) === 0xc0) expected = 1
  else if ((lead & 0xf0) === 0xe0) expected = 2
  else if ((lead & 0xf8) === 0xf0) expected = 3
  else return buffer

  return buffer.length - index - 1 >= expected ? buffer : buffer.subarray(0, index)
}

/**
 * Protocol documents are often saved as UTF-8 or as GBK/GB18030 on Windows.
 * Fall back to GB18030 only when the bytes are not valid UTF-8.
 */
function decodeText(buffer: Buffer): string {
  const candidate = trimIncompleteUtf8Tail(buffer)
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(candidate)
  } catch {
    try {
      text = new TextDecoder('gb18030').decode(candidate)
    } catch {
      text = candidate.toString('utf8')
    }
  }
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
}

function decodeXmlEntities(value: string): string {
  return value.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos);/gi, (match, entity: string) => {
    const lower = entity.toLowerCase()
    if (lower === 'amp') return '&'
    if (lower === 'lt') return '<'
    if (lower === 'gt') return '>'
    if (lower === 'quot') return '"'
    if (lower === 'apos') return "'"
    const code = lower.startsWith('#x')
      ? Number.parseInt(lower.slice(2), 16)
      : Number.parseInt(lower.slice(1), 10)
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match
  })
}

/**
 * Reads one entry from a ZIP container using its central directory. Only the
 * stored and deflated methods are needed for OOXML documents.
 */
function readZipEntry(archive: Buffer, entryName: string): Buffer | null {
  const EOCD_SIGNATURE = 0x06054b50
  const CENTRAL_SIGNATURE = 0x02014b50
  const LOCAL_SIGNATURE = 0x04034b50
  if (archive.length < 22) throw new Error('不是有效的 ZIP 容器')

  let eocd = -1
  const earliest = Math.max(0, archive.length - 22 - 0xffff)
  for (let offset = archive.length - 22; offset >= earliest; offset -= 1) {
    if (archive.readUInt32LE(offset) === EOCD_SIGNATURE) {
      eocd = offset
      break
    }
  }
  if (eocd < 0) throw new Error('不是有效的 ZIP 容器')

  const entryCount = archive.readUInt16LE(eocd + 10)
  let pointer = archive.readUInt32LE(eocd + 16)

  for (let index = 0; index < entryCount; index += 1) {
    if (pointer + 46 > archive.length || archive.readUInt32LE(pointer) !== CENTRAL_SIGNATURE) {
      throw new Error('ZIP 中央目录损坏')
    }
    const method = archive.readUInt16LE(pointer + 10)
    const compressedSize = archive.readUInt32LE(pointer + 20)
    const uncompressedSize = archive.readUInt32LE(pointer + 24)
    const nameLength = archive.readUInt16LE(pointer + 28)
    const extraLength = archive.readUInt16LE(pointer + 30)
    const commentLength = archive.readUInt16LE(pointer + 32)
    const localOffset = archive.readUInt32LE(pointer + 42)
    const name = archive.toString('utf8', pointer + 46, pointer + 46 + nameLength)

    if (name === entryName) {
      if (localOffset + 30 > archive.length || archive.readUInt32LE(localOffset) !== LOCAL_SIGNATURE) {
        throw new Error('ZIP 本地文件头损坏')
      }
      const localNameLength = archive.readUInt16LE(localOffset + 26)
      const localExtraLength = archive.readUInt16LE(localOffset + 28)
      const start = localOffset + 30 + localNameLength + localExtraLength
      const end = start + compressedSize
      if (end > archive.length) throw new Error('ZIP 条目超出文件范围')
      if (uncompressedSize > MAX_ZIP_ENTRY_BYTES) throw new Error('文档内容过大')

      const data = archive.subarray(start, end)
      if (method === 0) return Buffer.from(data)
      if (method === 8) return inflateRawSync(data, { maxOutputLength: MAX_ZIP_ENTRY_BYTES })
      throw new Error(`不支持的压缩方式 ${method}`)
    }

    pointer += 46 + nameLength + extraLength + commentLength
  }

  return null
}

/**
 * Turns `word/document.xml` into readable plain text: paragraphs become lines,
 * table rows become tab-separated lines. Images and layout are not represented.
 */
function docxXmlToText(xml: string): string {
  const token =
    /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tbl(?:\s[^>]*)?>|<\/w:tbl>|<w:tr(?:\s[^>]*)?>|<\/w:tr>|<w:tc(?:\s[^>]*)?>|<\/w:tc>|<w:tab(?:\s[^>]*)?\/>|<w:(?:br|cr)(?:\s[^>]*)?\/>|<\/w:p>/g

  let output = ''
  let tableDepth = 0
  let cellDepth = 0
  let match: RegExpExecArray | null

  while ((match = token.exec(xml)) !== null) {
    const value = match[0]
    if (match[1] !== undefined) {
      output += decodeXmlEntities(match[1])
    } else if (value.startsWith('<w:tbl')) {
      tableDepth += 1
    } else if (value === '</w:tbl>') {
      tableDepth = Math.max(0, tableDepth - 1)
      output += '\n'
    } else if (value.startsWith('<w:tr')) {
      // The row break is emitted at </w:tr>.
    } else if (value === '</w:tr>') {
      output += '\n'
    } else if (value.startsWith('<w:tc')) {
      cellDepth += 1
    } else if (value === '</w:tc>') {
      cellDepth = Math.max(0, cellDepth - 1)
      output = `${output.replace(/ +$/, '')}\t`
    } else if (value.startsWith('<w:tab')) {
      output += '\t'
    } else if (value === '</w:p>') {
      if (tableDepth > 0 && cellDepth > 0) {
        if (!/[ \t\n]$/.test(output)) output += ' '
      } else {
        output += '\n'
      }
    } else {
      output += '\n'
    }
  }

  return output
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function extractDocxText(archive: Buffer): string {
  const documentXml = readZipEntry(archive, 'word/document.xml')
  if (!documentXml) throw new Error('缺少 word/document.xml')
  return docxXmlToText(documentXml.toString('utf8'))
}

export async function listKnowledgeDocuments(): Promise<KnowledgeDocument[]> {
  return sortDocuments(await readIndex())
}

/**
 * Copies the given source files into the knowledge base. Source paths always
 * come from the native file dialog in the main process, never from the page.
 */
export function importKnowledgeDocuments(
  category: KnowledgeCategory,
  sourcePaths: unknown
): Promise<KnowledgeImportResult> {
  if (!KNOWLEDGE_CATEGORIES.includes(category)) {
    return Promise.reject(new Error('知识库分类无效'))
  }
  const paths = Array.isArray(sourcePaths)
    ? sourcePaths
        .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
        .slice(0, MAX_IMPORT_FILES)
    : []
  if (!paths.length) {
    return Promise.resolve({ canceled: true, imported: [], skipped: [] })
  }

  return serialize(async () => {
    const records = await readIndex()
    const imported: KnowledgeRecord[] = []
    const skipped: KnowledgeSkippedFile[] = []

    for (const source of paths) {
      const name = basename(source)
      try {
        const info = await stat(source)
        if (!info.isFile()) {
          skipped.push({ name, reason: '不是文件' })
          continue
        }
        if (info.size > KNOWLEDGE_MAX_FILE_BYTES) {
          skipped.push({
            name,
            reason: `文件超过 ${Math.round(KNOWLEDGE_MAX_FILE_BYTES / 1024 / 1024)} MB`
          })
          continue
        }

        const extension = extname(name).replace(/^\./, '').toLowerCase()
        if (!EXTENSION_PATTERN.test(extension) || !isAllowedExtension(extension)) {
          skipped.push({
            name,
            reason: extension ? `暂不支持的文件类型（.${extension}）` : '缺少文件扩展名'
          })
          continue
        }

        const sha256 = await hashFileSha256(source)
        const duplicate = records.find((record) => record.sha256 === sha256)
        if (duplicate) {
          skipped.push({ name, reason: `知识库中已存在相同内容：${duplicate.name}` })
          continue
        }

        const id = randomUUID()
        const storedName = `${id}.${extension}`
        const directory = filesDirectory(category)
        await mkdir(directory, { recursive: true })
        await copyFile(source, join(directory, storedName))

        const record: KnowledgeRecord = {
          id,
          category,
          name,
          extension,
          size: info.size,
          addedAt: new Date().toISOString(),
          previewKind: previewKindFor(extension),
          sha256,
          storedName
        }
        records.push(record)
        imported.push(record)
      } catch (error) {
        skipped.push({ name, reason: `导入失败：${errorMessage(error)}` })
      }
    }

    if (imported.length) await writeIndex(records)
    return { canceled: false, imported: imported.map(toDocument), skipped }
  })
}

export async function readKnowledgeDocument(id: unknown): Promise<KnowledgePreview> {
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) throw new Error('文档编号无效')

  const records = await readIndex()
  const record = records.find((candidate) => candidate.id === id)
  if (!record) throw new Error('知识库中找不到该文档')

  const filePath = storedFilePath(record)
  if (!isInsideOrEqual(knowledgeBaseDirectory(), filePath)) {
    throw new Error('文档路径超出知识库目录')
  }

  let info
  try {
    info = await stat(filePath)
  } catch {
    throw new Error(`找不到文档文件：${record.name}`)
  }
  if (!info.isFile()) throw new Error('文档路径不是文件')

  const kind = previewKindFor(record.extension)
  const withoutContent = (note: string): KnowledgePreview => ({
    id,
    kind,
    text: null,
    base64: null,
    mimeType: null,
    truncated: false,
    note
  })

  if (kind === 'text') {
    const truncated = info.size > MAX_TEXT_PREVIEW_BYTES
    const buffer = Buffer.alloc(Math.min(info.size, MAX_TEXT_PREVIEW_BYTES))
    if (buffer.length) {
      const handle = await open(filePath, 'r')
      try {
        await handle.read(buffer, 0, buffer.length, 0)
      } finally {
        await handle.close()
      }
    }
    return {
      id,
      kind,
      text: decodeText(buffer),
      base64: null,
      mimeType: null,
      truncated,
      note: truncated ? `文件较大，仅显示前 ${MAX_TEXT_PREVIEW_BYTES / 1024 / 1024} MB 内容。` : null
    }
  }

  if (kind === 'docx') {
    if (info.size > MAX_DOCX_BYTES) {
      return withoutContent(
        `Word 文档超过 ${Math.round(MAX_DOCX_BYTES / 1024 / 1024)} MB，无法在应用内预览。`
      )
    }
    try {
      return {
        id,
        kind,
        text: extractDocxText(await readFile(filePath)),
        base64: null,
        mimeType: null,
        truncated: false,
        note: 'Word 文档以纯文本形式预览，图片与复杂排版不显示。'
      }
    } catch (error) {
      return withoutContent(`无法解析该 Word 文档（${errorMessage(error)}）。`)
    }
  }

  if (kind === 'pdf' || kind === 'image') {
    if (info.size > MAX_BINARY_PREVIEW_BYTES) {
      return withoutContent(
        `文件超过 ${Math.round(MAX_BINARY_PREVIEW_BYTES / 1024 / 1024)} MB，无法在应用内预览。`
      )
    }
    return {
      id,
      kind,
      text: null,
      base64: (await readFile(filePath)).toString('base64'),
      mimeType: kind === 'pdf' ? 'application/pdf' : IMAGE_MIME_TYPES[record.extension],
      truncated: false,
      note: null
    }
  }

  return withoutContent('该格式暂不支持应用内预览，文件已保存在知识库中。')
}

export function removeKnowledgeDocument(id: unknown): Promise<KnowledgeDocument[]> {
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
    return Promise.reject(new Error('文档编号无效'))
  }

  return serialize(async () => {
    const records = await readIndex()
    const index = records.findIndex((record) => record.id === id)
    if (index < 0) throw new Error('知识库中找不到该文档')

    const [record] = records.splice(index, 1)
    const filePath = storedFilePath(record)
    if (isInsideOrEqual(knowledgeBaseDirectory(), filePath)) {
      await rm(filePath, { force: true }).catch(() => undefined)
    }
    await writeIndex(records)
    return sortDocuments(records)
  })
}
