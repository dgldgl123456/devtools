<template>
  <div class="page-view dashboard">
    <PageHeader
      eyebrow="OVERVIEW"
      title="工作台"
      description="集中查看本机工具链状态、常用入口与最近活动。右侧所有操作都会对应当前工作区的真实本机能力。"
    >
      <template #actions>
        <el-button
          :loading="envLoading"
          @click="refreshDiagnosis(true)"
        >
          重新诊断
        </el-button>
        <el-button type="primary" @click="navigate('devices')">
          连接设备
        </el-button>
      </template>
    </PageHeader>

    <section class="hero">
      <div class="hero__texture"></div>
      <div class="hero__content">
        <div class="hero__kicker">
          <span class="hero__kicker-dot"></span>
          LOCAL DESKTOP ASSISTANT
        </div>
        <h2>机器人开发环境，<br />一屏掌握。</h2>
        <p>
          从环境诊断、设备连接，到固件烧录与报告归档，把分散在终端里的工具链操作收进同一个桌面工作台。
        </p>
        <div class="hero__actions">
          <el-button class="hero__primary" @click="navigate('env')">
            运行环境诊断
          </el-button>
          <el-button class="hero__ghost" @click="navigate('toolbox')">
            浏览工具箱
            <AppIcon name="arrow-right" :size="14" />
          </el-button>
        </div>
        <button class="hero__workspace" type="button" :title="workspacePath" @click="openWorkspace">
          <AppIcon name="folder" :size="14" />
          <span>当前工作区</span>
          <strong>{{ workspaceLabel }}</strong>
          <AppIcon name="arrow-up-right" :size="13" />
        </button>
      </div>

      <div class="hero__visual">
        <div
          class="hero__ring"
          :class="{ 'is-loading': envLoading && !envData, 'is-warning': envNeedsAttention }"
          :style="{ '--score': envScore }"
        >
          <div class="hero__ring-inner">
            <span class="hero__ring-label">环境健康度</span>
            <strong>{{ scoreText }}</strong>
            <span class="hero__ring-hint">{{ scoreHint }}</span>
          </div>
        </div>
        <div class="hero__chips">
          <span v-for="chip in heroChips" :key="chip.name" class="hero__chip">
            <i :class="`is-${chip.status}`"></i>
            {{ chip.name }}
          </span>
        </div>
        <div class="hero__checked">
          <AppIcon name="clock" :size="13" />
          <span v-if="envData">最近诊断 {{ formatRelative(envData.checkedAt) }}</span>
          <span v-else-if="envLoading">正在读取本机工具链…</span>
          <span v-else>尚未完成环境诊断</span>
        </div>
      </div>
    </section>

    <section class="stat-grid">
      <article v-for="stat in stats" :key="stat.label" class="stat-card rp-card">
        <div class="stat-card__icon" :class="`tone-${stat.tone}`">
          <AppIcon :name="stat.icon" :size="19" />
        </div>
        <div class="stat-card__body">
          <div class="stat-card__label">{{ stat.label }}</div>
          <div class="stat-card__value">{{ stat.value }}</div>
          <div class="stat-card__hint">{{ stat.hint }}</div>
        </div>
      </article>
    </section>

    <section class="main-grid">
      <article class="rp-card env-card">
        <div class="rp-card__head">
          <div>
            <p class="rp-section-label">TOOLCHAIN</p>
            <h3 class="rp-card__title">核心工具就绪情况</h3>
            <p class="rp-card__subtitle">按必装项计算健康度，可选工具作为加分项单独统计。</p>
          </div>
          <button class="rp-link" type="button" @click="navigate('env')">
            完整诊断
            <AppIcon name="chevron-right" :size="14" />
          </button>
        </div>
        <div class="rp-card__body env-card__body">
          <div v-if="envData" class="env-card__summary">
            <div class="env-card__summary-main">
              <strong>{{ envData.requiredReady }} / {{ envData.requiredTotal }}</strong>
              <span>必装工具已就绪</span>
            </div>
            <div class="env-card__summary-track">
              <span :style="{ width: `${requiredPercent}%` }"></span>
            </div>
            <div class="env-card__summary-side">
              可选工具 {{ envData.optionalReady }} / {{ envData.optionalTotal }}
            </div>
          </div>
          <div v-if="envData" class="env-list">
            <div v-for="tool in requiredTools" :key="tool.id" class="env-row">
              <div class="env-row__badge" :class="`is-${tool.status}`">
                <AppIcon :name="tool.icon" :size="15" />
              </div>
              <div class="env-row__main">
                <div class="env-row__name">{{ tool.name }}</div>
                <div class="env-row__meta">
                  <span v-if="tool.version">{{ tool.version }}</span>
                  <span v-else-if="tool.status === 'missing'">{{ tool.installHint }}</span>
                  <span v-else>{{ tool.error || '命令执行异常' }}</span>
                </div>
              </div>
              <span class="rp-pill" :class="`rp-pill--${statusTone(tool.status)}`">
                {{ statusLabel(tool.status) }}
              </span>
            </div>
          </div>
          <div v-else class="env-loading">
            <div class="env-loading__pulse"></div>
            <div>
              <strong>{{ envLoading ? '正在检查本机工具链' : '尚未运行环境诊断' }}</strong>
              <p>
                {{
                  envLoading
                    ? '正在读取 PATH、命令版本与系统环境，请稍候。'
                    : '运行一次诊断，确认 Node.js、npm、Git 与 ADB 是否可以正常使用。'
                }}
              </p>
            </div>
            <el-button
              v-if="!envLoading"
              type="primary"
              @click="navigate('env')"
            >
              去诊断
            </el-button>
          </div>
        </div>
      </article>

      <article class="rp-card flow-card">
        <div class="rp-card__head">
          <div>
            <p class="rp-section-label">QUICK START</p>
            <h3 class="rp-card__title">推荐流程</h3>
            <p class="rp-card__subtitle">按顺序完成一次完整的本地工具链准备。</p>
          </div>
        </div>
        <div class="rp-card__body flow-card__body">
          <button
            v-for="step in flowSteps"
            :key="step.id"
            class="flow-step"
            :class="`is-${step.state}`"
            type="button"
            @click="navigate(step.page)"
          >
            <span class="flow-step__index">
              <AppIcon v-if="step.state === 'done'" name="check" :size="14" :stroke-width="2.4" />
              <span v-else>{{ step.number }}</span>
            </span>
            <span class="flow-step__main">
              <strong>{{ step.title }}</strong>
              <small>{{ step.subtitle }}</small>
            </span>
            <AppIcon name="chevron-right" :size="15" />
          </button>
        </div>
      </article>
    </section>

    <section class="main-grid bottom-grid">
      <article class="rp-card activity-card">
        <div class="rp-card__head">
          <div>
            <p class="rp-section-label">ACTIVITY</p>
            <h3 class="rp-card__title">最近活动</h3>
            <p class="rp-card__subtitle">来自本机 Operations Log 的最近操作记录。</p>
          </div>
          <button class="rp-link" type="button" @click="navigate('logs')">
            查看全部
            <AppIcon name="chevron-right" :size="14" />
          </button>
        </div>
        <div class="rp-card__body activity-card__body">
          <div v-if="logsLoading && !recentLogs.length" class="activity-loading">
            <span v-for="n in 3" :key="n" class="skeleton-line"></span>
          </div>
          <div v-else-if="recentLogs.length" class="activity-list">
            <div v-for="log in recentLogs" :key="`${log.time}-${log.message}`" class="activity-row">
              <span class="activity-row__icon" :class="`is-${log.level}`">
                <AppIcon :name="logIcon(log.level)" :size="14" />
              </span>
              <div class="activity-row__main">
                <strong>{{ log.message }}</strong>
                <span>{{ log.scope }} · {{ formatRelative(log.time) }}</span>
              </div>
            </div>
          </div>
          <div v-else class="activity-empty">
            <AppIcon name="logs" :size="22" />
            <p>还没有本机操作记录，完成一次环境诊断后会出现在这里。</p>
          </div>
        </div>
      </article>

      <article class="rp-card quick-card">
        <div class="rp-card__head">
          <div>
            <p class="rp-section-label">SHORTCUTS</p>
            <h3 class="rp-card__title">快捷入口</h3>
            <p class="rp-card__subtitle">跳转到常用的工具链操作页面。</p>
          </div>
        </div>
        <div class="rp-card__body quick-card__body">
          <button
            v-for="link in quickLinks"
            :key="link.page"
            class="quick-link"
            type="button"
            @click="navigate(link.page)"
          >
            <span class="quick-link__icon">
              <AppIcon :name="link.icon" :size="18" />
            </span>
            <span class="quick-link__text">
              <strong>{{ link.title }}</strong>
              <small>{{ link.caption }}</small>
            </span>
            <AppIcon name="arrow-up-right" :size="13" />
          </button>
        </div>
      </article>
    </section>
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import type { PageId, ToolInfo } from '@shared/types'
import AppIcon from '../components/AppIcon.vue'
import PageHeader from '../components/PageHeader.vue'
import {
  refreshEnvironment,
  refreshLogs,
  refreshReports,
  store,
  toErrorMessage
} from '../store'
import { formatDateTime, formatRelative, workspaceName } from '../utils/format'
import type { LogLevel, ToolStatus } from '@shared/types'

interface HeroChip {
  name: string
  status: string
}

interface StatCard {
  icon: string
  label: string
  value: string
  hint: string
  tone: string
}

interface FlowStep {
  id: string
  number: number
  title: string
  subtitle: string
  page: PageId
  state: 'done' | 'active' | 'pending'
}

interface QuickLink {
  page: PageId
  title: string
  caption: string
  icon: string
}

const TOOL_ICONS: Record<string, string> = {
  node: 'box',
  npm: 'toolbox',
  git: 'file',
  adb: 'plug',
  python: 'terminal',
  dotnet: 'chip',
  pnpm: 'package',
  code: 'monitor'
}

export default defineComponent({
  name: 'DashboardPage',
  components: { PageHeader, AppIcon },
  data() {
    return {
      quickLinks: [
        {
          page: 'devices',
          title: '设备连接',
          caption: 'ADB 设备与无线调试',
          icon: 'plug'
        },
        {
          page: 'network',
          title: '一键配网',
          caption: 'USB ADB 配置有线 / Wi-Fi',
          icon: 'wifi'
        },
        {
          page: 'firmware',
          title: '固件烧录',
          caption: '烧录向导与计划生成',
          icon: 'upload'
        },
        {
          page: 'serial',
          title: '串口终端',
          caption: '连接配置与输出面板',
          icon: 'terminal'
        },
        {
          page: 'can',
          title: 'CAN 监视',
          caption: '电机遥测与安全提醒',
          icon: 'can'
        },
        {
          page: 'model3d',
          title: '3D 模型',
          caption: 'URDF 渲染与关节调节',
          icon: 'box'
        },
        {
          page: 'reports',
          title: '报告中心',
          caption: '诊断与计划归档',
          icon: 'file'
        }
      ] as QuickLink[]
    }
  },
  computed: {
    envData() {
      return store.env.data
    },
    envLoading(): boolean {
      return store.env.loading
    },
    envError(): string | null {
      return store.env.error
    },
    envNeedsAttention(): boolean {
      return !!this.envData && this.envData.requiredReady < this.envData.requiredTotal
    },
    envScore(): number {
      return this.envData ? this.envData.score : 0
    },
    scoreText(): string {
      if (this.envLoading && !this.envData) return '…'
      if (this.envError && !this.envData) return '!'
      if (!this.envData) return '—'
      return `${this.envData.score}`
    },
    scoreHint(): string {
      if (this.envLoading && !this.envData) return '检测中'
      if (this.envError && !this.envData) return '诊断失败'
      if (!this.envData) return '尚未诊断'
      return this.envNeedsAttention ? '需要处理' : '状态良好'
    },
    requiredPercent(): number {
      if (!this.envData || !this.envData.requiredTotal) return 0
      return Math.round((this.envData.requiredReady / this.envData.requiredTotal) * 100)
    },
    requiredTools(): Array<ToolInfo & { icon: string }> {
      if (!this.envData) return []
      return this.envData.tools
        .filter((tool) => tool.required)
        .map((tool) => ({ ...tool, icon: TOOL_ICONS[tool.id] || 'circle' }))
    },
    heroChips(): HeroChip[] {
      if (!this.envData) {
        return ['Node.js', 'npm', 'Git', 'ADB'].map((name) => ({ name, status: 'pending' }))
      }
      return this.envData.tools
        .filter((tool) => ['node', 'npm', 'git', 'adb'].includes(tool.id))
        .map((tool) => ({
          name: tool.name,
          status: tool.status === 'ready' ? 'ready' : tool.status === 'missing' ? 'missing' : 'error'
        }))
    },
    workspacePath(): string {
      return store.settings.workspacePath
    },
    workspaceLabel(): string {
      return workspaceName(this.workspacePath)
    },
    reportsCount(): number {
      return store.reports.length
    },
    logsLoading(): boolean {
      return store.logsLoading
    },
    recentLogs() {
      return store.logs.slice(0, 5)
    },
    stats(): StatCard[] {
      const env = this.envData
      return [
        {
          icon: 'shield',
          label: '必装工具',
          value: env ? `${env.requiredReady} / ${env.requiredTotal}` : '—',
          hint: env
            ? this.envNeedsAttention
              ? `${env.requiredTotal - env.requiredReady} 项需要处理`
              : '核心依赖全部就绪'
            : this.envLoading
              ? '正在检测'
              : '尚未诊断',
          tone: env && !this.envNeedsAttention ? 'primary' : 'neutral'
        },
        {
          icon: 'toolbox',
          label: '可选工具',
          value: env ? `${env.optionalReady} / ${env.optionalTotal}` : '—',
          hint: env ? 'Python / .NET / pnpm / VS Code' : '尚未统计',
          tone: 'blue'
        },
        {
          icon: 'file',
          label: '报告归档',
          value: String(this.reportsCount),
          hint: this.reportsCount ? '已保存在本机报告目录' : '还没有保存报告',
          tone: 'primary'
        },
        {
          icon: 'clock',
          label: '最近诊断',
          value: env ? formatRelative(env.checkedAt) : '—',
          hint: env ? formatDateTime(env.checkedAt) : '运行诊断后记录时间',
          tone: 'neutral'
        }
      ]
    },
    flowSteps(): FlowStep[] {
      const env = this.envData
      const devices = store.devices.data
      const adbTool = env ? env.tools.find((tool) => tool.id === 'adb') : null
      const connected = devices && devices.available && devices.devices.length > 0
      return [
        {
          id: 'env',
          number: 1,
          title: '诊断本机环境',
          subtitle: env
            ? env.requiredReady === env.requiredTotal
              ? '必装工具已就绪'
              : '有必装工具需要安装或修复'
            : '检查 Node.js / npm / Git / ADB',
          page: 'env',
          state: env ? 'done' : 'active'
        },
        {
          id: 'devices',
          number: 2,
          title: '连接调试设备',
          subtitle: connected
            ? `已发现 ${devices?.devices.length} 台 ADB 设备`
            : adaptSummary(adbTool?.status),
          page: 'devices',
          state: connected ? 'done' : env && adbTool?.status === 'ready' ? 'active' : 'pending'
        },
        {
          id: 'firmware',
          number: 3,
          title: '准备固件烧录',
          subtitle: '选择目标与镜像，生成并保存烧录计划',
          page: 'firmware',
          state: connected ? 'active' : 'pending'
        },
        {
          id: 'reports',
          number: 4,
          title: '归档诊断结果',
          subtitle: this.reportsCount ? `已归档 ${this.reportsCount} 份报告` : '把诊断结果保存到报告中心',
          page: 'reports',
          state: this.reportsCount ? 'done' : 'pending'
        }
      ]
    }
  },
  watch: {
    envData(): void {
      if (this.envData) void refreshLogs(120)
    }
  },
  mounted() {
    if (store.settings.autoDiagnose && !this.envData && !this.envLoading) {
      void this.refreshDiagnosis(false)
    }
    if (!store.logs.length) void refreshLogs()
    if (!store.reports.length) void refreshReports()
  },
  methods: {
    navigate(page: PageId): void {
      this.$emit('navigate', page)
    },
    async refreshDiagnosis(notify: boolean): Promise<void> {
      if (this.envLoading) return
      try {
        await refreshEnvironment(true)
        await refreshLogs(120)
        if (notify) this.$message.success('环境诊断已更新')
      } catch (error) {
        if (notify) this.$message.error(toErrorMessage(error))
      }
    },
    async openWorkspace(): Promise<void> {
      if (!this.workspacePath) {
        this.$message.warning('还没有设置工作区目录')
        return
      }
      const error = await window.toolchain.openPath(this.workspacePath)
      if (error) this.$message.error(error)
    },
    statusTone(status: ToolStatus): string {
      if (status === 'ready') return 'success'
      if (status === 'missing') return 'warning'
      return 'danger'
    },
    statusLabel(status: ToolStatus): string {
      if (status === 'ready') return '就绪'
      if (status === 'missing') return '未安装'
      return '异常'
    },
    logIcon(level: LogLevel): string {
      if (level === 'success') return 'check'
      if (level === 'warn') return 'alert'
      if (level === 'error') return 'alert'
      return 'activity'
    },
    formatRelative(value: string): string {
      return formatRelative(value)
    },
    formatDateTime(value: string): string {
      return formatDateTime(value)
    }
  }
})

function adaptSummary(status: ToolStatus | undefined): string {
  if (!status) return '等待环境诊断结果'
  if (status === 'ready') return '扫描 ADB 设备并建立调试通道'
  return 'ADB 未就绪，先完成环境诊断'
}
</script>

<style scoped>
.dashboard {
  padding-bottom: 48px;
}

.hero {
  position: relative;
  display: flex;
  align-items: stretch;
  justify-content: space-between;
  min-height: 278px;
  padding: 30px 34px;
  overflow: hidden;
  color: #fff;
  background: radial-gradient(circle at 84% 12%, rgba(143, 176, 232, 0.28), transparent 31%),
    radial-gradient(circle at 8% 110%, rgba(10, 60, 150, 0.4), transparent 42%),
    linear-gradient(118deg, #03122d 0%, #061d4a 44%, #0a3c96 100%);
  border: 1px solid rgba(255, 255, 255, 0.07);
  border-radius: var(--rp-radius-xl);
  box-shadow: 0 22px 55px rgba(9, 37, 55, 0.18);
}

.hero__texture {
  position: absolute;
  inset: 0;
  background-image: radial-gradient(rgba(255, 255, 255, 0.13) 1px, transparent 1px);
  background-size: 24px 24px;
  mask-image: linear-gradient(90deg, transparent 42%, #000 100%);
  opacity: 0.32;
}

.hero::after {
  position: absolute;
  top: -150px;
  right: 120px;
  width: 310px;
  height: 310px;
  pointer-events: none;
  content: '';
  border: 1px solid rgba(198, 215, 243, 0.17);
  border-radius: 50%;
  box-shadow: 0 0 0 28px rgba(198, 215, 243, 0.03), 0 0 0 62px rgba(198, 215, 243, 0.018);
}

.hero__content {
  position: relative;
  z-index: 1;
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: flex-start;
  max-width: 610px;
}

.hero__kicker {
  display: flex;
  align-items: center;
  gap: 8px;
  color: #c6d7f3;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.18em;
}

.hero__kicker-dot {
  width: 6px;
  height: 6px;
  background: var(--rp-brand-200);
  border-radius: 50%;
  box-shadow: 0 0 0 4px rgba(198, 215, 243, 0.13);
  animation: rp-dot-pulse 1.9s ease-in-out infinite;
}

.hero h2 {
  margin: 13px 0 10px;
  color: #fff;
  font-size: 34px;
  font-weight: 750;
  line-height: 1.3;
  letter-spacing: -0.025em;
}

.hero p {
  max-width: 505px;
  margin: 0;
  color: #b6cfdb;
  font-size: 12.5px;
  line-height: 1.85;
}

.hero__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 20px;
}

.hero__actions .el-button {
  height: 38px;
  margin: 0;
}

.hero__primary {
  color: #082f75 !important;
  background: #fff !important;
  border-color: #fff !important;
  box-shadow: 0 12px 24px rgba(0, 0, 0, 0.16) !important;
}

.hero__primary:hover,
.hero__primary:focus {
  color: #082f75 !important;
  background: #f4f7fd !important;
  border-color: #f4f7fd !important;
}

.hero__ghost {
  color: #e4ecfa !important;
  background: rgba(255, 255, 255, 0.06) !important;
  border-color: rgba(255, 255, 255, 0.18) !important;
}

.hero__ghost:hover,
.hero__ghost:focus {
  color: #fff !important;
  background: rgba(255, 255, 255, 0.12) !important;
  border-color: rgba(228, 236, 250, 0.36) !important;
}

.hero__ghost :deep(.app-icon) {
  margin-left: 5px;
}

.hero__workspace {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  max-width: 100%;
  margin-top: 16px;
  padding: 6px 10px;
  color: #a9c5d3;
  font-size: 11px;
  background: rgba(3, 12, 32, 0.22);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 8px;
}

.hero__workspace:hover {
  color: #f4f7fd;
  background: rgba(255, 255, 255, 0.08);
}

.hero__workspace strong {
  max-width: 170px;
  overflow: hidden;
  color: #e4ecfa;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hero__visual {
  position: relative;
  z-index: 1;
  display: flex;
  flex: 0 0 300px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding-left: 20px;
}

.hero__ring {
  position: relative;
  display: grid;
  width: 150px;
  height: 150px;
  place-items: center;
  background: conic-gradient(
    var(--rp-brand-200) calc(var(--score, 0) * 1%),
    rgba(255, 255, 255, 0.12) 0
  );
  border-radius: 50%;
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.09), 0 0 44px rgba(198, 215, 243, 0.12);
}

.hero__ring.is-loading {
  background: conic-gradient(
    rgba(198, 215, 243, 0.92) 0 16%,
    rgba(255, 255, 255, 0.12) 16% 100%
  );
  animation: ring-rotate 1.7s linear infinite;
}

.hero__ring.is-warning {
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.09), 0 0 44px rgba(251, 191, 36, 0.12);
}

.hero__ring::before {
  position: absolute;
  inset: 9px;
  content: '';
  background: #061d4a;
  border: 1px solid rgba(255, 255, 255, 0.05);
  border-radius: 50%;
  box-shadow: inset 0 0 22px rgba(2, 15, 40, 0.55);
}

.hero__ring-inner {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  text-align: center;
}

.hero__ring-label {
  color: #c6d7f3;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.06em;
}

.hero__ring-inner strong {
  margin: 4px 0 2px;
  color: #fff;
  font-family: var(--rp-font-mono);
  font-size: 40px;
  font-weight: 700;
  line-height: 1;
}

.hero__ring-hint {
  color: #a8c5cf;
  font-size: 10px;
}

.hero__chips {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
  max-width: 270px;
  margin-top: 14px;
}

.hero__chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 8px;
  color: #bbd6de;
  font-size: 10px;
  background: rgba(255, 255, 255, 0.055);
  border: 1px solid rgba(255, 255, 255, 0.07);
  border-radius: 7px;
}

.hero__chip i {
  width: 5px;
  height: 5px;
  background: #b9c9d2;
  border-radius: 50%;
}

.hero__chip i.is-ready {
  background: #c6d7f3;
}

.hero__chip i.is-missing {
  background: #fbbf24;
}

.hero__chip i.is-error {
  background: #fca5a5;
}

.hero__checked {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 9px;
  color: #85a6b6;
  font-size: 10px;
}

.stat-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  margin-top: 18px;
}

.stat-card {
  display: flex;
  align-items: flex-start;
  gap: 13px;
  padding: 17px 18px;
  box-shadow: 0 4px 16px rgba(16, 42, 67, 0.03);
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}

.stat-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 12px 28px rgba(16, 42, 67, 0.07);
}

.stat-card__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 38px;
  height: 38px;
  border-radius: 12px;
}

.stat-card__icon.tone-primary {
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
}

.stat-card__icon.tone-blue {
  color: var(--rp-brand-600);
  background: var(--rp-brand-50);
}

.stat-card__icon.tone-neutral {
  color: var(--rp-muted);
  background: #f2f4f8;
}

.stat-card__body {
  min-width: 0;
}

.stat-card__label {
  color: var(--rp-muted);
  font-size: 11.5px;
  font-weight: 600;
}

.stat-card__value {
  margin: 2px 0 2px;
  color: var(--rp-ink);
  font-family: var(--rp-font-mono);
  font-size: 21px;
  font-weight: 700;
  line-height: 1.35;
  white-space: nowrap;
}

.stat-card__hint {
  overflow: hidden;
  color: var(--rp-faint);
  font-size: 10.5px;
  line-height: 1.5;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.main-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.38fr) minmax(310px, 0.82fr);
  gap: 16px;
  margin-top: 16px;
}

.env-card,
.flow-card,
.activity-card,
.quick-card {
  min-width: 0;
}

.env-card__body {
  padding-top: 16px;
}

.env-card__summary {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 14px;
  background: #f4f7fd;
  border: 1px solid #e4ecfa;
  border-radius: 12px;
}

.env-card__summary-main {
  display: flex;
  flex: none;
  align-items: baseline;
  gap: 5px;
  color: var(--rp-muted);
  font-size: 11px;
}

.env-card__summary-main strong {
  color: var(--rp-brand-700);
  font-family: var(--rp-font-mono);
  font-size: 18px;
}

.env-card__summary-track {
  flex: 1;
  height: 6px;
  overflow: hidden;
  background: #e4ecfa;
  border-radius: 99px;
}

.env-card__summary-track span {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, var(--rp-brand-700), var(--rp-brand-500));
  border-radius: inherit;
  transition: width 0.45s ease;
}

.env-card__summary-side {
  flex: none;
  color: var(--rp-muted);
  font-size: 10.5px;
}

.env-list {
  display: grid;
  gap: 3px;
  margin-top: 8px;
}

.env-row {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 9px 4px;
  border-bottom: 1px solid #eef3f6;
}

.env-row:last-child {
  border-bottom: 0;
}

.env-row__badge {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 32px;
  height: 32px;
  color: #537387;
  background: #f0f6f9;
  border-radius: 10px;
}

.env-row__badge.is-ready {
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
}

.env-row__badge.is-missing {
  color: #a15c07;
  background: #fff6e5;
}

.env-row__badge.is-error {
  color: var(--rp-danger);
  background: #fff1f1;
}

.env-row__main {
  flex: 1;
  min-width: 0;
}

.env-row__name {
  color: var(--rp-ink);
  font-size: 12.5px;
  font-weight: 700;
}

.env-row__meta {
  margin-top: 1px;
  overflow: hidden;
  color: var(--rp-muted);
  font-family: var(--rp-font-mono);
  font-size: 10.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.env-loading {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 20px 4px 10px;
}

.env-loading__pulse {
  flex: none;
  width: 40px;
  height: 40px;
  background: var(--rp-brand-soft);
  border: 3px solid #c6d7f3;
  border-top-color: var(--rp-brand-600);
  border-radius: 50%;
  animation: ring-rotate 1.3s linear infinite;
}

.env-loading strong {
  color: var(--rp-ink);
  font-size: 13px;
}

.env-loading p {
  margin: 3px 0 0;
  color: var(--rp-muted);
  font-size: 11.5px;
  line-height: 1.65;
}

.env-loading .el-button {
  flex: none;
  margin-left: auto;
}

.flow-card__body {
  padding-top: 12px;
}

.flow-step {
  display: flex;
  align-items: center;
  gap: 11px;
  width: 100%;
  margin-bottom: 4px;
  padding: 10px 10px;
  color: var(--rp-muted);
  text-align: left;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 11px;
  transition: background-color 0.18s ease, border-color 0.18s ease;
}

.flow-step:last-child {
  margin-bottom: 0;
}

.flow-step:hover {
  background: #f4f7fd;
  border-color: #e4ecfa;
}

.flow-step__index {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 26px;
  height: 26px;
  color: #6f8798;
  font-family: var(--rp-font-mono);
  font-size: 11px;
  font-weight: 700;
  background: #f1f5f8;
  border: 1px solid #e5edf2;
  border-radius: 9px;
}

.flow-step.is-active .flow-step__index {
  color: #fff;
  background: var(--rp-brand-700);
  border-color: var(--rp-brand-700);
  box-shadow: 0 5px 12px rgba(10, 60, 150, 0.2);
}

.flow-step.is-done .flow-step__index {
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
  border-color: #c6d7f3;
}

.flow-step__main {
  flex: 1;
  min-width: 0;
}

.flow-step__main strong {
  display: block;
  color: var(--rp-ink);
  font-size: 12.5px;
  font-weight: 700;
}

.flow-step.is-pending .flow-step__main strong {
  color: #5d7384;
}

.flow-step__main small {
  display: block;
  margin-top: 1px;
  overflow: hidden;
  color: var(--rp-muted);
  font-size: 10.5px;
  line-height: 1.5;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.flow-step .app-icon {
  color: #a7b8c5;
}

.bottom-grid {
  grid-template-columns: minmax(0, 1.12fr) minmax(310px, 0.88fr);
}

.activity-card__body {
  padding-top: 14px;
}

.activity-list {
  display: grid;
  gap: 2px;
}

.activity-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 8px 3px;
  border-bottom: 1px solid #eef3f6;
}

.activity-row:last-child {
  border-bottom: 0;
}

.activity-row__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 27px;
  height: 27px;
  color: #57798d;
  background: #eff5f8;
  border-radius: 9px;
}

.activity-row__icon.is-success {
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
}

.activity-row__icon.is-warn {
  color: #a15c07;
  background: #fff6e5;
}

.activity-row__icon.is-error {
  color: var(--rp-danger);
  background: #fff1f1;
}

.activity-row__main {
  min-width: 0;
}

.activity-row__main strong {
  display: block;
  overflow: hidden;
  color: var(--rp-ink);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.55;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.activity-row__main span {
  color: var(--rp-faint);
  font-size: 10.5px;
}

.activity-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 170px;
  color: #a2b3c0;
  text-align: center;
}

.activity-empty p {
  max-width: 270px;
  margin: 8px 0 0;
  font-size: 11.5px;
  line-height: 1.7;
}

.activity-loading {
  display: grid;
  gap: 13px;
  padding: 8px 0;
}

.skeleton-line {
  display: block;
  height: 13px;
  background: linear-gradient(90deg, #eff4f7, #f8fbfc, #eff4f7);
  background-size: 200% 100%;
  border-radius: 6px;
  animation: shimmer 1.4s linear infinite;
}

.skeleton-line:nth-child(2) {
  width: 78%;
}

.skeleton-line:nth-child(3) {
  width: 88%;
}

.quick-card__body {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  padding-top: 16px;
}

.quick-link {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 10px;
  text-align: left;
  background: #f8fbfc;
  border: 1px solid #e9f0f4;
  border-radius: 11px;
  transition: background-color 0.18s ease, border-color 0.18s ease, transform 0.18s ease;
}

.quick-link:hover {
  background: #fff;
  border-color: #c6d7f3;
  transform: translateY(-1px);
}

.quick-link__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 32px;
  height: 32px;
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
  border-radius: 10px;
}

.quick-link__text {
  flex: 1;
  min-width: 0;
}

.quick-link__text strong {
  display: block;
  overflow: hidden;
  color: var(--rp-ink);
  font-size: 12px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.quick-link__text small {
  display: block;
  overflow: hidden;
  color: var(--rp-faint);
  font-size: 10px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.quick-link .app-icon {
  color: #9fb3c2;
}

@keyframes ring-rotate {
  to {
    transform: rotate(360deg);
  }
}

@keyframes shimmer {
  to {
    background-position: -200% 0;
  }
}

@media (max-width: 1280px) {
  .hero h2 {
    font-size: 30px;
  }

  .hero__visual {
    flex-basis: 260px;
  }

  .stat-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .main-grid,
  .bottom-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 1020px) {
  .hero {
    flex-direction: column;
    padding: 26px;
  }

  .hero__visual {
    flex-basis: auto;
    flex-direction: row;
    flex-wrap: wrap;
    justify-content: flex-start;
    gap: 16px;
    padding: 22px 0 0;
  }

  .hero__chips {
    justify-content: flex-start;
    margin-top: 0;
  }

  .hero__checked {
    margin-top: 0;
  }
}

@media (max-width: 760px) {
  .stat-grid,
  .quick-card__body {
    grid-template-columns: minmax(0, 1fr);
  }

  .hero__actions .el-button {
    width: 100%;
  }

  .env-card__summary {
    flex-wrap: wrap;
  }

  .env-card__summary-track {
    order: 3;
    flex-basis: 100%;
  }
}
</style>
