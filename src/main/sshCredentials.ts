import { app, safeStorage } from 'electron'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { SshCredentialState } from '../shared/types'
import { appendLog } from './logger'

interface StoredSshCredentials {
  version: 1
  username: string
  passwordEncrypted: string | null
  rememberPassword: boolean
  updatedAt: string
}

export function sshCredentialsFilePath(): string {
  return join(app.getPath('userData'), 'ssh-credentials.json')
}

function encryptionAvailable(): boolean {
  try {
    return safeStorage.isEncryptionAvailable()
  } catch {
    return false
  }
}

function emptyState(available: boolean, username = ''): SshCredentialState {
  return {
    username,
    password: '',
    rememberPassword: false,
    encryptionAvailable: available
  }
}

export async function readSshCredentials(): Promise<SshCredentialState> {
  const available = encryptionAvailable()
  let raw: string
  try {
    raw = await readFile(sshCredentialsFilePath(), 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      await appendLog({
        level: 'warn',
        scope: 'ssh',
        message: '读取已保存的 SSH 凭据失败',
        detail: String(error)
      })
    }
    return emptyState(available)
  }

  try {
    const stored = JSON.parse(raw) as Partial<StoredSshCredentials>
    const username = typeof stored.username === 'string' ? stored.username.trim() : ''
    if (!available || !stored.rememberPassword || typeof stored.passwordEncrypted !== 'string') {
      return emptyState(available, username)
    }
    try {
      const password = safeStorage.decryptString(Buffer.from(stored.passwordEncrypted, 'base64'))
      return { username, password, rememberPassword: !!password, encryptionAvailable: true }
    } catch (error) {
      await appendLog({
        level: 'warn',
        scope: 'ssh',
        message: '解密已保存的 SSH 密码失败，已忽略本机密码',
        detail: String(error)
      })
      return emptyState(available, username)
    }
  } catch {
    return emptyState(available)
  }
}

/**
 * Persist the SSH username and (when requested and safeStorage is available)
 * the encrypted password. Never writes the password in plain text or logs it.
 */
export async function saveSshCredentials(input: {
  username: string
  password: string
  rememberPassword: boolean
}): Promise<SshCredentialState> {
  const available = encryptionAvailable()
  const username = String(input.username ?? '')
    .trim()
    .slice(0, 128)
  const password = String(input.password ?? '')
  const remember = !!(input.rememberPassword && available && password)
  let passwordEncrypted: string | null = null
  if (remember) {
    passwordEncrypted = safeStorage.encryptString(password).toString('base64')
  }

  const stored: StoredSshCredentials = {
    version: 1,
    username,
    passwordEncrypted,
    rememberPassword: remember,
    updatedAt: new Date().toISOString()
  }
  const file = sshCredentialsFilePath()
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, `${JSON.stringify(stored, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
  await appendLog({
    level: 'info',
    scope: 'ssh',
    message: remember ? 'SSH 凭据已使用系统安全存储加密保存' : '未在本机保存 SSH 密码',
    detail: `用户名 ${username || '（空）'}`
  })
  return {
    username,
    password: remember ? password : '',
    rememberPassword: remember,
    encryptionAvailable: available
  }
}