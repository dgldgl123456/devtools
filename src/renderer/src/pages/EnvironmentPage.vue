<template>
  <div class="page-view env-page">
    <PageHeader
      eyebrow="ENVIRONMENT"
      title="环境诊断"
      description="检查本机 PATH、工具版本与系统资源，定位缺失的依赖。诊断只读取本机信息，不会安装软件或修改系统配置。"
    >
      <template #actions>
        <el-button :disabled="!envData" @click="copySummary">
          复制摘要
        </el-button>
        <el-button
          :disabled="!envData"
          :loading="saving"
          @click="handleSaveReport"
        >
          保存报告
        </el-button>
        <el-button type="primary" :loading="envLoading" @click="runDiagnosis(true)">
          重新检测
        </el-button>
      </template>
    </PageHeader>

    <div v-if="envError" class="rp-notice rp-notice--danger env-error-notice">
      <AppIcon class="rp-notice__icon" name="alert" :size="17" />
      <div>
        <strong>{{ envData ? '刷新诊断失败，当前显示上一次结果。' : '诊断执行失败。' }}</strong>
        <div>{{ envError }}</div>
      </div>
    </div>

    <section class="overview-grid">
      <article class="rp-card health-card" :class="healthTone">
        <div
          class="health-ring"
          :class="{ 'is-loading': envLoading && !envData }"
          :style="{ '--score': envScore }"
        >
          <div class="health-ring__inner">
            <span>HEALTH</span>
            <strong>{{ scoreText }}</strong>
            <small>核心就绪度</small>
          </div>
        </div>
        <div class="health-copy">
          <p class="rp-section-label">CORE TOOLCHAIN</p>
          <h2>{{ healthTitle }}</h2>
          <p>{{ healthDescription }}</p>
          <div v-if="envData" class="health-chips">
            <span class="rp-pill rp-pill--success">
              必装 {{ envData.requiredReady }} / {{ envData.requiredTotal }}
            </span>
            <span class="rp-pill rp-pill--info">
              可选 {{ envData.optionalReady }} / {{ envData.optionalTotal }}
            </span>
            <span class="rp-pill">
              <AppIcon name="clock" :size="12" />
              {{ formatDateTime(envData.checkedAt) }}
            </span>
          </div>
          <div v-else-if="envLoading" class="health-loading">
            <span class="health-loading__dot"></span>
            正在扫描本机环境，这通常只需要几秒钟
          </div>
        </div>
      </article>

      <article class="rp-card system-card">
        <div class="rp-card__head">
          <div>
            <p class="rp-section-label">MACHINE</p>
            <h3 class="rp-card__title">本机环境</h3>
          </div>
          <span class="rp-pill">{{ envData ? envData.system.arch : '—' }}</span>
        </div>
        <div class="rp-card__body system-card__body">
          <div v-if="envData" class="system-grid">
            <div v-for="item in systemItems" :key="item.label" class="system-item">
              <span class="system-item__icon"><AppIcon :name="item.icon" :size="15" /></span>
              <div class="system-item__main">
                <span>{{ item.label }}</span>
                <strong :title="item.value">{{ item.value }}</strong>
              </div>
            </div>
          </div>
          <div v-else class="system-placeholder">
            <AppIcon name="monitor" :size="22" />
            <span>{{ envLoading ? '正在读取系统信息…' : '完成诊断后显示操作系统、处理器与内存信息' }}</span>
          </div>
        </div>
      </article>
    </section>

    <section class="rp-card tools-card">
      <div class="rp-card__head tools-card__head">
        <div>
          <p class="rp-section-label">TOOLS</p>
          <h3 class="rp-card__title">工具链检查</h3>
          <p class="rp-card__subtitle">
            检查 Node.js、npm、Git、ADB 等常用开发工具。版本号来自实际命令输出，路径来自本机 PATH。
          </p>
        </div>
        <div v-if="envData" class="tools-summary">
          <span class="rp-pill rp-pill--success">
            <span class="rp-dot"></span>
            {{ readyToolCount }} 个可用
          </span>
          <span class="rp-pill">{{ envData.tools.length }} 个工具</span>
        </div>
      </div>
      <div v-if="envData" class="tools-body">
        <div v-for="group in toolGroups" :key="group.key" class="tool-group">
          <div class="tool-group__head">
            <span>{{ group.label }}</span>
            <span class="tool-group__count">{{ group.ready }} / {{ group.total }}</span>
          </div>
          <div class="tool-row tool-row--head">
            <span></span>
            <span>工具</span>
            <span>版本</span>
            <span>状态</span>
            <span class="tool-row__right">操作</span>
          </div>
          <div v-for="tool in group.items" :key="tool.id" class="tool-row">
            <span class="tool-row__badge" :class="`is-${tool.status}`">
              <AppIcon :name="tool.icon" :size="17" />
            </span>
            <div class="tool-row__main">
              <div class="tool-row__title">
                <strong>{{ tool.name }}</strong>
                <code>{{ tool.command }}</code>
              </div>
              <p>{{ tool.purpose }}</p>
              <div class="tool-row__hint">
                <template v-if="tool.path">
                  <span class="tool-row__label">PATH</span>
                  <span class="tool-row__path" :title="tool.path">{{ tool.path }}</span>
                </template>
                <template v-else>
                  <span class="tool-row__label">建议</span>
                  <span>{{ tool.installHint }}</span>
                </template>
              </div>
              <div v-if="tool.status === 'error' && tool.error" class="tool-row__error">
                {{ tool.error }}
              </div>
            </div>
            <div class="tool-row__version mono">
              {{ tool.version || '—' }}
              <small v-if="tool.status === 'ready'">{{ tool.durationMs }} ms</small>
            </div>
            <span class="rp-pill tool-row__status" :class="`rp-pill--${statusTone(tool.status)}`">
              {{ statusLabel(tool.status) }}
            </span>
            <div class="tool-row__action">
              <el-tooltip
                v-if="tool.status === 'ready' && tool.path"
                content="复制工具路径"
                placement="top"
              >
                <el-button text @click="copyText(tool.path)">
                  复制路径
                </el-button>
              </el-tooltip>
              <template v-else>
                <el-tooltip content="在浏览器中打开安装指引" placement="top">
                  <el-button text @click="openInstall(tool.installUrl)">
                    安装指引
                  </el-button>
                </el-tooltip>
              </template>
            </div>
          </div>
        </div>
      </div>
      <div v-else class="rp-card__body">
        <div v-if="envLoading" class="tools-loading">
          <div v-for="n in 4" :key="n" class="skeleton-row">
            <span class="skeleton-row__icon"></span>
            <span class="skeleton-row__line"></span>
          </div>
        </div>
        <div v-else class="rp-empty">
          <div class="rp-empty__icon"><AppIcon name="env" :size="28" /></div>
          <h3 class="rp-empty__title">还没有环境诊断结果</h3>
          <p class="rp-empty__text">
            运行诊断后，这里会列出每个工具的版本、安装位置与实际可用状态。
          </p>
          <el-button type="primary" @click="runDiagnosis(true)">
            开始诊断
          </el-button>
        </div>
      </div>
    </section>

    <section v-if="envData" class="bottom-grid">
      <article class="rp-card conclusion-card">
        <div class="rp-card__head">
          <div>
            <p class="rp-section-label">CONCLUSION</p>
            <h3 class="rp-card__title">诊断结论</h3>
            <p class="rp-card__subtitle">按当前检测结果整理，可直接随报告归档。</p>
          </div>
          <el-button
            type="primary"
            size="small"
            :loading="saving"
            @click="handleSaveReport"
          >
            保存诊断报告
          </el-button>
        </div>
        <div class="rp-card__body conclusion-body">
          <div v-for="check in checks" :key="check.label" class="check-row">
            <span class="check-row__icon" :class="`is-${check.tone}`">
              <AppIcon :name="check.tone === 'ok' ? 'check' : check.tone === 'warn' ? 'alert' : 'info'" :size="14" />
            </span>
            <div class="check-row__main">
              <strong>{{ check.label }}</strong>
              <span>{{ check.detail }}</span>
            </div>
          </div>
        </div>
      </article>

      <article class="rp-card advice-card">
        <div class="rp-card__head">
          <div>
            <p class="rp-section-label">ACTION ITEMS</p>
            <h3 class="rp-card__title">待处理与建议</h3>
            <p class="rp-card__subtitle">优先处理必装项，可选工具可按项目需要补充。</p>
          </div>
        </div>
        <div class="rp-card__body advice-body">
          <div v-if="attentionTools.length" class="advice-list">
            <div v-for="tool in attentionTools" :key="tool.id" class="advice-row">
              <div class="advice-row__main">
                <div class="advice-row__title">
                  <strong>{{ tool.name }}</strong>
                  <span class="rp-pill" :class="tool.required ? 'rp-pill--info' : ''">
                    {{ tool.required ? '必装' : '可选' }}
                  </span>
                </div>
                <p>{{ tool.error || tool.installHint }}</p>
              </div>
              <div class="advice-row__actions">
                <el-button text @click="copyText(tool.installHint)">
                  复制
                </el-button>
                <el-button text @click="openInstall(tool.installUrl)">
                  打开
                </el-button>
              </div>
            </div>
          </div>
          <div v-else class="advice-all-good">
            <div class="advice-all-good__icon"><AppIcon name="check" :size="24" :stroke-width="2.2" /></div>
            <div>
              <strong>当前没有需要处理的工具</strong>
              <p>所有已检查工具均可用，可以继续连接设备并准备固件烧录。</p>
            </div>
          </div>
        </div>
      </article>
    </section>
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import type { ToolInfo, ToolStatus } from '@shared/types'
import AppIcon from '../components/AppIcon.vue'
import PageHeader from '../components/PageHeader.vue'
import {
  refreshEnvironment,
  refreshReports,
  saveEnvironmentReport,
  store,
  toErrorMessage
} from '../store'
import { formatDateTime } from '../utils/format'

interface ToolGroup {
  key: string
  label: string
  total: number
  ready: number
  items: Array<ToolInfo & { icon: string }>
}

interface SystemItem {
  label: string
  value: string
  icon: string
}

interface CheckItem {
  label: string
  detail: string
  tone: 'ok' | 'warn' | 'info'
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
  name: 'EnvironmentPage',
  components: { PageHeader, AppIcon },
  data() {
    return {
      saving: false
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
    envScore(): number {
      return this.envData ? this.envData.score : 0
    },
    envNeedsAttention(): boolean {
      return !!this.envData && this.envData.requiredReady < this.envData.requiredTotal
    },
    scoreText(): string {
      if (this.envData) return `${this.envData.score}%`
      if (this.envLoading) return '…'
      if (this.envError) return '!'
      return '—'
    },
    healthTone(): string {
      if (!this.envData) return 'tone-idle'
      return this.envNeedsAttention ? 'tone-warning' : 'tone-good'
    },
    healthTitle(): string {
      if (this.envData) {
        if (this.envNeedsAttention) {
          return `有 ${this.envData.requiredTotal - this.envData.requiredReady} 项必装工具需要处理`
        }
        return '环境已就绪'
      }
      if (this.envLoading) return '正在检查本机环境'
      if (this.envError) return '诊断没有完成'
      return '等待一次环境诊断'
    },
    healthDescription(): string {
      if (this.envData) {
        return this.envNeedsAttention
          ? '缺失的必装工具会阻断对应的设备连接或调试能力。请按下方建议安装后重新检测。'
          : '必装工具全部可用。现在可以连接 ADB 设备，或在工具箱中查看其他能力入口。'
      }
      if (this.envLoading) return '正在读取 PATH、命令版本、处理器与内存信息，请稍候。'
      if (this.envError) return this.envError
      return '点击右上角的“重新检测”，检查 Node.js、npm、Git 与 ADB 是否可用。'
    },
    systemItems(): SystemItem[] {
      if (!this.envData) return []
      const system = this.envData.system
      const info = store.appInfo
      const runtime = info
        ? `Electron ${info.versions.electron} · Node ${info.versions.node}`
        : '—'
      return [
        {
          label: '操作系统',
          value: `${system.osName} ${system.release}`,
          icon: 'monitor'
        },
        {
          label: '处理器',
          value: `${system.cpuModel} · ${system.cpuCount} 核`,
          icon: 'chip'
        },
        {
          label: '内存',
          value: `${system.totalMemoryGb} GB（可用 ${system.freeMemoryGb} GB）`,
          icon: 'box'
        },
        {
          label: '架构 / 主机',
          value: `${system.arch} · ${system.hostname}`,
          icon: 'layer'
        },
        {
          label: '用户目录',
          value: system.homeDir,
          icon: 'folder'
        },
        {
          label: '运行时',
          value: runtime,
          icon: 'package'
        }
      ]
    },
    toolGroups(): ToolGroup[] {
      if (!this.envData) return []
      const decorate = (tool: ToolInfo): ToolInfo & { icon: string } => ({
        ...tool,
        icon: TOOL_ICONS[tool.id] || 'circle'
      })
      const required = this.envData.tools.filter((tool) => tool.required).map(decorate)
      const optional = this.envData.tools.filter((tool) => !tool.required).map(decorate)
      return [
        {
          key: 'required',
          label: '必装工具',
          total: required.length,
          ready: required.filter((tool) => tool.status === 'ready').length,
          items: required
        },
        {
          key: 'optional',
          label: '可选工具',
          total: optional.length,
          ready: optional.filter((tool) => tool.status === 'ready').length,
          items: optional
        }
      ]
    },
    readyToolCount(): number {
      return this.envData ? this.envData.tools.filter((tool) => tool.status === 'ready').length : 0
    },
    attentionTools(): Array<ToolInfo & { icon: string }> {
      if (!this.envData) return []
      return this.envData.tools
        .filter((tool) => tool.status !== 'ready')
        .sort((left, right) => Number(right.required) - Number(left.required))
        .map((tool) => ({ ...tool, icon: TOOL_ICONS[tool.id] || 'circle' }))
    },
    checks(): CheckItem[] {
      if (!this.envData) return []
      const requiredMissing = this.envData.requiredTotal - this.envData.requiredReady
      const adbReady = this.envData.tools.find((tool) => tool.id === 'adb')?.status === 'ready'
      const optionalMissing = this.envData.optionalTotal - this.envData.optionalReady
      const system = this.envData.system
      return [
        {
          label: '必装工具',
          detail:
            requiredMissing === 0
              ? 'Node.js、npm、Git 与 ADB 均已检测到可用版本。'
              : `${requiredMissing} 项必装工具尚未就绪，具体原因请看上方工具列表。`,
          tone: requiredMissing === 0 ? 'ok' : 'warn'
        },
        {
          label: 'ADB 调试通道',
          detail: adbReady
            ? 'ADB 命令可用，可以进入“设备连接”扫描或连接设备。'
            : 'ADB 当前不可用，设备连接与板卡操作暂时无法使用。',
          tone: adbReady ? 'ok' : 'warn'
        },
        {
          label: '可选工具',
          detail:
            optionalMissing === 0
              ? `${this.envData.optionalTotal} 项可选工具全部可用。`
              : `${optionalMissing} 项可选工具未安装，不影响核心流程，可按项目需要补充。`,
          tone: 'info'
        },
        {
          label: '本机运行环境',
          detail: `${system.osName} ${system.release} · ${system.arch} · ${system.cpuCount} 核 · ${system.totalMemoryGb} GB 内存。`,
          tone: 'info'
        }
      ]
    }
  },
  mounted() {
    const checkedAt = this.envData ? new Date(this.envData.checkedAt).getTime() : 0
    if (!this.envData || Date.now() - checkedAt > 10 * 60 * 1000) {
      void this.runDiagnosis(false)
    }
  },
  methods: {
    async runDiagnosis(notify: boolean): Promise<void> {
      if (this.envLoading) return
      try {
        await refreshEnvironment(true)
        if (notify) this.$message.success('环境诊断已更新')
      } catch (error) {
        if (notify) this.$message.error(toErrorMessage(error))
      }
    },
    async copySummary(): Promise<void> {
      if (!this.envData) return
      try {
        await window.toolchain.copyText(JSON.stringify(this.envData, null, 2))
        this.$message.success('诊断摘要已复制到剪贴板')
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      }
    },
    async copyText(text: string | null): Promise<void> {
      if (!text) return
      try {
        await window.toolchain.copyText(text)
        this.$message.success('已复制到剪贴板')
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      }
    },
    async openInstall(url: string): Promise<void> {
      try {
        await window.toolchain.openExternal(url)
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      }
    },
    async handleSaveReport(): Promise<void> {
      if (!this.envData || this.saving) return
      this.saving = true
      try {
        const record = await saveEnvironmentReport(this.envData)
        await refreshReports()
        this.$message.success(`报告已保存：${record.name}`)
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      } finally {
        this.saving = false
      }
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
    formatDateTime(value: string): string {
      return formatDateTime(value)
    }
  }
})
</script>

<style scoped>
.env-error-notice {
  margin-bottom: 16px;
}

.overview-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
  gap: 16px;
}

.health-card {
  display: flex;
  align-items: center;
  gap: 26px;
  min-height: 250px;
  padding: 26px 30px;
  overflow: hidden;
  background: radial-gradient(circle at 96% 3%, rgba(10, 60, 150, 0.09), transparent 34%), #fff;
}

.health-card::after {
  position: absolute;
  top: -70px;
  right: -65px;
  width: 190px;
  height: 190px;
  content: '';
  border: 1px solid rgba(23, 78, 166, 0.11);
  border-radius: 50%;
  box-shadow: 0 0 0 22px rgba(23, 78, 166, 0.025), 0 0 0 46px rgba(23, 78, 166, 0.018);
}

.health-card.tone-warning {
  background: radial-gradient(circle at 96% 3%, rgba(245, 158, 11, 0.1), transparent 34%), #fff;
}

.health-ring {
  position: relative;
  z-index: 1;
  display: grid;
  flex: none;
  width: 154px;
  height: 154px;
  place-items: center;
  background: conic-gradient(
    var(--rp-brand-600) calc(var(--score, 0) * 1%),
    #e8f0f3 0
  );
  border-radius: 50%;
  box-shadow: inset 0 0 0 1px rgba(10, 60, 150, 0.04);
}

.tone-warning .health-ring {
  background: conic-gradient(#d99322 calc(var(--score, 0) * 1%), #f1ece2 0);
}

.health-ring.is-loading {
  background: conic-gradient(var(--rp-brand-600) 0 16%, #e8f0f3 16% 100%);
  animation: health-rotate 1.5s linear infinite;
}

.health-ring::before {
  position: absolute;
  inset: 10px;
  content: '';
  background: #fff;
  border-radius: 50%;
  box-shadow: inset 0 0 0 1px #f4f7fd;
}

.health-ring__inner {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  line-height: 1.2;
}

.health-ring__inner span {
  color: #7e98a8;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.18em;
}

.health-ring__inner strong {
  margin: 6px 0 3px;
  color: var(--rp-ink);
  font-family: var(--rp-font-mono);
  font-size: 35px;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.health-ring__inner small {
  color: var(--rp-muted);
  font-size: 10px;
}

.health-copy {
  position: relative;
  z-index: 1;
  min-width: 0;
}

.health-copy h2 {
  margin: 7px 0 6px;
  color: var(--rp-ink);
  font-size: 21px;
  font-weight: 750;
  line-height: 1.4;
  letter-spacing: -0.015em;
}

.health-copy > p:not(.rp-section-label) {
  max-width: 450px;
  margin: 0;
  color: var(--rp-muted);
  font-size: 12px;
  line-height: 1.8;
}

.health-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 15px;
}

.health-loading {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-top: 14px;
  color: var(--rp-muted);
  font-size: 11px;
}

.health-loading__dot {
  width: 6px;
  height: 6px;
  background: var(--rp-brand-500);
  border-radius: 50%;
  animation: rp-dot-pulse 1.4s ease-in-out infinite;
}

.system-card {
  min-width: 0;
}

.system-card__body {
  padding-top: 14px;
}

.system-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px 18px;
}

.system-item {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  min-width: 0;
}

.system-item__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 28px;
  height: 28px;
  color: #52788f;
  background: #f0f6f9;
  border-radius: 9px;
}

.system-item__main {
  min-width: 0;
}

.system-item__main span {
  display: block;
  color: var(--rp-faint);
  font-size: 10px;
  font-weight: 600;
}

.system-item__main strong {
  display: block;
  margin-top: 1px;
  overflow: hidden;
  color: var(--rp-ink);
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.5;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.system-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 9px;
  min-height: 155px;
  color: #9db0be;
  font-size: 11.5px;
  text-align: center;
}

.tools-card {
  margin-top: 16px;
  overflow: hidden;
}

.tools-card__head {
  align-items: center;
  padding-bottom: 14px;
}

.tools-summary {
  display: flex;
  flex: none;
  gap: 6px;
}

.tools-body {
  padding: 0 22px 14px;
}

.tool-group {
  margin-top: 8px;
}

.tool-group:first-child {
  margin-top: 0;
}

.tool-group__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 9px 0 2px;
  color: var(--rp-muted);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.tool-group__count {
  font-family: var(--rp-font-mono);
  font-size: 10px;
  letter-spacing: 0;
}

.tool-row {
  display: grid;
  grid-template-columns: 36px minmax(0, 1fr) 118px 72px 112px;
  align-items: center;
  gap: 13px;
  padding: 13px 4px;
  border-bottom: 1px solid #edf2f6;
}

.tool-row:last-child {
  border-bottom: 0;
}

.tool-row--head {
  padding: 7px 4px;
  color: var(--rp-faint);
  font-size: 10px;
  font-weight: 600;
  border-bottom: 1px solid #e6eef3;
}

.tool-row--head .tool-row__right {
  text-align: right;
}

.tool-row__badge {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  color: #53778c;
  background: #f0f6f9;
  border-radius: 11px;
}

.tool-row__badge.is-ready {
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
}

.tool-row__badge.is-missing {
  color: #a15c07;
  background: #fff6e5;
}

.tool-row__badge.is-error {
  color: var(--rp-danger);
  background: #fff1f1;
}

.tool-row__main {
  min-width: 0;
}

.tool-row__title {
  display: flex;
  align-items: center;
  gap: 7px;
}

.tool-row__title strong {
  color: var(--rp-ink);
  font-size: 12.5px;
  font-weight: 700;
}

.tool-row__title code {
  padding: 0 6px;
  color: #557185;
  font-size: 10px;
  background: #f2f6f9;
}

.tool-row__main p {
  margin: 2px 0 4px;
  color: var(--rp-muted);
  font-size: 11px;
  line-height: 1.5;
}

.tool-row__hint {
  display: flex;
  align-items: baseline;
  gap: 7px;
  overflow: hidden;
  color: #8b9dac;
  font-size: 10px;
  line-height: 1.5;
}

.tool-row__label {
  flex: none;
  color: #a3b2be;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.07em;
}

.tool-row__path {
  overflow: hidden;
  font-family: var(--rp-font-mono);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tool-row__error {
  margin-top: 4px;
  color: #b45309;
  font-size: 10px;
  line-height: 1.5;
}

.tool-row__version {
  overflow: hidden;
  color: var(--rp-ink);
  font-size: 12px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tool-row__version small {
  display: block;
  margin-top: 1px;
  color: var(--rp-faint);
  font-size: 9px;
  font-weight: 400;
}

.tool-row__status {
  justify-self: start;
}

.tool-row__action {
  display: flex;
  justify-content: flex-end;
  text-align: right;
}

.tool-row__action .el-button {
  padding-left: 0;
  padding-right: 0;
  white-space: nowrap;
}

.tools-loading {
  display: grid;
  gap: 17px;
}

.skeleton-row {
  display: flex;
  align-items: center;
  gap: 13px;
}

.skeleton-row__icon {
  flex: none;
  width: 36px;
  height: 36px;
  background: #eff4f7;
  border-radius: 11px;
}

.skeleton-row__line {
  height: 14px;
  flex: 1;
  background: linear-gradient(90deg, #eff4f7, #f9fbfc, #eff4f7);
  background-size: 200% 100%;
  border-radius: 6px;
  animation: env-shimmer 1.4s linear infinite;
}

.bottom-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 16px;
  margin-top: 16px;
}

.conclusion-body {
  display: grid;
  gap: 3px;
  padding-top: 14px;
}

.check-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 9px 0;
  border-bottom: 1px solid #eef3f6;
}

.check-row:last-child {
  border-bottom: 0;
}

.check-row__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 24px;
  height: 24px;
  color: #56778c;
  background: #eff5f8;
  border-radius: 8px;
}

.check-row__icon.is-ok {
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
}

.check-row__icon.is-warn {
  color: #a15c07;
  background: #fff6e5;
}

.check-row__main {
  min-width: 0;
}

.check-row__main strong {
  display: block;
  color: var(--rp-ink);
  font-size: 12px;
  font-weight: 700;
}

.check-row__main span {
  display: block;
  margin-top: 2px;
  color: var(--rp-muted);
  font-size: 11px;
  line-height: 1.65;
}

.advice-body {
  padding-top: 14px;
}

.advice-list {
  display: grid;
  gap: 2px;
}

.advice-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 0;
  border-bottom: 1px solid #eef3f6;
}

.advice-row:last-child {
  border-bottom: 0;
}

.advice-row__main {
  flex: 1;
  min-width: 0;
}

.advice-row__title {
  display: flex;
  align-items: center;
  gap: 7px;
}

.advice-row__title strong {
  color: var(--rp-ink);
  font-size: 12px;
  font-weight: 700;
}

.advice-row__main p {
  margin: 3px 0 0;
  color: var(--rp-muted);
  font-size: 11px;
  line-height: 1.6;
}

.advice-row__actions {
  display: flex;
  flex: none;
  gap: 4px;
}

.advice-row__actions .el-button {
  margin: 0;
  font-size: 11px;
}

.advice-all-good {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 0;
}

.advice-all-good__icon {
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

.advice-all-good strong {
  color: var(--rp-ink);
  font-size: 12.5px;
  font-weight: 700;
}

.advice-all-good p {
  margin: 3px 0 0;
  color: var(--rp-muted);
  font-size: 11px;
  line-height: 1.65;
}

@keyframes health-rotate {
  to {
    transform: rotate(360deg);
  }
}

@keyframes env-shimmer {
  to {
    background-position: -200% 0;
  }
}

@media (max-width: 1280px) {
  .overview-grid,
  .bottom-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 980px) {
  .tool-row {
    grid-template-columns: 36px minmax(0, 1fr) 74px;
  }

  .tool-row--head {
    display: none;
  }

  .tool-row__version {
    text-align: right;
  }

  .tool-row__status {
    grid-column: 2;
    justify-self: start;
  }

  .tool-row__action {
    grid-column: 3;
    grid-row: 2;
    justify-content: flex-end;
  }
}

@media (max-width: 680px) {
  .health-card {
    flex-direction: column;
    align-items: flex-start;
  }

  .system-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .tools-card__head {
    align-items: flex-start;
  }

  .tools-summary {
    display: none;
  }
}
</style>
