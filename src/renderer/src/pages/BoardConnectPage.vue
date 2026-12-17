<template>
  <div class="page-view board-connect-page">
    <PageHeader
      eyebrow="BOARD CONNECT"
      title="板卡连接"
      description="保存板卡的无线 IP，随时通过网络 ADB 连接板卡。一键配网成功后，把结果里的 IPv4 填到这里即可。"
    >
      <template #actions>
        <el-button :loading="scanning" :disabled="busy" @click="refresh">刷新状态</el-button>
        <el-button @click="navigate('network')">一键配网</el-button>
      </template>
    </PageHeader>

    <section class="rp-card connect-card" aria-labelledby="connect-title">
      <div class="rp-card__head">
        <div>
          <p class="rp-section-label">WIRELESS IP</p>
          <h3 id="connect-title" class="rp-card__title">板卡无线 IP</h3>
          <p class="rp-card__subtitle">
            保存后下次打开自动填入。连接会执行 <code>adb connect 无线IP:端口</code>，板端需要已开启网络
            ADB（例如在板端执行 <code>adb tcpip 5555</code>），且电脑与板卡在同一网络。
          </p>
        </div>
        <span class="rp-pill" :class="{ 'rp-pill--success': connected }">
          <span class="rp-dot" :class="{ 'rp-dot--pulse': connecting }"></span>
          {{ statusLabel }}
        </span>
      </div>

      <form class="rp-card__body connect-form" novalidate @submit.prevent="connectBoard">
        <div
          v-if="errorSummary"
          ref="errorSummary"
          class="connect-form-error"
          role="alert"
          tabindex="-1"
        >
          <div class="connect-form-error__title">{{ errorSummary }}</div>
        </div>

        <div class="connect-form__grid">
          <div class="connect-field">
            <label class="connect-label" for="board-ip">无线 IP</label>
            <el-input
              id="board-ip"
              v-model="ip"
              class="connect-input"
              placeholder="192.168.1.20"
              clearable
              autocomplete="off"
              :disabled="busy"
              :aria-invalid="ipError ? 'true' : 'false'"
              aria-describedby="board-ip-hint board-ip-error"
            />
            <span id="board-ip-hint" class="connect-hint">
              板卡连上 Wi-Fi 后由路由器分配的 IPv4 地址。
            </span>
            <span v-if="ipError" id="board-ip-error" class="connect-error">{{ ipError }}</span>
          </div>

          <div class="connect-field connect-field--port">
            <label class="connect-label" for="board-port">端口</label>
            <el-input
              id="board-port"
              v-model="port"
              class="connect-input"
              placeholder="5555"
              clearable
              autocomplete="off"
              :disabled="busy"
              :aria-invalid="portError ? 'true' : 'false'"
              aria-describedby="board-port-hint board-port-error"
            />
            <span id="board-port-hint" class="connect-hint">默认 5555。</span>
            <span v-if="portError" id="board-port-error" class="connect-error">{{ portError }}</span>
          </div>
        </div>

        <div class="connect-actions">
          <el-button type="primary" native-type="submit" :loading="connecting" :disabled="busy">
            <AppIcon v-if="!connecting" name="link" :size="15" />
            连接板卡
          </el-button>
          <el-button :loading="saving" :disabled="busy" @click="saveAddress">保存 IP</el-button>
          <el-button :disabled="busy || !connected" @click="disconnectBoard">断开</el-button>
        </div>

        <p
          v-if="result"
          class="connect-result"
          :class="result.ok ? 'is-success' : 'is-error'"
          role="status"
        >
          <AppIcon :name="result.ok ? 'check' : 'alert'" :size="14" />
          <span>{{ result.message }}</span>
        </p>

        <div class="connect-saved">
          <span>已保存的无线 IP</span>
          <code>{{ savedAddress || '尚未保存' }}</code>
        </div>
      </form>
    </section>

    <section class="rp-card device-card" aria-labelledby="device-title">
      <div class="rp-card__head">
        <div>
          <p class="rp-section-label">CURRENT CONNECTION</p>
          <h3 id="device-title" class="rp-card__title">当前连接</h3>
          <p class="rp-card__subtitle">连接成功后，这里显示板卡型号、序列号与状态。</p>
        </div>
      </div>
      <div class="rp-card__body">
        <div v-if="connectedDevice" class="device-row">
          <div class="device-row__copy">
            <strong>{{ connectedDevice.description }}</strong>
            <small>{{ connectedDevice.serial }}</small>
          </div>
          <span class="rp-pill rp-pill--success">
            <span class="rp-dot"></span>
            {{ stateLabel(connectedDevice.state) }}
          </span>
        </div>
        <p v-else class="device-empty">尚未通过网络 ADB 连接到板卡。</p>
      </div>
    </section>

    <section class="rp-card more-card">
      <div class="rp-card__head">
        <div>
          <p class="rp-section-label">MORE</p>
          <h3 class="rp-card__title">其他板卡能力</h3>
          <p class="rp-card__subtitle">占位：后续功能待接入。</p>
        </div>
        <span class="rp-pill">占位</span>
      </div>
      <div class="rp-card__body">
        <p class="more-empty">这里先留空。</p>
      </div>
    </section>
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import type { AdbDevice, PageId } from '@shared/types'
import AppIcon from '../components/AppIcon.vue'
import PageHeader from '../components/PageHeader.vue'
import { applySettings, refreshDevices, store, toErrorMessage } from '../store'
import { adbStateLabel } from '../utils/format'

const IPV4 =
  /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/

export default defineComponent({
  name: 'BoardConnectPage',
  components: { PageHeader, AppIcon },
  emits: ['navigate'],
  data() {
    return {
      ip: store.settings.boardWirelessIp || '',
      port: String(store.settings.boardAdbPort || 5555),
      ipError: '',
      portError: '',
      connecting: false,
      saving: false,
      result: null as { ok: boolean; message: string } | null
    }
  },
  computed: {
    scanResult() {
      return store.devices.data
    },
    scanning(): boolean {
      return store.devices.loading
    },
    busy(): boolean {
      return this.connecting || this.saving || this.scanning
    },
    address(): string {
      const ip = this.ip.trim()
      const port = this.port.trim()
      return ip && port ? `${ip}:${port}` : ''
    },
    connectedDevice(): AdbDevice | null {
      if (!this.address) return null
      const devices = this.scanResult?.devices ?? []
      return devices.find((device) => device.serial === this.address) ?? null
    },
    connected(): boolean {
      return !!this.connectedDevice
    },
    savedAddress(): string {
      const ip = store.settings.boardWirelessIp
      return ip ? `${ip}:${store.settings.boardAdbPort}` : ''
    },
    errorSummary(): string {
      const messages = [this.ipError, this.portError].filter(Boolean)
      return messages.length ? `无法继续：${messages.join(' ')}` : ''
    },
    statusLabel(): string {
      if (this.connecting) return '正在连接'
      return this.connected ? '已连接' : '未连接'
    }
  },
  mounted() {
    void this.refresh()
  },
  methods: {
    navigate(page: PageId): void {
      this.$emit('navigate', page)
    },
    stateLabel(state: string): string {
      return adbStateLabel(state)
    },
    async refresh(): Promise<void> {
      try {
        await refreshDevices()
      } catch {
        // 扫描失败的原因已经写入 store.devices.error。
      }
    },
    validate(): boolean {
      this.ipError = ''
      this.portError = ''
      const ip = this.ip.trim()
      const port = this.port.trim()
      if (!ip) this.ipError = '请输入板卡无线 IP。'
      else if (!IPV4.test(ip)) this.ipError = '无线 IP 格式不正确，例如 192.168.1.20。'
      if (!port) this.portError = '请输入端口。'
      else if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
        this.portError = '端口必须是 1–65535 之间的整数。'
      }
      return !this.ipError && !this.portError
    },
    focusSummary(): void {
      this.$nextTick(() => {
        const summary = this.$refs.errorSummary as HTMLElement | undefined
        summary?.focus()
      })
    },
    async persist(): Promise<void> {
      await applySettings({
        ...store.settings,
        boardWirelessIp: this.ip.trim(),
        boardAdbPort: Number(this.port.trim())
      })
    },
    async saveAddress(): Promise<void> {
      if (this.busy) return
      if (!this.validate()) {
        this.focusSummary()
        return
      }
      this.saving = true
      this.result = null
      try {
        await this.persist()
        this.result = { ok: true, message: `已保存板卡无线 IP：${this.address}` }
        this.$message.success('板卡无线 IP 已保存')
      } catch (error) {
        this.result = { ok: false, message: toErrorMessage(error) }
      } finally {
        this.saving = false
      }
    },
    async connectBoard(): Promise<void> {
      if (this.busy) return
      if (!this.validate()) {
        this.focusSummary()
        return
      }
      this.connecting = true
      this.result = null
      try {
        const response = await window.toolchain.connectAdb(this.address)
        await this.refresh()
        if (!response.ok) {
          this.result = { ok: false, message: `无法连接 ${this.address}：${response.message}` }
          return
        }
        await this.persist()
        this.result = { ok: true, message: `已连接 ${this.address}` }
        this.$message.success('板卡已连接')
      } catch (error) {
        this.result = { ok: false, message: toErrorMessage(error) }
      } finally {
        this.connecting = false
      }
    },
    async disconnectBoard(): Promise<void> {
      if (this.busy || !this.address) return
      this.connecting = true
      this.result = null
      try {
        const response = await window.toolchain.disconnectAdb(this.address)
        await this.refresh()
        this.result = { ok: response.ok, message: response.message }
      } catch (error) {
        this.result = { ok: false, message: toErrorMessage(error) }
      } finally {
        this.connecting = false
      }
    }
  }
})
</script>

<style scoped>
.board-connect-page {
  padding-bottom: 36px;
}

.connect-card,
.device-card,
.more-card {
  margin-bottom: 16px;
}

.connect-form {
  padding-top: 4px;
}

.connect-form-error {
  margin: 0 0 13px;
  padding: 9px 11px;
  color: var(--rp-danger);
  font-size: 10.8px;
  line-height: 1.55;
  background: var(--rp-danger-soft);
  border: 1px solid #f3cdca;
  border-radius: 10px;
  outline: none;
}

.connect-form-error:focus {
  box-shadow: 0 0 0 3px rgba(185, 28, 28, 0.12);
}

.connect-form-error__title {
  font-weight: 600;
}

.connect-form__grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(140px, 200px);
  gap: 0 18px;
}

.connect-field {
  margin-bottom: 13px;
}

.connect-label {
  display: block;
  margin-bottom: 5px;
  color: var(--rp-ink);
  font-size: 11.5px;
  font-weight: 650;
}

.connect-hint {
  display: block;
  margin-top: 5px;
  color: var(--rp-muted);
  font-size: 10px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}

.connect-error {
  display: block;
  margin-top: 4px;
  color: var(--rp-danger);
  font-size: 10px;
  line-height: 1.45;
}

.connect-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 9px;
  margin-top: 2px;
}

.connect-result {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin: 12px 0 0;
  padding: 9px 11px;
  font-size: 11px;
  line-height: 1.55;
  border: 1px solid var(--rp-line-soft);
  border-radius: 10px;
}

.connect-result.is-success {
  color: var(--rp-brand-700);
  background: var(--rp-brand-50);
}

.connect-result.is-error {
  color: var(--rp-danger);
  background: var(--rp-danger-soft);
  border-color: #f3cdca;
}

.connect-saved {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 14px;
  padding-top: 12px;
  color: var(--rp-muted);
  font-size: 10.5px;
  border-top: 1px solid var(--rp-line-soft);
}

.connect-saved code {
  color: var(--rp-ink);
  font-family: var(--rp-font-mono);
  font-size: 11px;
}

.device-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.device-row__copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.device-row__copy strong {
  color: var(--rp-ink);
  font-size: 12.5px;
  font-weight: 700;
}

.device-row__copy small {
  color: var(--rp-muted);
  font-family: var(--rp-font-mono);
  font-size: 10.5px;
  overflow-wrap: anywhere;
}

.device-empty,
.more-empty {
  margin: 0;
  color: var(--rp-muted);
  font-size: 11px;
  line-height: 1.6;
}

@media (max-width: 720px) {
  .connect-form__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
