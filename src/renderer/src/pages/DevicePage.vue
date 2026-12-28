<template>
  <div class="page-view device-page">
    <PageHeader
      eyebrow="DEVICES"
      title="设备连接"
      description="通过 ADB 扫描 USB 与无线调试设备；串口和 CAN FD 通道将在后续版本接入。所有连接状态来自本机命令输出。"
    >
      <template #actions>
        <el-button
          :loading="scanning"
          @click="scanDevices(true)"
        >
          扫描设备
        </el-button>
        <el-button @click="navigate('env')">环境诊断</el-button>
      </template>
    </PageHeader>

    <section class="transport-grid">
      <button
        v-for="tile in overviewTiles"
        :key="tile.tab"
        class="transport-tile rp-card"
        :class="[`is-${tile.tone}`, { 'is-active': activeTab === tile.tab }]"
        type="button"
        @click="activeTab = tile.tab"
      >
        <span class="transport-tile__icon" :class="`tone-${tile.tone}`">
          <AppIcon :name="tile.icon" :size="20" />
        </span>
        <span class="transport-tile__main">
          <span class="transport-tile__label">{{ tile.label }}</span>
          <strong>{{ tile.value }}</strong>
          <small>{{ tile.hint }}</small>
        </span>
        <span class="transport-tile__chevron">
          <AppIcon name="chevron-right" :size="15" />
        </span>
      </button>
    </section>

    <el-tabs v-model="activeTab" class="device-tabs">
      <el-tab-pane name="adb">
        <template #label>
          <span class="tab-label">
            <AppIcon name="plug" :size="14" />
            ADB 设备
            <span v-if="deviceCount" class="tab-count">{{ deviceCount }}</span>
          </span>
        </template>

        <div class="device-panel">
          <section class="rp-card adb-card">
            <div class="adb-card__head">
              <div class="adb-card__title">
                <span class="adb-card__icon"><AppIcon name="plug" :size="20" /></span>
                <div>
                  <p class="rp-section-label">ANDROID DEBUG BRIDGE</p>
                  <h3>ADB 设备</h3>
                  <span v-if="scanResult" class="adb-card__checked">
                    {{ scanResult.available ? 'ADB 命令可用' : 'ADB 不可用' }} · 扫描于
                    {{ formatRelative(scanResult.checkedAt) }}
                  </span>
                  <span v-else class="adb-card__checked">尚未扫描</span>
                </div>
              </div>
              <span
                v-if="scanResult"
                class="rp-pill"
                :class="scanResult.available ? 'rp-pill--success' : 'rp-pill--warning'"
              >
                <span class="rp-dot"></span>
                {{ scanResult.available ? 'ADB 已就绪' : '未找到 ADB' }}
              </span>
              <span v-else class="rp-pill">
                <span class="rp-dot rp-dot--pulse"></span>
                {{ scanning ? '正在扫描' : '等待扫描' }}
              </span>
            </div>

            <div v-if="scanning && !scanResult" class="adb-loading">
              <div class="adb-loading__spinner"></div>
              <strong>正在扫描 ADB 设备</strong>
              <span>读取 adb devices -l 的输出，请稍候…</span>
            </div>

            <div v-else-if="scanResult && !scanResult.available" class="adb-empty">
              <div class="adb-empty__icon"><AppIcon name="plug" :size="27" /></div>
              <h3>未检测到 ADB</h3>
              <p>
                ADB 是连接主控板与执行板端调试命令的前提。请安装 Android Platform Tools，
                将 <code>adb.exe</code> 所在目录加入 PATH 后重新扫描。
              </p>
              <div class="adb-empty__actions">
                <el-button type="primary" @click="navigate('env')">
                  查看环境诊断
                </el-button>
                <el-button @click="openAdbInstall">打开安装指引</el-button>
              </div>
              <div class="adb-empty__command">
                <code>adb devices -l</code>
                <span>安装完成后，在终端中确认该命令可以执行。</span>
              </div>
            </div>

            <div v-else-if="scanResult && scanResult.error" class="adb-empty">
              <div class="adb-empty__icon adb-empty__icon--warning">
                <AppIcon name="alert" :size="27" />
              </div>
              <h3>ADB 扫描失败</h3>
              <p>{{ scanResult.error }}</p>
              <div class="adb-empty__actions">
                <el-button type="primary" :loading="scanning" @click="scanDevices(true)">
                  重新扫描
                </el-button>
              </div>
              <div v-if="scanResult.adbPath" class="adb-empty__command">
                <code>{{ scanResult.adbPath }}</code>
                <span>当前使用的 ADB 路径</span>
              </div>
            </div>

            <div v-else-if="deviceCount" class="adb-devices">
              <div v-if="unauthorizedCount" class="rp-notice adb-unauthorized">
                <AppIcon class="rp-notice__icon" name="alert" :size="17" />
                <div>
                  <strong>有 {{ unauthorizedCount }} 台设备的 ADB 尚未授权（unauthorized）。</strong>
                  <span>ADB 未授权时无法下发命令；需要配网请改用调试串口，或在板端镜像中预配置 ADB 授权。</span>
                </div>
              </div>
              <el-table :data="devices" class="device-table">
                <el-table-column label="设备" min-width="250">
                  <template #default="{ row }">
                    <div class="device-cell">
                      <span class="device-cell__icon"><AppIcon name="plug" :size="16" /></span>
                      <div class="device-cell__text">
                        <strong>{{ row.model || row.product || 'Android 设备' }}</strong>
                        <span class="mono">{{ row.serial }}</span>
                      </div>
                    </div>
                  </template>
                </el-table-column>
                <el-table-column label="状态" width="112">
                  <template #default="{ row }">
                    <span class="rp-pill" :class="`rp-pill--${stateTone(row.state)}`">
                      {{ stateLabel(row.state) }}
                    </span>
                  </template>
                </el-table-column>
                <el-table-column label="连接" width="98">
                  <template #default="{ row }">
                    <span class="transport-label">
                      <AppIcon :name="row.transport === 'USB' ? 'usb' : 'wifi'" :size="13" />
                      {{ row.transport || '未知' }}
                    </span>
                  </template>
                </el-table-column>
                <el-table-column label="产品" min-width="130">
                  <template #default="{ row }">
                    <span class="device-product">{{ row.product || '—' }}</span>
                  </template>
                </el-table-column>
                <el-table-column label="操作" width="120" align="right">
                  <template #default="{ row }">
                    <el-button
                      v-if="row.transport === '网络'"
                      text
                      :loading="disconnecting === row.serial"
                      @click="disconnectDevice(row)"
                    >
                      断开
                    </el-button>
                    <el-button v-else text @click="copySerial(row.serial)">
                      复制序列号
                    </el-button>
                  </template>
                </el-table-column>
              </el-table>
            </div>

            <div v-else class="adb-empty">
              <div class="adb-empty__icon"><AppIcon name="usb" :size="27" /></div>
              <h3>没有发现 ADB 设备</h3>
              <p>
                使用 USB 连接目标板并确认已开启 USB 调试，或通过下方的无线调试输入设备地址。
                ADB 已可用即可直接连接；未授权时可在镜像中预配置 ADB，或改用调试串口配网。
              </p>
              <div class="adb-empty__actions">
                <el-button :loading="scanning" @click="scanDevices(true)">
                  再次扫描
                </el-button>
                <el-button @click="navigate('env')">检查 ADB 环境</el-button>
              </div>
            </div>

            <div v-if="scanResult && scanResult.adbPath" class="adb-card__path">
              <span>ADB 路径</span>
              <code>{{ scanResult.adbPath }}</code>
              <el-button text @click="copyText(scanResult.adbPath)">
                复制
              </el-button>
            </div>
          </section>

          <section class="rp-card wireless-card">
            <div class="rp-card__head">
              <div>
                <p class="rp-section-label">WIRELESS ADB</p>
                <h3 class="rp-card__title">无线调试</h3>
                <p class="rp-card__subtitle">
                  输入 IP 或“主机:端口”，例如 <code>192.168.1.20</code>（默认端口 5555）。
                  连接成功或扫描到在线网络设备时会自动记住地址与首次记录时间，方便换插不同 SD 卡后快速找回 IP。
                </p>
              </div>
              <span class="rp-pill rp-pill--info">真实命令</span>
            </div>
            <div class="rp-card__body wireless-card__body">
              <el-autocomplete
                ref="addressInput"
                v-model="address"
                class="wireless-address-input"
                :disabled="!adbAvailable"
                :fetch-suggestions="querySavedAddresses"
                :trigger-on-focus="true"
                :debounce="0"
                :fit-input-width="true"
                placeholder="选择已记住的 IP，或输入 IP / IP:端口"
                clearable
                @keyup.enter="connectWireless"
              >
                <template #suffix>
                  <AppIcon
                    name="chevron-down"
                    :size="14"
                    class="wireless-address-input__chevron"
                    @mousedown.prevent
                    @click="openAddressHistory"
                  />
                </template>
                <template #header>
                  <div class="address-history__header">
                    <span>已记住的 IP</span>
                    <small>共 {{ savedAddresses.length }} 个 · 按最近使用排序</small>
                  </div>
                </template>
                <template #default="{ item }">
                  <div class="address-option">
                    <span class="address-option__text">
                      <strong>{{ item.value }}</strong>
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
                <template #append>
                  <el-button
                    :loading="connecting"
                    :disabled="!adbAvailable"
                    @click="connectWireless"
                  >
                    连接
                  </el-button>
                </template>
              </el-autocomplete>

              <div class="wireless-meta">
                <span v-if="selectedSavedAddress" class="wireless-record">
                  <AppIcon name="clock" :size="13" />
                  <span>
                    首次记录于
                    <strong>{{ formatFullDateTime(selectedSavedAddress.firstRecordedAt) }}</strong>
                    <span class="wireless-record__sep">·</span>
                    最近使用 {{ formatRelative(selectedSavedAddress.lastSeenAt) }}
                  </span>
                </span>
                <span v-else class="wireless-meta__hint">
                  <AppIcon name="info" :size="13" />
                  {{
                    savedAddresses.length
                      ? `已记住 ${savedAddresses.length} 个地址，点击输入框或右侧箭头选择`
                      : '还没有记住的 IP；连接成功或扫描到在线网络设备后会自动记录'
                  }}
                </span>
                <el-button
                  class="wireless-save"
                  text
                  size="small"
                  :loading="savingAddress"
                  :disabled="!adbAvailable || !address.trim()"
                  @click="rememberCurrentAddress"
                >
                  <AppIcon v-if="!savingAddress" name="save" :size="13" />
                  保存当前 IP
                </el-button>
              </div>

              <div class="wireless-tips">
                <span><AppIcon name="info" :size="13" /> 连接成功后会自动重新扫描，设备将出现在上方列表。</span>
                <span class="wireless-tips__note">
                  同一地址再次使用只更新“最近使用”，首次记录时间不会被覆盖。
                </span>
                <span v-if="!adbAvailable" class="wireless-tips__warning">
                  当前未找到 ADB，请先完成环境诊断。
                </span>
              </div>
            </div>
          </section>
        </div>
      </el-tab-pane>

    </el-tabs>
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import type { AdbDevice, PageId, WirelessAddressRecord } from '@shared/types'
import { normalizeWirelessAddress, sameWirelessAddress } from '@shared/wireless'
import AppIcon from '../components/AppIcon.vue'
import PageHeader from '../components/PageHeader.vue'
import { refreshDevices, store, toErrorMessage } from '../store'
import { adbStateLabel, formatFullDateTime, formatRelative } from '../utils/format'

const ADB_INSTALL_URL = 'https://developer.android.com/tools/releases/platform-tools'

interface OverviewTile {
  tab: 'adb'
  label: string
  value: string
  hint: string
  icon: string
  tone: string
}

interface AddressSuggestion {
  value: string
  record: WirelessAddressRecord
}

export default defineComponent({
  name: 'DevicePage',
  components: { PageHeader, AppIcon },
  data() {
    return {
      activeTab: 'adb' as 'adb',
      address: '',
      savedAddresses: [] as WirelessAddressRecord[],
      connecting: false,
      savingAddress: false,
      disconnecting: ''
    }
  },
  computed: {
    scanResult() {
      return store.devices.data
    },
    scanning(): boolean {
      return store.devices.loading
    },
    adbAvailable(): boolean {
      return !!this.scanResult && this.scanResult.available
    },
    devices(): AdbDevice[] {
      return this.scanResult ? this.scanResult.devices : []
    },
    deviceCount(): number {
      return this.devices.length
    },
    unauthorizedCount(): number {
      return this.devices.filter((device) => device.state === 'unauthorized').length
    },
    selectedSavedAddress(): WirelessAddressRecord | null {
      const target = normalizeWirelessAddress(this.address)
      if (!target) return null
      return (
        this.savedAddresses.find((record) => sameWirelessAddress(record.address, target)) ?? null
      )
    },
    overviewTiles(): OverviewTile[] {
      const result = this.scanResult
      let adbValue = '尚未扫描'
      let adbHint = '扫描 USB 与网络设备'
      let adbTone = 'neutral'
      if (this.scanning) {
        adbValue = '正在扫描…'
        adbHint = '读取 adb devices -l'
        adbTone = 'primary'
      } else if (result) {
        if (!result.available) {
          adbValue = '未找到 ADB'
          adbHint = '需要安装 Platform Tools'
          adbTone = 'neutral'
        } else if (result.error) {
          adbValue = '扫描失败'
          adbHint = '查看下方错误信息'
          adbTone = 'danger'
        } else if (result.devices.length) {
          adbValue = `${result.devices.length} 台设备`
          adbHint = 'USB / 网络调试'
          adbTone = 'primary'
        } else {
          adbValue = '未发现设备'
          adbHint = '等待 USB 或无线连接'
          adbTone = 'neutral'
        }
      }
      return [
        {
          tab: 'adb',
          label: 'ADB',
          value: adbValue,
          hint: adbHint,
          icon: 'plug',
          tone: adbTone
        }
      ]
    }
  },
  mounted() {
    void this.loadSavedAddresses()
    if (!this.scanResult && !this.scanning) {
      void this.scanDevices(false)
    }
  },
  methods: {
    navigate(page: PageId): void {
      this.$emit('navigate', page)
    },
    async scanDevices(notify: boolean): Promise<void> {
      if (this.scanning) return
      try {
        const result = await refreshDevices()
        await this.loadSavedAddresses()
        if (notify) {
          if (!result.available) {
            this.$message.warning('未找到 ADB，请先查看环境诊断')
          } else if (result.error) {
            this.$message.error(result.error)
          } else {
            this.$message.success(
              result.devices.length
                ? `发现 ${result.devices.length} 台 ADB 设备`
                : '扫描完成，没有发现 ADB 设备'
            )
          }
        }
      } catch (error) {
        if (notify) this.$message.error(toErrorMessage(error))
      }
    },
    async loadSavedAddresses(): Promise<void> {
      try {
        this.savedAddresses = await window.toolchain.listWirelessAddresses()
      } catch (error) {
        console.warn('读取已记住的无线 IP 失败', error)
      }
    },
    querySavedAddresses(query: string, callback: (items: AddressSuggestion[]) => void): void {
      const keyword = String(query ?? '')
        .trim()
        .toLowerCase()
      // Focusing the field (or pressing the arrow) sends the current value as the
      // query. When it already equals a remembered address, show the whole list
      // so the dropdown behaves like a history picker instead of a single match.
      const exactSaved = this.savedAddresses.some(
        (record) => record.address.toLowerCase() === keyword
      )
      const items = this.savedAddresses
        .filter(
          (record) =>
            !keyword || exactSaved || record.address.toLowerCase().includes(keyword)
        )
        .map((record) => ({ value: record.address, record }))
      callback(items)
    },
    openAddressHistory(): void {
      const input = this.$refs.addressInput as { handleKeyEnter?: () => void } | undefined
      input?.handleKeyEnter?.()
    },
    refreshAddressSuggestions(): void {
      // Autocomplete keeps a snapshot of suggestions while the popper is open.
      // Reset its open flag and run the same path as pressing Enter so the list
      // is rebuilt from the updated savedAddresses without changing the query.
      const input = this.$refs.addressInput as
        | { activated?: boolean; handleKeyEnter?: () => void }
        | undefined
      if (!input) return
      input.activated = false
      input.handleKeyEnter?.()
    },
    resolveAddressInput(): string | null {
      const raw = this.address.trim()
      if (!raw) {
        this.$message.warning('请输入或选择一个 IP 地址')
        return null
      }
      const target = normalizeWirelessAddress(raw)
      if (!target) {
        this.$message.warning('IP 地址格式不正确，请输入 IP 或“IP:端口”，例如 192.168.1.20')
        return null
      }
      return target
    },
    async rememberCurrentAddress(): Promise<void> {
      if (this.savingAddress) return
      const target = this.resolveAddressInput()
      if (!target) return
      const existed = this.savedAddresses.some((record) =>
        sameWirelessAddress(record.address, target)
      )
      this.savingAddress = true
      try {
        const records = await window.toolchain.saveWirelessAddress(target)
        this.savedAddresses = records
        this.address = target
        const record = records.find((item) => sameWirelessAddress(item.address, target))
        if (existed) {
          this.$message.success(
            `地址已在记录中，首次记录时间保持不变（${formatFullDateTime(record?.firstRecordedAt)}）`
          )
        } else {
          this.$message.success(
            `已记住 ${target}，首次记录时间 ${formatFullDateTime(record?.firstRecordedAt)}`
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
        this.$message.success(`已删除 ${target} 的记录`)
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      }
    },
    async connectWireless(): Promise<void> {
      if (!this.adbAvailable || this.connecting) return
      const target = this.resolveAddressInput()
      if (!target) return
      this.connecting = true
      try {
        const result = await window.toolchain.connectAdb(target)
        if (result.ok) {
          this.$message.success(result.message)
          this.address = target
          await this.scanDevices(false)
          await this.loadSavedAddresses()
        } else {
          this.$message.warning(result.message)
        }
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      } finally {
        this.connecting = false
      }
    },
    async disconnectDevice(device: AdbDevice): Promise<void> {
      if (this.disconnecting) return
      this.disconnecting = device.serial
      try {
        const result = await window.toolchain.disconnectAdb(device.serial)
        if (result.ok) {
          this.$message.success(result.message)
          await this.scanDevices(false)
        } else {
          this.$message.warning(result.message)
        }
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      } finally {
        this.disconnecting = ''
      }
    },
    async copySerial(serial: string): Promise<void> {
      await this.copyText(serial)
    },
    async copyText(text: string): Promise<void> {
      try {
        await window.toolchain.copyText(text)
        this.$message.success('已复制到剪贴板')
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      }
    },
    async openAdbInstall(): Promise<void> {
      try {
        await window.toolchain.openExternal(ADB_INSTALL_URL)
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      }
    },
    stateLabel(state: string): string {
      return adbStateLabel(state)
    },
    stateTone(state: string): string {
      if (state === 'device') return 'success'
      if (state === 'unauthorized') return 'warning'
      if (state === 'offline') return 'danger'
      return 'info'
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
.transport-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 16px;
}

.transport-tile {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 16px 17px;
  text-align: left;
  transition: border-color 0.2s ease, box-shadow 0.2s ease, transform 0.2s ease;
}

.transport-tile:hover {
  transform: translateY(-2px);
  border-color: #c6d7f3;
  box-shadow: 0 14px 30px rgba(16, 42, 67, 0.08);
}

.transport-tile.is-active {
  border-color: #8fb0e8;
  box-shadow: 0 0 0 3px rgba(23, 78, 166, 0.08), 0 14px 30px rgba(16, 42, 67, 0.07);
}

.transport-tile__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 40px;
  height: 40px;
  color: #557c92;
  background: #eff5f8;
  border-radius: 12px;
}

.transport-tile__icon.tone-primary {
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
}

.transport-tile__icon.tone-neutral {
  color: var(--rp-muted);
  background: #f2f4f8;
}

.transport-tile__icon.tone-danger {
  color: var(--rp-danger);
  background: #fff1f1;
}

.transport-tile__main {
  flex: 1;
  min-width: 0;
}

.transport-tile__label {
  display: block;
  color: var(--rp-faint);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.1em;
}

.transport-tile__main strong {
  display: block;
  margin-top: 2px;
  overflow: hidden;
  color: var(--rp-ink);
  font-size: 13.5px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.transport-tile__main small {
  display: block;
  margin-top: 1px;
  overflow: hidden;
  color: var(--rp-muted);
  font-size: 10.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.transport-tile__chevron {
  color: #a8bac7;
}

.transport-tile.is-active .transport-tile__chevron {
  color: var(--rp-brand-700);
}

.device-tabs :deep(.el-tabs__header) {
  margin-bottom: 16px;
}

.tab-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.tab-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  color: #fff;
  font-family: var(--rp-font-mono);
  font-size: 9px;
  background: var(--rp-brand-700);
  border-radius: 6px;
}

.tab-count--muted {
  color: #9a6a1d;
  font-family: var(--rp-font-sans);
  font-size: 9px;
  background: #fff3dc;
}

.device-panel {
  display: grid;
  gap: 16px;
}

.adb-card {
  overflow: hidden;
}

.adb-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  padding: 20px 22px 17px;
  border-bottom: 1px solid #edf3f6;
}

.adb-card__title {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.adb-card__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 42px;
  height: 42px;
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
  border-radius: 13px;
}

.adb-card__title h3 {
  margin: 4px 0 1px;
  color: var(--rp-ink);
  font-size: 17px;
  font-weight: 700;
}

.adb-card__checked {
  color: var(--rp-muted);
  font-size: 10.5px;
}

.adb-loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 270px;
  color: var(--rp-muted);
  font-size: 11px;
  text-align: center;
}

.adb-loading__spinner {
  width: 38px;
  height: 38px;
  margin-bottom: 14px;
  border: 3px solid #e4ecfa;
  border-top-color: var(--rp-brand-600);
  border-radius: 50%;
  animation: device-spin 1.1s linear infinite;
}

.adb-loading strong {
  color: var(--rp-ink);
  font-size: 13px;
}

.adb-loading span {
  margin-top: 3px;
}

.adb-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 300px;
  padding: 30px 26px;
  text-align: center;
}

.adb-empty__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 58px;
  height: 58px;
  margin-bottom: 13px;
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
  border-radius: 18px;
}

.adb-empty__icon--warning {
  color: #a15c07;
  background: #fff6e5;
}

.adb-empty h3 {
  margin: 0;
  color: var(--rp-ink);
  font-size: 15px;
  font-weight: 700;
}

.adb-empty p {
  max-width: 490px;
  margin: 6px 0 16px;
  color: var(--rp-muted);
  font-size: 12px;
  line-height: 1.8;
}

.adb-empty__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 9px;
}

.adb-empty__actions .el-button {
  margin: 0;
}

.adb-empty__command {
  display: flex;
  align-items: center;
  gap: 9px;
  margin-top: 18px;
  padding: 7px 11px;
  color: var(--rp-faint);
  font-size: 10px;
  background: #f8fbfc;
  border: 1px solid #edf3f6;
  border-radius: 9px;
}

.adb-empty__command code {
  color: #507085;
  font-size: 10.5px;
  background: transparent;
}

.adb-devices {
  padding: 0 14px 8px;
}

.adb-unauthorized {
  margin: 14px 8px 4px;
  padding: 10px 13px;
}

.adb-unauthorized > div {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.device-table {
  margin-top: 8px;
}

.device-cell {
  display: flex;
  align-items: center;
  gap: 10px;
}

.device-cell__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 31px;
  height: 31px;
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
  border-radius: 10px;
}

.device-cell__text {
  min-width: 0;
}

.device-cell__text strong {
  display: block;
  overflow: hidden;
  color: var(--rp-ink);
  font-size: 12.5px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.device-cell__text span {
  display: block;
  margin-top: 1px;
  overflow: hidden;
  color: var(--rp-muted);
  font-size: 10px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.transport-label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: #496d83;
  font-size: 11px;
}

.device-product {
  color: var(--rp-muted);
  font-size: 11.5px;
}

.adb-card__path {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 22px;
  color: var(--rp-faint);
  font-size: 10px;
  background: #f8fbfc;
  border-top: 1px solid #edf3f6;
}

.adb-card__path code {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: #55758a;
  font-size: 10.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.adb-card__path .el-button {
  flex: none;
  padding: 0;
  font-size: 10.5px;
}

.wireless-card__body {
  padding-top: 14px;
}

.wireless-address-input {
  width: 100%;
}

.wireless-address-input__chevron {
  color: #7a8da6;
  cursor: pointer;
  transition: color 0.2s ease;
}

.wireless-address-input__chevron:hover {
  color: var(--rp-brand-600);
}

.wireless-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 28px;
  margin-top: 8px;
  color: var(--rp-muted);
  font-size: 10.5px;
}

.wireless-record,
.wireless-meta__hint {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  min-width: 0;
}

.wireless-record {
  color: #496d83;
}

.wireless-record strong {
  color: var(--rp-brand-800);
  font-weight: 700;
}

.wireless-record__sep {
  margin: 0 2px;
  color: var(--rp-faint);
}

.wireless-save {
  flex: none;
  margin: 0 !important;
  padding: 4px 6px;
  font-size: 10.5px;
}

.wireless-save .app-icon {
  margin-right: 3px;
}

.wireless-tips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-top: 10px;
  color: var(--rp-faint);
  font-size: 10.5px;
}

.wireless-tips span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.wireless-tips__warning {
  color: #a15c07;
}

/* The suggestion list is teleported to <body>; these slot classes still carry
   the component scope id, so the option layout stays scoped and safe. */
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
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.address-option__text strong {
  overflow: hidden;
  color: var(--rp-ink);
  font-size: 12.5px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.address-option__text small {
  color: var(--rp-muted);
  font-size: 10.5px;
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

@keyframes device-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 1180px) {
  .transport-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 760px) {
  .adb-card__head {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
