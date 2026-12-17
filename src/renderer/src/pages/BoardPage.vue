<template>
  <div class="page-view board-page">
    <PageHeader
      eyebrow="BOARD VALIDATION"
      title="板卡检测"
      description="对齐 RoboParty Studio 的板卡检查项：快照、USB 3.0、BMS、软件版本、HPM 固件与四路 CAN。"
    >
      <template #actions>
        <el-tooltip content="板卡检测执行器尚未接入" placement="top">
          <span class="disabled-wrap">
            <el-button type="primary" disabled>
              一键升级并检测
            </el-button>
          </span>
        </el-tooltip>
        <el-button @click="navigate('devices')">设备连接</el-button>
      </template>
    </PageHeader>

    <div class="rp-notice rp-notice--info">
      <AppIcon class="rp-notice__icon" name="info" :size="17" />
      <div>
        <strong>界面占位 · 板卡检测执行器尚未接入</strong>
        <span>
          这里保留了 Studio 的检查项、判定说明和交互布局。设备连接、升级、刷写与 CAN 复检不会在本页执行，
          所有单项按钮保持禁用。
        </span>
      </div>
    </div>

    <section class="board-summary rp-card">
      <div class="board-summary__state">
        <span class="board-summary__icon"><AppIcon name="chip" :size="24" /></span>
        <div>
          <p class="rp-section-label">DEVICE STATUS</p>
          <h2>{{ connectedCount ? `发现 ${connectedCount} 台 ADB 设备` : '尚未连接主控板' }}</h2>
          <p>
            {{
              connectedCount
                ? '设备已在线，但板卡检测执行器尚未接入，检测项仍保持禁用。'
                : '请先完成环境诊断并通过 ADB 连接主控板；板卡检测执行器接入后即可开始检查。'
            }}
          </p>
        </div>
      </div>
      <div class="board-summary__metrics">
        <div>
          <span>检查项</span>
          <strong>{{ checks.length }}</strong>
        </div>
        <div>
          <span>已执行</span>
          <strong>0</strong>
        </div>
        <div>
          <span>待处理</span>
          <strong>0</strong>
        </div>
        <div>
          <span>状态</span>
          <span class="rp-pill">
            <span class="rp-dot"></span>
            占位
          </span>
        </div>
      </div>
    </section>

    <div class="board-grid">
      <section class="rp-card checks-card">
        <div class="rp-card__head checks-card__head">
          <div>
            <p class="rp-section-label">CHECKS</p>
            <h3 class="rp-card__title">检查项</h3>
            <p class="rp-card__subtitle">每项检查独立执行、独立显示结果；单项失败不会清空其他项目。</p>
          </div>
          <span class="rp-pill">0 / {{ checks.length }} 已执行</span>
        </div>
        <div class="rp-card__body checks-card__body">
          <div v-for="check in checks" :key="check.id" class="check-item">
            <span class="check-item__icon" :class="`tone-${check.tone}`">
              <AppIcon :name="check.icon" :size="18" />
            </span>
            <div class="check-item__main">
              <div class="check-item__title">
                <strong>{{ check.title }}</strong>
                <span class="rp-pill">{{ check.tag }}</span>
              </div>
              <p>{{ check.description }}</p>
            </div>
            <span class="rp-pill check-item__status">待检测</span>
            <el-tooltip content="检测执行器尚未接入" placement="top">
              <span class="disabled-wrap">
                <el-button disabled>运行</el-button>
              </span>
            </el-tooltip>
          </div>
        </div>
      </section>

      <aside class="board-side">
        <section class="rp-card prereq-card">
          <div class="rp-card__head">
            <div>
              <p class="rp-section-label">PREREQUISITES</p>
              <h3 class="rp-card__title">接入前提</h3>
            </div>
          </div>
          <div class="rp-card__body prereq-card__body">
            <div v-for="item in prerequisites" :key="item.label" class="prereq-item">
              <span class="prereq-item__icon" :class="`is-${item.tone}`">
                <AppIcon
                  :name="item.tone === 'ok' ? 'check' : item.tone === 'warn' ? 'alert' : 'info'"
                  :size="14"
                />
              </span>
              <div>
                <strong>{{ item.label }}</strong>
                <span>{{ item.detail }}</span>
              </div>
            </div>
          </div>
          <div class="prereq-card__actions">
            <el-button @click="navigate('env')">环境诊断</el-button>
            <el-button @click="navigate('devices')">设备连接</el-button>
          </div>
        </section>

        <section class="rp-card source-card">
          <div class="rp-card__head">
            <div>
              <p class="rp-section-label">REFERENCE</p>
              <h3 class="rp-card__title">能力来源</h3>
            </div>
          </div>
          <div class="rp-card__body source-card__body">
            <p>
              检查项参考本机 RoboParty Studio 的板卡页：板卡快照、USB 3.0（RP012）、BMS（RP021
              及其依赖 RP020）、联网软件版本、软件升级、HPM 刷写与四路 CAN 检查。
            </p>
            <ul>
              <li>任一温区超过 90°C 时，Studio 会显示高温警报；90°C 本身不触发。</li>
              <li>升级与刷写任务保留板端中断锁，失败记录不会自动重跑。</li>
              <li>检查项的执行规则由 Studio 与板端 TUI 负责，本页不对判定规则做二次改写。</li>
            </ul>
          </div>
        </section>
      </aside>
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import type { PageId } from '@shared/types'
import AppIcon from '../components/AppIcon.vue'
import PageHeader from '../components/PageHeader.vue'
import { store } from '../store'

interface BoardCheck {
  id: string
  title: string
  tag: string
  description: string
  icon: string
  tone: string
}

interface Prerequisite {
  label: string
  detail: string
  tone: 'ok' | 'warn' | 'info'
}

export default defineComponent({
  name: 'BoardPage',
  components: { PageHeader, AppIcon },
  data() {
    return {
      checks: [
        {
          id: 'snapshot',
          title: '板卡快照',
          tag: 'snapshot.get',
          description: '读取板端状态、温区与版本信息，为后续检查提供同一块板卡的上下文。',
          icon: 'activity',
          tone: 'primary'
        },
        {
          id: 'usb3',
          title: 'USB 3.0',
          tag: 'RP012',
          description: '单独调用 USB 3.0 检测插件，保留原始报告，不依赖快照或持久任务。',
          icon: 'usb',
          tone: 'blue'
        },
        {
          id: 'bms',
          title: 'BMS',
          tag: 'RP021',
          description: '在 5 秒观察期内等待新数据；读取失败、断开、无新数据或服务异常均不通过。',
          icon: 'shield',
          tone: 'neutral'
        },
        {
          id: 'network-version',
          title: '联网软件版本',
          tag: 'Version',
          description: '与软件包通道比对版本，并保留本次启动与板卡的联网确认结果。',
          icon: 'wifi',
          tone: 'blue'
        },
        {
          id: 'software',
          title: '软件升级',
          tag: 'Upgrade',
          description: '按当前软件包版本执行升级，失败的持久任务需人工确认中断记录。',
          icon: 'package',
          tone: 'primary'
        },
        {
          id: 'hpm',
          title: 'HPM 固件',
          tag: 'Firmware',
          description: '刷写包内 HPM 固件并检查结果，原始证据独立保留。',
          icon: 'upload',
          tone: 'neutral'
        },
        {
          id: 'can',
          title: '四路 CAN',
          tag: 'CAN × 4',
          description: '检查四路 CAN 通信状态，与 Studio 的板卡检查范围保持一致。',
          icon: 'can',
          tone: 'primary'
        }
      ] as BoardCheck[]
    }
  },
  computed: {
    envData() {
      return store.env.data
    },
    connectedCount(): number {
      const result = store.devices.data
      if (!result) return 0
      return result.devices.filter((device) => device.state === 'device').length
    },
    prerequisites(): Prerequisite[] {
      const adb = this.envData ? this.envData.tools.find((tool) => tool.id === 'adb') : null
      const envState =
        adb && adb.status === 'ready'
          ? { label: 'ADB 工具', detail: `可用 · ${adb.version || '版本未知'}`, tone: 'ok' as const }
          : this.envData
            ? { label: 'ADB 工具', detail: '未就绪，请先完成环境诊断与安装', tone: 'warn' as const }
            : { label: 'ADB 工具', detail: '尚未完成环境诊断', tone: 'info' as const }

      const connected = this.connectedCount > 0
      return [
        envState,
        {
          label: '主控板连接',
          detail: connected
            ? `${this.connectedCount} 台设备在线`
            : store.devices.data
              ? '没有在线的 ADB 设备'
              : '尚未扫描 ADB 设备',
          tone: connected ? 'ok' : 'info'
        },
        {
          label: '板端 TUI',
          detail: '需要兼容的 robopi-tui；当前版本不做实际探测',
          tone: 'info'
        },
        {
          label: '检测执行器',
          detail: '尚未接入，本页不会执行真实设备操作',
          tone: 'warn'
        }
      ]
    }
  },
  methods: {
    navigate(page: PageId): void {
      this.$emit('navigate', page)
    }
  }
})
</script>

<style scoped>
.board-page .rp-notice > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.board-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 26px;
  padding: 22px 24px;
  margin: 16px 0;
  overflow: hidden;
  background: radial-gradient(circle at 98% -30%, rgba(10, 60, 150, 0.1), transparent 35%), #fff;
}

.board-summary__state {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}

.board-summary__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 52px;
  height: 52px;
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
  border-radius: 16px;
}

.board-summary__state h2 {
  margin: 4px 0 3px;
  color: var(--rp-ink);
  font-size: 19px;
  font-weight: 750;
  letter-spacing: -0.01em;
}

.board-summary__state p:not(.rp-section-label) {
  max-width: 590px;
  margin: 0;
  color: var(--rp-muted);
  font-size: 11.5px;
  line-height: 1.7;
}

.board-summary__metrics {
  display: flex;
  flex: none;
  gap: 26px;
}

.board-summary__metrics > div {
  min-width: 66px;
}

.board-summary__metrics > div > span:first-child {
  display: block;
  color: var(--rp-faint);
  font-size: 10px;
  font-weight: 600;
}

.board-summary__metrics > div > strong {
  display: block;
  margin-top: 3px;
  color: var(--rp-ink);
  font-family: var(--rp-font-mono);
  font-size: 22px;
  font-weight: 700;
  line-height: 1.2;
}

.board-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(300px, 0.55fr);
  gap: 16px;
  align-items: start;
}

.checks-card__head {
  align-items: center;
  padding-bottom: 14px;
}

.checks-card__body {
  padding-top: 0;
}

.check-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 3px;
  border-bottom: 1px solid #edf2f6;
}

.check-item:last-child {
  border-bottom: 0;
}

.check-item__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 37px;
  height: 37px;
  color: #53758a;
  background: #eff5f8;
  border-radius: 11px;
}

.check-item__icon.tone-primary {
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
}

.check-item__icon.tone-blue {
  color: var(--rp-brand-600);
  background: var(--rp-brand-50);
}

.check-item__icon.tone-neutral {
  color: var(--rp-muted);
  background: #f2f4f8;
}

.check-item__main {
  flex: 1;
  min-width: 0;
}

.check-item__title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px;
}

.check-item__title strong {
  color: var(--rp-ink);
  font-size: 12.5px;
  font-weight: 700;
}

.check-item__title .rp-pill {
  min-height: 19px;
  padding: 0 7px;
  font-family: var(--rp-font-mono);
  font-size: 9px;
  font-weight: 500;
}

.check-item__main p {
  margin: 3px 0 0;
  color: var(--rp-muted);
  font-size: 10.5px;
  line-height: 1.6;
}

.check-item__status {
  flex: none;
}

.disabled-wrap {
  display: inline-block;
  flex: none;
}

.disabled-wrap .el-button {
  width: 64px;
  height: 32px;
  padding: 0;
}

.board-side {
  display: grid;
  gap: 14px;
  min-width: 0;
}

.prereq-card__body {
  display: grid;
  gap: 2px;
  padding-top: 14px;
}

.prereq-item {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 9px 0;
  border-bottom: 1px solid #eef3f6;
}

.prereq-item:last-child {
  border-bottom: 0;
}

.prereq-item__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 25px;
  height: 25px;
  color: #56788d;
  background: #eff5f8;
  border-radius: 8px;
}

.prereq-item__icon.is-ok {
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
}

.prereq-item__icon.is-warn {
  color: #a15c07;
  background: #fff6e5;
}

.prereq-item strong {
  display: block;
  color: var(--rp-ink);
  font-size: 11.5px;
  font-weight: 700;
}

.prereq-item span:not(.prereq-item__icon) {
  display: block;
  margin-top: 2px;
  color: var(--rp-muted);
  font-size: 10.5px;
  line-height: 1.55;
}

.prereq-card__actions {
  display: flex;
  gap: 8px;
  padding: 0 22px 20px;
}

.prereq-card__actions .el-button {
  flex: 1;
  margin: 0;
}

.source-card__body {
  padding-top: 14px;
}

.source-card__body p {
  margin: 0 0 11px;
  color: var(--rp-muted);
  font-size: 11px;
  line-height: 1.75;
}

.source-card__body ul {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.source-card__body li {
  position: relative;
  padding-left: 12px;
  color: var(--rp-muted);
  font-size: 10.5px;
  line-height: 1.7;
}

.source-card__body li::before {
  position: absolute;
  top: 8px;
  left: 0;
  width: 4px;
  height: 4px;
  content: '';
  background: #8fb0e8;
  border-radius: 50%;
}

@media (max-width: 1280px) {
  .board-summary {
    align-items: flex-start;
    flex-direction: column;
  }

  .board-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .board-side {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 860px) {
  .board-side {
    grid-template-columns: minmax(0, 1fr);
  }

  .check-item {
    flex-wrap: wrap;
  }
}
</style>
