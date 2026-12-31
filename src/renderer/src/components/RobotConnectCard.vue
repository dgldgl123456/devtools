<template>
  <section class="rp-card robot-connect-card">
    <div class="rp-card__head">
      <div>
        <p class="rp-section-label">WIRELESS SSH</p>
        <h3 class="rp-card__title">无线连接（SSH）</h3>
        <p class="rp-card__subtitle">
          输入已联网机器人的 IP（默认端口 <code>22</code>）、用户名和密码，通过加密 SSH {{ purpose }}。
          密码只在勾选“记住密码”且本机系统安全存储可用时加密保存。
        </p>
      </div>
      <span class="rp-pill rp-pill--info">
        <span class="rp-dot" :class="{ 'rp-dot--pulse': connecting }"></span>
        {{ connecting ? 'SSH 连接中' : connected ? 'SSH 已连接' : 'SSH 加密传输' }}
      </span>
    </div>

    <div class="rp-card__body robot-connect-card__body">
      <el-autocomplete
        ref="addressInput"
        v-model="address"
        class="ssh-address-input"
        :disabled="formDisabled"
        :fetch-suggestions="querySavedAddresses"
        :trigger-on-focus="true"
        :debounce="0"
        :fit-input-width="true"
        placeholder="选择已记住的机器人 IP，或输入 IP / IP:端口（默认 22）"
        clearable
        @keyup.enter="connectSsh"
      >
        <template #suffix>
          <AppIcon
            name="chevron-down"
            :size="14"
            class="ssh-address-input__chevron"
            @mousedown.prevent
            @click="openAddressHistory"
          />
        </template>
        <template #header>
          <div class="address-history__header">
            <span>已记住的机器人 IP</span>
            <small>共 {{ savedAddresses.length }} 个 · 按最近使用排序</small>
          </div>
        </template>
        <template #default="{ item }">
          <div class="address-option">
            <span class="address-option__text">
              <strong>{{ displayAddress(item.value) }}</strong>
              <small>首次记录于 {{ formatFullDateTime(item.record.firstRecordedAt) }}</small>
            </span>
            <button
              type="button"
              class="address-option__remove"
              :aria-label="`删除 ${item.value} 的记录`"
              title="删除这条记录"
              @mousedown.prevent
              @click.stop="removeSavedAddress(item.value)"
            >
              <AppIcon name="trash" :size="13" />
            </button>
          </div>
        </template>
      </el-autocomplete>

      <div class="ssh-meta">
        <span v-if="selectedSavedAddress" class="ssh-record">
          <AppIcon name="clock" :size="13" />
          <span>
            首次记录于
            <strong>{{ formatFullDateTime(selectedSavedAddress.firstRecordedAt) }}</strong>
            <span class="ssh-record__sep">·</span>
            最近使用 {{ formatRelative(selectedSavedAddress.lastSeenAt) }}
          </span>
        </span>
        <span v-else class="ssh-meta__hint">
          <AppIcon name="info" :size="13" />
          {{
            savedAddresses.length
              ? `已记住 ${savedAddresses.length} 个地址，点击输入框或右侧箭头选择`
              : '还没有记住的机器人 IP；SSH 连接成功后会记录首次时间'
          }}
        </span>
        <el-button
          class="ssh-save-address"
          text
          size="small"
          :loading="savingAddress"
          :disabled="formDisabled || !address.trim()"
          @click="saveCurrentAddress"
        >
          <AppIcon v-if="!savingAddress" name="save" :size="13" />
          保存当前 IP
        </el-button>
      </div>

      <div class="ssh-credentials">
        <el-input
          v-model="username"
          class="ssh-username"
          placeholder="SSH 用户名，例如 root"
          autocomplete="username"
          :disabled="formDisabled"
          @keyup.enter="connectSsh"
        />
        <el-input
          v-model="password"
          class="ssh-password"
          type="password"
          show-password
          placeholder="SSH 密码"
          autocomplete="current-password"
          :disabled="formDisabled"
          @keyup.enter="connectSsh"
        />
        <el-button
          v-if="twoStep"
          :type="connected ? undefined : 'primary'"
          class="ssh-submit"
          :loading="connecting || disconnecting"
          :disabled="connected ? busy : !canSubmit"
          @click="connected ? disconnectSsh() : connectSsh()"
        >
          <AppIcon
            v-if="!connecting && !disconnecting"
            :name="connected ? 'close' : 'link'"
            :size="14"
          />
          {{ connected ? '断开' : '连接' }}
        </el-button>
        <el-button
          v-else
          type="primary"
          class="ssh-submit"
          :loading="connecting"
          :disabled="!canSubmit"
          @click="connectSsh"
        >
          <AppIcon v-if="!connecting" name="link" :size="14" />
          连接并读取
        </el-button>
      </div>

      <div class="ssh-options">
        <el-checkbox v-model="rememberPassword" :disabled="formDisabled || !encryptionAvailable">
          记住密码（本机加密保存）
        </el-checkbox>
        <span v-if="!encryptionAvailable" class="ssh-options__warning">
          当前系统安全存储不可用，密码不会保存
        </span>
        <span v-else class="ssh-options__hint">
          密码由系统安全存储（safeStorage）加密，不写入日志
        </span>
      </div>

      <slot name="fields"></slot>

      <div class="ssh-tips">
        <span><AppIcon name="info" :size="13" /> {{ tip }}</span>
        <span class="ssh-tips__note">
          不需要先 adb connect；同一 IP 再次使用只更新“最近使用”，首次记录时间不会被覆盖。
        </span>
      </div>
    </div>
  </section>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import type { SshModelFetchRequest, WirelessAddressRecord } from '@shared/types'
import {
  DEFAULT_SSH_PORT,
  normalizeSshAddress,
  sameWirelessAddress
} from '@shared/wireless'
import AppIcon from './AppIcon.vue'
import { toErrorMessage } from '../store'
import { formatFullDateTime, formatRelative } from '../utils/format'

interface AddressSuggestion {
  value: string
  record: WirelessAddressRecord
}

export default defineComponent({
  name: 'RobotConnectCard',
  components: { AppIcon },
  props: {
    busy: { type: Boolean, default: false },
    fetchModel: {
      type: Function as PropType<(request: SshModelFetchRequest) => Promise<void>>,
      required: false
    },
    /** What the card does over SSH; lets other pages reuse it with their own wording. */
    purpose: { type: String, default: '读取模型' },
    /** What the robot-side read does, shown as the first tip. */
    tip: {
      type: String,
      default: '仅执行只读的 find / tar 读取模型，不修改机器人文件。'
    },
    /**
     * Two-step mode: the button only connects and shows “断开” afterwards; the
     * page owns the connection state and drives its own actions through the
     * `fields` slot. Without it the button runs `fetchModel` in one step.
     */
    connect: {
      type: Function as PropType<(request: SshModelFetchRequest) => Promise<void>>,
      required: false
    },
    disconnect: {
      type: Function as PropType<() => Promise<void>>,
      required: false
    },
    /** Two-step mode: whether the page currently holds the connection. */
    connected: { type: Boolean, default: false }
  },
  data() {
    return {
      address: '',
      savedAddresses: [] as WirelessAddressRecord[],
      username: 'root',
      password: '',
      rememberPassword: true,
      encryptionAvailable: true,
      connecting: false,
      disconnecting: false,
      savingAddress: false
    }
  },
  computed: {
    twoStep(): boolean {
      return !!this.connect
    },
    formDisabled(): boolean {
      return this.connecting || this.busy || this.connected
    },
    canSubmit(): boolean {
      return (
        !!normalizeSshAddress(this.address) &&
        !!this.username.trim() &&
        !!this.password &&
        !this.connecting &&
        !this.busy
      )
    },
    selectedSavedAddress(): WirelessAddressRecord | null {
      const target = normalizeSshAddress(this.address)
      if (!target) return null
      return (
        this.savedAddresses.find((record) => sameWirelessAddress(record.address, target)) ?? null
      )
    }
  },
  mounted() {
    void this.loadSavedAddresses()
    void this.loadCredentials()
  },
  methods: {
    async loadSavedAddresses(): Promise<void> {
      try {
        this.savedAddresses = await window.toolchain.listWirelessAddresses()
      } catch (error) {
        console.warn('读取已记住的机器人 IP 失败', error)
      }
    },
    async loadCredentials(): Promise<void> {
      try {
        const state = await window.toolchain.getSshCredentials()
        this.encryptionAvailable = state.encryptionAvailable
        if (state.username) this.username = state.username
        if (state.rememberPassword && state.password) {
          this.password = state.password
          this.rememberPassword = true
        } else if (!state.username) {
          this.rememberPassword = state.encryptionAvailable
        } else {
          this.rememberPassword = false
        }
      } catch (error) {
        console.warn('读取已保存的 SSH 凭据失败', error)
      }
    },
    displayAddress(value: string): string {
      const target = normalizeSshAddress(value)
      if (!target) return value
      const suffix = `:${DEFAULT_SSH_PORT}`
      return target.endsWith(suffix) ? target.slice(0, -suffix.length) : target
    },
    querySavedAddresses(query: string, callback: (items: AddressSuggestion[]) => void): void {
      const keyword = String(query ?? '')
        .trim()
        .toLowerCase()
      const normalizedQuery = normalizeSshAddress(query)
      const exactSaved = normalizedQuery
        ? this.savedAddresses.some((record) => sameWirelessAddress(record.address, normalizedQuery))
        : false
      const items = this.savedAddresses
        .filter(
          (record) =>
            !keyword || exactSaved || record.address.toLowerCase().includes(keyword)
        )
        .map((record) => ({ value: record.address, record }))
      callback(items)
    },
    openAddressHistory(): void {
      if (this.formDisabled) return
      const input = this.$refs.addressInput as { handleKeyEnter?: () => void } | undefined
      input?.handleKeyEnter?.()
    },
    refreshAddressSuggestions(): void {
      const input = this.$refs.addressInput as
        | { activated?: boolean; handleKeyEnter?: () => void }
        | undefined
      if (!input) return
      input.activated = false
      input.handleKeyEnter?.()
    },
    async saveCurrentAddress(): Promise<void> {
      if (this.savingAddress) return
      const target = normalizeSshAddress(this.address)
      if (!target) {
        this.$message.warning('请输入机器人 IP，例如 192.168.1.20（默认端口 22）')
        return
      }
      const existed = this.savedAddresses.some((record) =>
        sameWirelessAddress(record.address, target)
      )
      this.savingAddress = true
      try {
        this.savedAddresses = await window.toolchain.saveWirelessAddress(target)
        this.address = target
        const record = this.savedAddresses.find((item) =>
          sameWirelessAddress(item.address, target)
        )
        if (existed) {
          this.$message.success(
            `地址已在记录中，首次记录时间保持不变（${formatFullDateTime(record?.firstRecordedAt)}）`
          )
        } else {
          this.$message.success(
            `已记住 ${this.displayAddress(target)}，首次记录时间 ${formatFullDateTime(record?.firstRecordedAt)}`
          )
        }
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      } finally {
        this.savingAddress = false
      }
    },
    async removeSavedAddress(target: string): Promise<void> {
      try {
        this.savedAddresses = await window.toolchain.forgetWirelessAddress(target)
        this.refreshAddressSuggestions()
        this.$message.success(`已删除 ${this.displayAddress(target)} 的记录`)
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      }
    },
    async connectSsh(): Promise<void> {
      if (this.connecting || this.busy || this.connected) return
      const action = this.connect ?? this.fetchModel
      if (!action) return
      const target = normalizeSshAddress(this.address)
      if (!target) {
        this.$message.warning('请输入机器人 IP，例如 192.168.1.20（默认端口 22）')
        return
      }
      const username = this.username.trim()
      if (!username) {
        this.$message.warning('请输入 SSH 用户名')
        return
      }
      if (!this.password) {
        this.$message.warning('请输入 SSH 密码')
        return
      }

      this.connecting = true
      try {
        const request: SshModelFetchRequest = {
          address: target,
          username,
          password: this.password,
          rememberPassword: this.rememberPassword && this.encryptionAvailable
        }
        await action(request)
        this.address = target
        await this.loadSavedAddresses()
        if (!request.rememberPassword) this.password = ''
        this.$message.success(
          this.twoStep
            ? `已通过 SSH 连接 ${username}@${target}`
            : `已通过 SSH 连接 ${username}@${target} 并${this.purpose}`
        )
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      } finally {
        this.connecting = false
      }
    },
    async disconnectSsh(): Promise<void> {
      if (!this.disconnect || this.disconnecting || this.busy) return
      this.disconnecting = true
      try {
        await this.disconnect()
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      } finally {
        this.disconnecting = false
      }
    },
    formatRelative(value: string): string {
      return formatRelative(value)
    },
    formatFullDateTime(value: string): string {
      return formatFullDateTime(value)
    }
  }
})
</script>

<style scoped>
.robot-connect-card {
  margin-bottom: 16px;
}

.robot-connect-card__body {
  padding-top: 14px;
}

.ssh-address-input {
  width: 100%;
}

.ssh-address-input__chevron {
  color: #7a8da6;
  cursor: pointer;
  transition: color 0.2s ease;
}

.ssh-address-input__chevron:hover {
  color: var(--rp-brand-600);
}

.ssh-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 28px;
  margin-top: 8px;
  color: var(--rp-muted);
  font-size: 10.5px;
}

.ssh-record,
.ssh-meta__hint {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  min-width: 0;
}

.ssh-record {
  color: #496d83;
}

.ssh-record strong {
  color: var(--rp-brand-800);
  font-weight: 700;
}

.ssh-record__sep {
  margin: 0 2px;
  color: var(--rp-faint);
}

.ssh-save-address {
  flex: none;
  margin: 0 !important;
  padding: 4px 6px;
  font-size: 10.5px;
}

.ssh-save-address .app-icon {
  margin-right: 3px;
}

.ssh-credentials {
  display: grid;
  grid-template-columns: minmax(160px, 0.72fr) minmax(210px, 1fr) auto;
  gap: 10px;
  margin-top: 10px;
}

.ssh-credentials .el-button {
  margin: 0;
}

.ssh-submit .app-icon {
  margin-right: 5px;
}

.ssh-options {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-top: 9px;
  color: var(--rp-muted);
  font-size: 10.5px;
}

.ssh-options :deep(.el-checkbox) {
  height: 24px;
  margin-right: 0;
}

.ssh-options :deep(.el-checkbox__label) {
  color: var(--rp-ink);
  font-size: 11px;
}

.ssh-options__hint {
  color: var(--rp-faint);
}

.ssh-options__warning {
  color: #a15c07;
}

.ssh-tips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-top: 8px;
  color: var(--rp-faint);
  font-size: 10.5px;
}

.ssh-tips span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

/* Suggestion list is teleported to <body>; slot content still carries the component scope id. */
.address-history__header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 2px 2px 4px;
  color: var(--rp-muted);
  font-size: 11px;
  line-height: 1.5;
}

.address-history__header span {
  color: var(--rp-ink);
  font-weight: 700;
}

.address-history__header small {
  font-size: 10.5px;
  font-weight: 400;
}

.address-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  min-height: 38px;
  padding: 6px 0;
  line-height: 1.35;
}

.address-option__text {
  display: flex;
  align-items: baseline;
  gap: 10px;
  min-width: 0;
}

.address-option__text strong {
  flex: none;
  color: var(--rp-ink);
  font-size: 12.5px;
  font-weight: 700;
  white-space: nowrap;
}

.address-option__text small {
  overflow: hidden;
  color: var(--rp-muted);
  font-size: 10.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.address-option__remove {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  color: #8b9bb0;
  background: transparent;
  border: none;
  border-radius: 8px;
  cursor: pointer;
  transition:
    color 0.2s ease,
    background 0.2s ease;
}

.address-option__remove:hover {
  color: #b42318;
  background: #fdecea;
}

@media (max-width: 900px) {
  .ssh-credentials {
    grid-template-columns: 1fr;
  }
}
</style>
