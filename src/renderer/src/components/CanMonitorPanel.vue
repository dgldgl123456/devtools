<template>
  <div class="can-panel">
    <div class="rp-notice rp-notice--info panel-notice">
      <AppIcon class="rp-notice__icon" name="can" :size="17" />
      <div>
        <strong>界面占位 · CAN FD 通道尚未接入</strong>
        <span>
          当前可以预览与 Studio 对齐的 ZLG 连接参数和遥测表。适配器连接、ID 检测与遥测刷新将在硬件通道接入后开放。
        </span>
      </div>
    </div>

    <section class="rp-card can-config">
      <div class="rp-card__head">
        <div>
          <p class="rp-section-label">ZLG CAN FD</p>
          <h3 class="rp-card__title">CAN FD 连接</h3>
          <p class="rp-card__subtitle">
            连接后自动检测 ID 1～8 并实时刷新；广播控制 1～7。仅发送零力矩通信，不使能、不标零。
          </p>
        </div>
        <span class="rp-pill rp-pill--warning">
          <span class="rp-dot"></span>
          未连接
        </span>
      </div>
      <div class="rp-card__body">
        <div class="field-row">
          <label class="field field--wide">
            <span>设备型号</span>
            <el-select v-model="deviceType">
              <el-option
                v-for="item in deviceTypes"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </label>
          <label class="field">
            <span>仲裁域速率（bps）</span>
            <el-select v-model="nominalBitrate">
              <el-option
                v-for="value in nominalBitrates"
                :key="value"
                :label="formatBitrate(value)"
                :value="value"
              />
            </el-select>
          </label>
          <label class="field">
            <span>数据域速率（bps）</span>
            <el-select v-model="dataBitrate">
              <el-option
                v-for="value in dataBitrates"
                :key="value"
                :label="formatBitrate(value)"
                :value="value"
              />
            </el-select>
          </label>
          <label class="field field--tiny">
            <span>设备索引</span>
            <el-input-number v-model="deviceIndex" :min="0" :max="15" controls-position="right" />
          </label>
          <label class="field field--tiny">
            <span>通道</span>
            <el-input-number v-model="channel" :min="0" :max="7" controls-position="right" />
          </label>
          <label class="field field--switch">
            <span>120Ω 终端电阻</span>
            <el-switch v-model="terminalResistance" />
          </label>
          <label class="field field--switch">
            <span>CAN FD BRS</span>
            <el-switch v-model="brs" />
          </label>
        </div>
        <div class="config-actions">
          <el-tooltip content="ZLG 适配器通道将在后续版本接入" placement="top">
            <span class="disabled-wrap">
              <el-button type="primary" disabled>连接 CAN FD</el-button>
            </span>
          </el-tooltip>
          <span class="config-actions__hint">
            总线两端通常各需一个 120Ω 终端电阻，重复或缺少终端电阻都可能影响通信。
          </span>
        </div>
      </div>
    </section>

    <div class="can-grid">
      <section class="rp-card telemetry-card">
        <div class="rp-card__head telemetry-card__head">
          <div>
            <p class="rp-section-label">TELEMETRY</p>
            <h3 class="rp-card__title">电机遥测</h3>
            <p class="rp-card__subtitle">只显示本次检测到的电机，自动刷新；超过 1 秒未反馈会标记通信中断。</p>
          </div>
          <span class="rp-pill">0 台在线</span>
        </div>
        <div class="telemetry-table">
          <el-table
            :data="motors"
            empty-text="连接 CAN 适配器后，将自动检测 ID 1～8 并实时显示遥测数据。"
          >
            <el-table-column prop="id" label="ID" width="70" align="center" />
            <el-table-column prop="position" label="位置 / °" min-width="100" align="right" />
            <el-table-column prop="speed" label="速度 / rad·s⁻¹" min-width="120" align="right" />
            <el-table-column prop="current" label="Iq / A" min-width="95" align="right" />
            <el-table-column prop="motorTemp" label="电机 / ℃" min-width="96" align="right" />
            <el-table-column prop="mosTemp" label="MOS / ℃" min-width="92" align="right" />
            <el-table-column prop="voltage" label="母线 / V" min-width="92" align="right" />
            <el-table-column prop="state" label="反馈状态" min-width="120" />
          </el-table>
        </div>
      </section>

      <aside class="can-side">
        <section class="rp-card side-card safety-card">
          <div class="rp-card__head">
            <div>
              <p class="rp-section-label">SAFETY</p>
              <h3 class="rp-card__title">安全说明</h3>
            </div>
          </div>
          <div class="rp-card__body safety-card__body">
            <div class="safety-item">
              <span><AppIcon name="shield" :size="15" /></span>
              <p>连接不会使能或标零电机；本模块只用于发送零力矩通信。</p>
            </div>
            <div class="safety-item">
              <span><AppIcon name="alert" :size="15" /></span>
              <p>接入硬件前请确认台架周围无人、机械臂活动范围内无遮挡，并保证急停可用。</p>
            </div>
            <div class="safety-item">
              <span><AppIcon name="can" :size="15" /></span>
              <p>若出现通信异常，先核查终端电阻、线束与适配器驱动，再尝试重连。</p>
            </div>
          </div>
        </section>

        <section class="rp-card side-card">
          <div class="rp-card__head">
            <div>
              <p class="rp-section-label">PLANNED</p>
              <h3 class="rp-card__title">规划能力</h3>
            </div>
          </div>
          <div class="rp-card__body side-card__body">
            <div class="planned-line">
              <span>ID 1～8 自动检测</span>
              <span class="rp-pill">规划中</span>
            </div>
            <div class="planned-line">
              <span>20Hz 实时遥测</span>
              <span class="rp-pill">规划中</span>
            </div>
            <div class="planned-line">
              <span>200 帧零力矩测试</span>
              <span class="rp-pill">规划中</span>
            </div>
            <div class="planned-line">
              <span>通信中断与故障标记</span>
              <span class="rp-pill">规划中</span>
            </div>
          </div>
        </section>
      </aside>
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import AppIcon from './AppIcon.vue'

export default defineComponent({
  name: 'CanMonitorPanel',
  components: { AppIcon },
  data() {
    return {
      deviceType: 'USBCANFD-MINI',
      nominalBitrate: 1000000,
      dataBitrate: 5000000,
      deviceIndex: 0,
      channel: 0,
      terminalResistance: true,
      brs: false,
      motors: [] as unknown[],
      deviceTypes: [
        { value: 'USBCANFD-MINI', label: 'USBCANFD-100U-mini' },
        { value: 'USBCANFD-100U', label: 'USBCANFD-100U（非 mini）' }
      ],
      nominalBitrates: [250000, 500000, 1000000],
      dataBitrates: [2000000, 4000000, 5000000, 8000000]
    }
  },
  methods: {
    formatBitrate(value: number): string {
      if (value >= 1000000) return `${value / 1000000} Mbps`
      return `${value / 1000} kbps`
    }
  }
})
</script>

<style scoped>
.panel-notice {
  margin-bottom: 14px;
}

.panel-notice > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.field-row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 12px;
}

.field {
  display: flex;
  flex: 1 1 130px;
  flex-direction: column;
  gap: 5px;
  min-width: 112px;
}

.field > span {
  color: var(--rp-muted);
  font-size: 10.5px;
  font-weight: 600;
  white-space: nowrap;
}

.field--wide {
  flex-basis: 196px;
}

.field--tiny {
  flex: 0 0 96px;
  min-width: 88px;
}

.field--switch {
  flex: 0 0 auto;
  min-width: 106px;
}

.field :deep(.el-select),
.field :deep(.el-input-number) {
  width: 100%;
}

.field--switch :deep(.el-switch) {
  height: 38px;
  line-height: 38px;
}

.config-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 16px;
}

.disabled-wrap {
  display: inline-block;
}

.config-actions__hint {
  color: var(--rp-faint);
  font-size: 10.5px;
  line-height: 1.6;
}

.can-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(270px, 0.5fr);
  gap: 16px;
  margin-top: 16px;
}

.telemetry-card {
  min-width: 0;
  overflow: hidden;
}

.telemetry-card__head {
  align-items: center;
  padding-bottom: 14px;
}

.telemetry-table {
  padding: 0 8px 8px;
}

.telemetry-table :deep(.el-table th.el-table__cell) {
  background: #f8fbfc !important;
}

.telemetry-table :deep(.el-table__empty-block) {
  min-height: 215px;
}

.telemetry-table :deep(.el-table__empty-text) {
  max-width: 360px;
  color: var(--rp-faint);
  font-size: 11.5px;
  line-height: 1.8;
}

.can-side {
  display: grid;
  align-content: start;
  gap: 14px;
  min-width: 0;
}

.safety-card__body,
.side-card__body {
  padding-top: 14px;
}

.safety-item {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 9px 0;
  border-bottom: 1px solid #eef3f6;
}

.safety-item:last-child {
  border-bottom: 0;
}

.safety-item > span {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 26px;
  height: 26px;
  color: #a15c07;
  background: #fff6e5;
  border-radius: 8px;
}

.safety-item p {
  margin: 2px 0 0;
  color: var(--rp-muted);
  font-size: 11px;
  line-height: 1.65;
}

.planned-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 0;
  color: var(--rp-text);
  font-size: 11.5px;
  border-bottom: 1px solid #eef3f6;
}

.planned-line:last-child {
  border-bottom: 0;
}

@media (max-width: 1280px) {
  .can-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .can-side {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 820px) {
  .can-side {
    grid-template-columns: minmax(0, 1fr);
  }

  .config-actions {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
