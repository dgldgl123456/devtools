import { execFile } from 'node:child_process'
import os from 'node:os'
import { performance } from 'node:perf_hooks'
import type {
  EnvironmentReport,
  SystemInfo,
  ToolId,
  ToolInfo,
  ToolStatus
} from '../shared/types'

interface ToolDefinition {
  id: ToolId
  name: string
  command: string
  args: string[]
  required: boolean
  purpose: string
  installHint: string
  installUrl: string
}

interface CommandResult {
  ok: boolean
  code: number | null
  stdout: string
  stderr: string
  error: string | null
}

const TOOL_CATALOG: ToolDefinition[] = [
  {
    id: 'node',
    name: 'Node.js',
    command: 'node',
    args: ['--version'],
    required: true,
    purpose: '构建渲染端、运行本地脚本与工具链服务',
    installHint: '安装 Node.js LTS 并确认 node --version 可用',
    installUrl: 'https://nodejs.org/'
  },
  {
    id: 'npm',
    name: 'npm',
    command: 'npm',
    args: ['--version'],
    required: true,
    purpose: '安装 JavaScript 依赖与管理工具包',
    installHint: '随 Node.js 一起安装，确认 npm --version 可用',
    installUrl: 'https://docs.npmjs.com/downloading-and-installing-node-js-and-npm'
  },
  {
    id: 'git',
    name: 'Git',
    command: 'git',
    args: ['--version'],
    required: true,
    purpose: '拉取代码、检查版本与提交变更',
    installHint: '安装 Git for Windows 并加入 PATH',
    installUrl: 'https://git-scm.com/downloads'
  },
  {
    id: 'adb',
    name: 'ADB',
    command: 'adb',
    args: ['version'],
    required: true,
    purpose: '连接主控板、传输文件并执行板端调试命令',
    installHint: '下载 Android Platform Tools，将 adb.exe 所在目录加入 PATH',
    installUrl: 'https://developer.android.com/tools/releases/platform-tools'
  },
  {
    id: 'python',
    name: 'Python',
    command: 'python',
    args: ['--version'],
    required: false,
    purpose: '运行板端工具插件与自动化检测脚本',
    installHint: '安装 Python 3.10 及以上版本',
    installUrl: 'https://www.python.org/downloads/'
  },
  {
    id: 'dotnet',
    name: '.NET SDK',
    command: 'dotnet',
    args: ['--version'],
    required: false,
    purpose: '构建与调试本机 Studio 等 .NET 工具',
    installHint: '安装 .NET SDK 并确认 dotnet --version 可用',
    installUrl: 'https://dotnet.microsoft.com/download'
  },
  {
    id: 'pnpm',
    name: 'pnpm',
    command: 'pnpm',
    args: ['--version'],
    required: false,
    purpose: '快速、节省磁盘的 JavaScript 包管理',
    installHint: '执行 corepack enable 后安装 pnpm',
    installUrl: 'https://pnpm.io/installation'
  },
  {
    id: 'code',
    name: 'VS Code',
    command: 'code',
    args: ['--version'],
    required: false,
    purpose: '从终端快速打开工程与配置文件',
    installHint: '安装 Visual Studio Code 并启用 code 命令',
    installUrl: 'https://code.visualstudio.com/download'
  }
]

function runProcess(command: string, args: string[], timeout = 6000): Promise<CommandResult> {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      {
        windowsHide: true,
        timeout,
        maxBuffer: 1024 * 1024,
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

/**
 * Resolve an executable using where.exe/which. The returned path is the first
 * match, which mirrors what a terminal would launch.
 */
export async function resolveExecutable(command: string): Promise<string | null> {
  const isWindows = process.platform === 'win32'
  const locator = isWindows ? 'where.exe' : 'which'
  const args = isWindows ? [command] : [command]
  const result = await runProcess(locator, args, 4000)
  if (!result.ok) return null
  const first = result.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean)
  return first || null
}

function runVersionCommand(command: string, args: string[]): Promise<CommandResult> {
  if (process.platform === 'win32') {
    const commandLine = [command, ...args].join(' ')
    return runProcess(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', commandLine], 7000)
  }
  return runProcess(command, args, 7000)
}

function cleanOutput(value: string): string {
  return value
    .replace(/\u001b\[[0-9;]*m/g, '')
    .replace(/\r/g, '')
    .trim()
}

function extractVersion(text: string): string | null {
  const match = cleanOutput(text).match(/\d+\.\d+(?:\.\d+)?(?:[\w.-]+)?/)
  return match ? match[0] : null
}

function shortError(result: CommandResult): string {
  const detail = cleanOutput(result.stderr || result.stdout || result.error || '')
  return detail ? detail.slice(0, 220) : '版本命令执行失败'
}

async function inspectTool(definition: ToolDefinition): Promise<ToolInfo> {
  const started = performance.now()
  const path = await resolveExecutable(definition.command)

  if (!path) {
    return {
      ...definition,
      status: 'missing' as ToolStatus,
      version: null,
      path: null,
      durationMs: Math.round(performance.now() - started),
      error: null
    }
  }

  const result = await runVersionCommand(definition.command, definition.args)
  const durationMs = Math.round(performance.now() - started)
  const output = cleanOutput(`${result.stdout}\n${result.stderr}`)
  const version = extractVersion(output)

  if (!result.ok || !version) {
    return {
      ...definition,
      status: 'error' as ToolStatus,
      version,
      path,
      durationMs,
      error: result.ok ? '无法从命令输出中解析版本号' : shortError(result)
    }
  }

  return {
    ...definition,
    status: 'ready' as ToolStatus,
    version,
    path,
    durationMs,
    error: null
  }
}

function collectSystemInfo(): SystemInfo {
  const cpus = os.cpus()
  return {
    osName:
      process.platform === 'win32'
        ? 'Windows'
        : process.platform === 'darwin'
          ? 'macOS'
          : process.platform === 'linux'
            ? 'Linux'
            : process.platform,
    release: os.release(),
    platform: process.platform,
    arch: process.arch,
    hostname: os.hostname(),
    cpuModel: cpus[0]?.model?.trim() || '未知处理器',
    cpuCount: cpus.length,
    totalMemoryGb: Number((os.totalmem() / 1024 ** 3).toFixed(1)),
    freeMemoryGb: Number((os.freemem() / 1024 ** 3).toFixed(1)),
    homeDir: os.homedir()
  }
}

export async function probeEnvironment(): Promise<EnvironmentReport> {
  const [tools, system] = await Promise.all([
    Promise.all(TOOL_CATALOG.map((tool) => inspectTool(tool))),
    Promise.resolve(collectSystemInfo())
  ])

  const required = tools.filter((tool) => tool.required)
  const optional = tools.filter((tool) => !tool.required)
  const requiredReady = required.filter((tool) => tool.status === 'ready').length
  const optionalReady = optional.filter((tool) => tool.status === 'ready').length
  const requiredTotal = required.length
  const optionalTotal = optional.length

  return {
    checkedAt: new Date().toISOString(),
    system,
    tools,
    score: requiredTotal ? Math.round((requiredReady / requiredTotal) * 100) : 100,
    readyCount: tools.filter((tool) => tool.status === 'ready').length,
    totalCount: tools.length,
    requiredReady,
    requiredTotal,
    optionalReady,
    optionalTotal
  }
}
