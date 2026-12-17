import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import {
  basename,
  dirname,
  extname,
  isAbsolute,
  join,
  parse as parsePath,
  relative,
  resolve,
  sep
} from 'node:path'
import { fileURLToPath } from 'node:url'
import type {
  ModelAssetBinding,
  ModelFilePayload,
  ModelSessionInfo,
  ModelSessionRequest
} from '../shared/types'

export const MODEL_SCHEME = 'rp-model'

const MAX_URDF_BYTES = 16 * 1024 * 1024
const MAX_ASSETS = 512
const MAX_SESSIONS = 6
const SUPPORTED_URDF_EXTENSIONS = new Set(['.urdf', '.xml'])

interface ModelSession {
  root: string
  createdAt: number
}

const sessions = new Map<string, ModelSession>()

function validateUrdfPath(input: string): string {
  if (typeof input !== 'string' || !input.trim()) throw new Error('URDF 路径为空')
  const fullPath = resolve(input.trim())
  const extension = extname(fullPath).toLowerCase()
  if (!SUPPORTED_URDF_EXTENSIONS.has(extension)) {
    throw new Error('请选择 .urdf 或 .xml 文件')
  }
  return fullPath
}

export async function readModelFile(filePathInput: string): Promise<ModelFilePayload> {
  const filePath = validateUrdfPath(filePathInput)
  let info
  try {
    info = await stat(filePath)
  } catch {
    throw new Error(`找不到 URDF 文件：${filePath}`)
  }
  if (!info.isFile()) throw new Error('URDF 路径不是文件')
  if (info.size > MAX_URDF_BYTES) {
    throw new Error(`URDF 文件超过 ${MAX_URDF_BYTES / 1024 / 1024} MB，拒绝加载`)
  }

  let text = await readFile(filePath, 'utf8')
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
  return {
    path: filePath,
    name: basename(filePath),
    size: info.size,
    text
  }
}

function sameVolume(left: string, right: string): boolean {
  return parsePath(resolve(left)).root.toLowerCase() === parsePath(resolve(right)).root.toLowerCase()
}

function isInsideOrEqual(root: string, target: string): boolean {
  const rel = resolve(root) === resolve(target) ? '' : relative(root, target)
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel))
}

function commonAncestor(directories: string[]): string {
  if (directories.length === 0) throw new Error('没有可用的模型资源目录')
  let ancestor = resolve(directories[0])
  for (const directory of directories.slice(1)) {
    const target = resolve(directory)
    while (!isInsideOrEqual(ancestor, target)) {
      const parent = dirname(ancestor)
      if (parent === ancestor) return ancestor
      ancestor = parent
    }
  }
  return ancestor
}

function relativeUrl(root: string, target: string): string | null {
  const rel = relative(root, target)
  if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return null
  return rel
    .split(sep)
    .filter(Boolean)
    .map((part) => encodeURIComponent(part))
    .join('/')
}

/**
 * Resolve a mesh or texture reference against the URDF directory. Mirrors the
 * Studio reader: relative paths, absolute paths, file:// and package:// are
 * supported, remote URLs are rejected because this page never fetches network
 * resources.
 */
function resolveAssetPath(
  filename: string,
  urdfDirectory: string,
  warnings: string[]
): string | null {
  try {
    if (filename.toLowerCase().startsWith('package://')) {
      const rest = filename.slice('package://'.length).replace(/\\/g, '/')
      const slash = rest.indexOf('/')
      if (slash <= 0) {
        warnings.push(`package:// 路径格式无效：${filename}`)
        return null
      }
      const packageName = rest.slice(0, slash)
      const relativePart = decodeURIComponent(rest.slice(slash + 1)).replace(/\//g, sep)
      let current = urdfDirectory
      for (;;) {
        if (basename(current).toLowerCase() === packageName.toLowerCase()) {
          return resolve(current, relativePart)
        }
        const nested = join(current, packageName)
        if (existsSync(nested)) return resolve(nested, relativePart)
        const parent = dirname(current)
        if (parent === current) break
        current = parent
      }
      warnings.push(`找不到 ROS 包“${packageName}”（从 URDF 所在目录向上查找）：${filename}`)
      return null
    }

    if (filename.toLowerCase().startsWith('file://')) {
      try {
        const uri = new URL(filename)
        if (uri.protocol !== 'file:') throw new Error('not a file URL')
        return resolve(fileURLToPath(uri))
      } catch {
        warnings.push(`file:// 路径格式无效：${filename}`)
        return null
      }
    }

    if (/^[a-z][a-z\d+.-]*:\/\//i.test(filename)) {
      warnings.push(`不支持远程资源，3D 模型页不访问网络：${filename}`)
      return null
    }

    const local = filename.replace(/\//g, sep)
    return isAbsolute(local) ? resolve(local) : resolve(urdfDirectory, local)
  } catch {
    warnings.push(`资源路径无效：${filename}`)
    return null
  }
}

function makeError(message: string): Error {
  return new Error(message)
}

function pruneSessions(): void {
  if (sessions.size <= MAX_SESSIONS) return
  const oldest = [...sessions.entries()].sort((left, right) => left[1].createdAt - right[1].createdAt)
  for (const [id] of oldest.slice(0, sessions.size - MAX_SESSIONS)) sessions.delete(id)
}

export async function registerModelSession(input: ModelSessionRequest): Promise<ModelSessionInfo> {
  if (!input || typeof input !== 'object') throw makeError('模型资源请求无效')
  const urdfPath = validateUrdfPath(input.urdfPath)
  let urdfInfo
  try {
    urdfInfo = await stat(urdfPath)
  } catch {
    throw makeError(`找不到 URDF 文件：${urdfPath}`)
  }
  if (!urdfInfo.isFile()) throw makeError('URDF 路径不是文件')
  if (urdfInfo.size > MAX_URDF_BYTES) throw makeError('URDF 文件过大，拒绝加载')

  const urdfDirectory = dirname(urdfPath)
  const warnings: string[] = []
  const candidates = Array.isArray(input.assetFilenames)
    ? Array.from(
        new Set(
          input.assetFilenames
            .filter((value): value is string => typeof value === 'string')
            .map((value) => value.trim())
            .filter(Boolean)
        )
      )
    : []

  if (candidates.length > MAX_ASSETS) {
    warnings.push(`模型引用超过 ${MAX_ASSETS} 个资源，只处理前 ${MAX_ASSETS} 个。`)
  }
  const filenames = candidates.slice(0, MAX_ASSETS)

  const rootDirectories = [urdfDirectory]
  const prepared = await Promise.all(
    filenames.map(async (filename) => {
      const assetWarnings: string[] = []
      const resolvedPath = resolveAssetPath(filename, urdfDirectory, assetWarnings)
      let exists = false
      if (resolvedPath) {
        try {
          const info = await stat(resolvedPath)
          exists = info.isFile()
        } catch {
          exists = false
        }
        if (exists && sameVolume(urdfDirectory, resolvedPath)) {
          rootDirectories.push(dirname(resolvedPath))
        }
      }
      return { filename, resolvedPath, exists, assetWarnings }
    })
  )

  const serveRoot = commonAncestor(rootDirectories)
  const sessionId = randomUUID()
  const assets: ModelAssetBinding[] = []

  for (const asset of prepared) {
    const assetWarnings = [...asset.assetWarnings]
    let url: string | null = null
    if (asset.exists && asset.resolvedPath) {
      const relative = relativeUrl(serveRoot, asset.resolvedPath)
      if (relative) {
        url = `${MODEL_SCHEME}://${sessionId}/${relative}`
      } else {
        assetWarnings.push(`模型资源不在可映射的目录内（可能位于其他磁盘）：${asset.filename}`)
      }
    } else if (asset.resolvedPath) {
      assetWarnings.push(`模型资源文件不存在：${asset.resolvedPath}`)
    }
    warnings.push(...assetWarnings)
    assets.push({
      filename: asset.filename,
      exists: asset.exists,
      url,
      warning: assetWarnings.length ? assetWarnings.join('；') : null
    })
  }

  sessions.set(sessionId, { root: serveRoot, createdAt: Date.now() })
  pruneSessions()
  return { sessionId, assets, warnings }
}

function contentTypeFor(filePath: string): string {
  switch (extname(filePath).toLowerCase()) {
    case '.stl':
      return 'model/stl'
    case '.dae':
      return 'model/vnd.collada+xml; charset=utf-8'
    case '.obj':
    case '.mtl':
    case '.txt':
      return 'text/plain; charset=utf-8'
    case '.urdf':
    case '.xml':
      return 'application/xml; charset=utf-8'
    case '.png':
      return 'image/png'
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg'
    case '.gif':
      return 'image/gif'
    case '.webp':
      return 'image/webp'
    case '.bmp':
      return 'image/bmp'
    case '.tga':
      return 'image/x-tga'
    case '.svg':
      return 'image/svg+xml'
    case '.bin':
    case '.glb':
      return 'application/octet-stream'
    default:
      return 'application/octet-stream'
  }
}

function responseHeaders(contentType: string, length?: number): Record<string, string> {
  return {
    'Content-Type': contentType,
    ...(length === undefined ? {} : { 'Content-Length': String(length) }),
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'X-Content-Type-Options': 'nosniff'
  }
}

/**
 * Serves mesh and texture files only from the root that the user implicitly
 * selected by opening a URDF. A random session host prevents other origins or
 * stale pages from guessing a path.
 */
export async function handleModelProtocol(request: Request): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method Not Allowed', { status: 405 })
  }

  let parsedUrl: URL
  try {
    parsedUrl = new URL(request.url)
  } catch {
    return new Response('Bad Request', { status: 400 })
  }

  const session = sessions.get(parsedUrl.hostname)
  if (!session) return new Response('Not Found', { status: 404 })

  let relativePath: string
  try {
    relativePath = decodeURIComponent(parsedUrl.pathname).replace(/^\/+/, '')
  } catch {
    return new Response('Bad Request', { status: 400 })
  }
  if (!relativePath || relativePath.includes('\0')) {
    return new Response('Not Found', { status: 404 })
  }

  const target = resolve(session.root, relativePath)
  if (!isInsideOrEqual(session.root, target)) {
    return new Response('Forbidden', { status: 403 })
  }

  try {
    const info = await stat(target)
    if (!info.isFile()) return new Response('Not Found', { status: 404 })
    const body = await readFile(target)
    return new Response(body, {
      status: 200,
      headers: responseHeaders(contentTypeFor(target), body.length)
    })
  } catch {
    return new Response('Not Found', { status: 404 })
  }
}
