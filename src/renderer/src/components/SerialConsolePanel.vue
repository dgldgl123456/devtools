<template>
  <div class="serial-panel" :class="{ 'is-embedded': embedded }">
    <div class="rp-notice rp-notice--info panel-notice">
      <AppIcon class="rp-notice__icon" name="terminal" :size="17" />
      <div>
        <strong>界面占位 · 串口驱动尚未接入</strong>
        <span>
          当前可以预览连接参数与终端布局。端口扫描、连接、发送与日志流会在后续版本接入本机串口驱动后开放。
        </span>
      </div>
    </div>

    <div class="console-grid">
      <div class="console-main">
        <section class="rp-card config-card">
          <div class="rp-card__head config-card__head">
            <div>
              <p class="rp-section-label">CONNECTION</p>
              <h3 class="rp-card__title">连接参数</h3>
              <p class="rp-card__subtitle">选择端口与通信参数，连接后在这里查看设备输出。</p>
            </div>
            <span class="rp-pill rp-pill--warning">
              <span class="rp-dot"></span>
              未连接
            </span>
          </div>
          <div class="rp-card__body">
            <div class="field-row">
              <label class="field field--port">
                <span>端口</span>
                <el-select v-model="port" disabled placeholder="尚未发现串口">
                  <el-option label="等待驱动接入" value="" />
                </el-select>
              </label>
              <label class="field">
                <span>波特率</span>
                <el-select v-model="baud">
                  <el-option v-for="value in baudRates" :key="value" :label="String(value)" :value="value" />
                </el-select>
              </label>
              <label class="field field--small">
                <span>数据位</span>
                <el-select v-model="dataBits">
                  <el-option label="8" :value="8" />
                  <el-option label="7" :value="7" />
                </el-select>
              </label>
              <label class="field field--small">
                <span>校验位</span>
                <el-select v-model="parity">
                  <el-option label="无" value="none" />
                  <el-option label="奇校验" value="odd" />
                  <el-option label="偶校验" value="even" />
                </el-select>
              </label>
              <label class="field field--small">
                <span>停止位</span>
                <el-select v-model="stopBits">
                  <el-option label="1" :value="1" />
                  <el-option label="1.5" :value="1.5" />
                  <el-option label="2" :value="2" />
                </el-select>
              </label>
            </div>
            <div class="config-actions">
              <el-tooltip content="串口驱动将在后续版本接入" placement="top">
                <span class="disabled-wrap">
                  <el-button type="primary" disabled>连接串口</el-button>
                </span>
              </el-tooltip>
              <span class="config-actions__hint">
                连接前请确认端口未被其他调试工具占用，并核对目标设备的电平与线序。
              </span>
            </div>
          </div>
        </section>

        <section class="terminal-card rp-card">
          <div class="terminal-card__head">
            <div class="terminal-card__title">
              <span class="terminal-dots">
                <i></i><i></i><i></i>
              </span>
              <span>串口输出</span>
              <span class="terminal-card__badge">未连接</span>
            </div>
            <el-button text disabled>清空</el-button>
          </div>
          <div class="terminal-card__body">
            <div class="terminal-empty">
              <div class="terminal-empty__icon">
                <AppIcon name="terminal" :size="28" />
              </div>
              <strong>等待串口连接</strong>
              <p>连接成功后，设备日志会实时显示在这里。当前版本只保留终端布局与交互占位。</p>
              <div class="terminal-empty__line">
                <span>→</span>
                <code>serial port not connected</code>
              </div>
            </div>
          </div>
          <div class="terminal-card__composer">
            <el-input
              v-model="command"
              disabled
              placeholder="连接串口后，可在这里输入要发送的命令或文本"
            >
              <template #append>
                <el-button disabled>发送</el-button>
              </template>
            </el-input>
          </div>
        </section>
      </div>

      <aside class="console-side">
        <section class="rp-card side-card">
          <div class="rp-card__head">
            <div>
              <p class="rp-section-label">CHECKLIST</p>
              <h3 class="rp-card__title">连接前检查</h3>
            </div>
          </div>
          <div class="rp-card__body side-card__body">
            <ol class="check-list">
              <li v-for="(item, index) in checks" :key="item">
                <span>{{ index + 1 }}</span>
                <p>{{ item }}</p>
              </li>
            </ol>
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
            <div class="planned-tags">
              <span v-for="tag in planned" :key="tag">
                <AppIcon name="check" :size="12" />
                {{ tag }}
              </span>
            </div>
            <div class="side-tip">
              <AppIcon name="info" :size="14" />
              <span>串口通道接入后，本页会复用设备连接中的同一套端口管理。</span>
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
  name: 'SerialConsolePanel',
  components: { AppIcon },
  props: {
    embedded: {
      type: Boolean,
      default: false
    }
  },
  data() {
    return {
      port: '',
      baud: 115200,
      dataBits: 8,
      parity: 'none',
      stopBits: 1,
      command: '',
      baudRates: [9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600],
      checks: [
        '确认串口端口没有被其他终端或烧录工具占用。',
        '核对目标设备的电平、TX/RX 线序与是否需要共地。',
        '确认波特率、数据位、校验位和停止位与设备配置一致。',
        '发送命令时确认设备要求的换行符，避免出现无响应。'
      ],
      planned: ['端口枚举', '实时日志流', '命令历史', '十六进制显示', '自动换行', '日志导出']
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

.console-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(260px, 0.65fr);
  gap: 16px;
}

.console-main {
  display: grid;
  gap: 16px;
  min-width: 0;
}

.config-card__head {
  align-items: center;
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
  min-width: 108px;
}

.field > span {
  color: var(--rp-muted);
  font-size: 10.5px;
  font-weight: 600;
}

.field--port {
  flex-basis: 185px;
}

.field--small {
  flex-basis: 94px;
  min-width: 88px;
}

.field :deep(.el-select) {
  width: 100%;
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

.terminal-card {
  overflow: hidden;
  background: #041b45;
  border-color: #12346f;
  box-shadow: 0 18px 42px rgba(6, 26, 38, 0.16);
}

.terminal-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 50px;
  padding: 0 18px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.075);
}

.terminal-card__title {
  display: flex;
  align-items: center;
  gap: 10px;
  color: #d4e8ee;
  font-size: 12px;
  font-weight: 600;
}

.terminal-dots {
  display: flex;
  gap: 5px;
}

.terminal-dots i {
  width: 8px;
  height: 8px;
  background: #3c6174;
  border-radius: 50%;
}

.terminal-dots i:first-child {
  background: #b85a5a;
}

.terminal-dots i:nth-child(2) {
  background: #c19745;
}

.terminal-dots i:nth-child(3) {
  background: #5b85d0;
}

.terminal-card__badge {
  padding: 2px 8px;
  color: #f5c26b;
  font-size: 9.5px;
  font-weight: 600;
  background: rgba(245, 194, 107, 0.08);
  border: 1px solid rgba(245, 194, 107, 0.16);
  border-radius: 6px;
}

.terminal-card__head :deep(.el-button) {
  padding: 0;
  color: #6f8da0;
  font-size: 11px;
}

.terminal-card__head :deep(.el-button.is-disabled) {
  color: #506c7d;
  background: transparent;
}

.terminal-card__body {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 265px;
  padding: 26px;
  background-image: radial-gradient(rgba(255, 255, 255, 0.055) 1px, transparent 1px);
  background-size: 22px 22px;
}

.terminal-empty {
  max-width: 390px;
  text-align: center;
}

.terminal-empty__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  margin: 0 auto 13px;
  color: #8fb0e8;
  background: rgba(10, 60, 150, 0.1);
  border: 1px solid rgba(198, 215, 243, 0.12);
  border-radius: 17px;
}

.terminal-empty strong {
  color: #d9eaf0;
  font-size: 13.5px;
  font-weight: 650;
}

.terminal-empty p {
  margin: 6px 0 15px;
  color: #7e9bad;
  font-size: 11.5px;
  line-height: 1.75;
}

.terminal-empty__line {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 7px 11px;
  color: #5f8093;
  font-size: 10.5px;
  background: rgba(0, 0, 0, 0.13);
  border-radius: 8px;
}

.terminal-empty__line span {
  color: #c6d7f3;
}

.terminal-empty__line code {
  padding: 0;
  color: #6f8ea1;
  font-size: 10.5px;
  background: transparent;
}

.terminal-card__composer {
  padding: 12px 16px 15px;
  border-top: 1px solid rgba(255, 255, 255, 0.075);
}

.terminal-card__composer :deep(.el-input__wrapper) {
  background: rgba(0, 0, 0, 0.16);
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.09) inset;
}

.terminal-card__composer :deep(.el-input.is-disabled .el-input__wrapper) {
  background: rgba(0, 0, 0, 0.16);
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.09) inset;
}

.terminal-card__composer :deep(.el-input__inner) {
  color: #a8c0cd;
  -webkit-text-fill-color: #a8c0cd;
  background: transparent;
}

.terminal-card__composer :deep(.el-input__inner::placeholder) {
  color: #5e7b8d;
  -webkit-text-fill-color: #5e7b8d;
}

.terminal-card__composer :deep(.el-input-group__append) {
  color: #6e8b9c;
  background: rgba(255, 255, 255, 0.04);
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.09) inset;
}

.terminal-card__composer :deep(.el-input-group__append .el-button) {
  color: #6e8b9c;
  background: transparent;
  border: 0;
  box-shadow: none;
}

.console-side {
  display: grid;
  align-content: start;
  gap: 14px;
  min-width: 0;
}

.side-card__body {
  padding-top: 14px;
}

.check-list {
  display: grid;
  gap: 13px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.check-list li {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.check-list li > span {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 21px;
  height: 21px;
  margin-top: 1px;
  color: var(--rp-brand-700);
  font-family: var(--rp-font-mono);
  font-size: 9.5px;
  font-weight: 700;
  background: var(--rp-brand-soft);
  border-radius: 7px;
}

.check-list p {
  margin: 0;
  color: var(--rp-muted);
  font-size: 11.5px;
  line-height: 1.7;
}

.planned-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.planned-tags span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  color: #44677e;
  font-size: 10px;
  font-weight: 600;
  background: #f4f9fb;
  border: 1px solid #e4eff4;
  border-radius: 7px;
}

.side-tip {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin-top: 13px;
  color: var(--rp-faint);
  font-size: 10.5px;
  line-height: 1.65;
}

.side-tip :deep(.app-icon) {
  flex: none;
  margin-top: 2px;
}

@media (max-width: 1180px) {
  .console-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .console-side {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 760px) {
  .console-side {
    grid-template-columns: minmax(0, 1fr);
  }

  .config-actions {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
