<template>
  <div class="page-view logs-page">
    <PageHeader
      eyebrow="OPERATIONS"
      title="操作日志"
      description="记录本机环境诊断、ADB 扫描、报告归档、设置保存与文件校验等操作。日志保存在本机用户数据目录，并按设置的保留天数读取。"
    >
      <template #actions>
        <el-button @click="openLogsFolder">打开目录</el-button>
        <el-button :loading="logsLoading" @click="loadLogs(true)">刷新</el-button>
        <el-button
          :loading="clearing"
          :disabled="!logs.length"
          @click="clearAll"
        >
          清空
        </el-button>
      </template>
    </PageHeader>

    <div v-if="logsError" class="rp-notice rp-notice--danger logs-error">
      <AppIcon class="rp-notice__icon" name="alert" :size="17" />
      <div>
        <strong>读取日志失败。</strong>
        <span>{{ logsError }}</span>
      </div>
    </div>

    <section class="logs-toolbar rp-card">
      <div class="logs-toolbar__summary">
        <span class="logs-toolbar__icon"><AppIcon name="logs" :size="20" /></span>
        <div>
          <p class="rp-section-label">LOCAL LOG</p>
          <h2>本机操作记录 <span>{{ logs.length }}</span></h2>
          <p>{{ logsPath || '日志目录尚未初始化' }}</p>
        </div>
      </div>
      <div class="logs-toolbar__filters">
        <el-input
          v-model="query"
          placeholder="搜索消息、模块或详情"
          clearable
        >
          <template #prefix>
            <AppIcon name="search" :size="14" />
          </template>
        </el-input>
        <el-select v-model="levelFilter" class="log-select">
          <el-option label="全部级别" value="all" />
          <el-option label="信息" value="info" />
          <el-option label="成功" value="success" />
          <el-option label="警告" value="warn" />
          <el-option label="错误" value="error" />
        </el-select>
        <el-select v-model="scopeFilter" class="log-select">
          <el-option label="全部模块" value="all" />
          <el-option v-for="scope in scopeOptions" :key="scope" :label="scope" :value="scope" />
        </el-select>
      </div>
    </section>

    <section class="logs-summary">
      <span v-for="item in levelCounts" :key="item.level" class="level-chip" :class="`is-${item.level}`">
        <i></i>
        {{ item.label }}
        <strong>{{ item.count }}</strong>
      </span>
      <span class="logs-summary__hint">
        保留 {{ retentionDays }} 天 · 最新记录在前
      </span>
    </section>

    <section v-if="filteredLogs.length" class="rp-card logs-card">
      <div
        v-for="(log, index) in filteredLogs"
        :key="`${log.time}-${index}-${log.message}`"
        class="log-row"
        :class="`is-${log.level}`"
      >
        <div class="log-row__time">
          <span>{{ formatDate(log.time) }}</span>
          <strong>{{ formatClock(log.time) }}</strong>
        </div>
        <span class="log-row__icon">
          <AppIcon :name="levelIcon(log.level)" :size="14" />
        </span>
        <div class="log-row__main">
          <div class="log-row__title">
            <strong>{{ log.message }}</strong>
            <span class="log-row__scope">{{ log.scope }}</span>
            <span class="log-row__level">{{ levelLabel(log.level) }}</span>
          </div>
          <div v-if="log.detail" class="log-row__detail">{{ log.detail }}</div>
        </div>
      </div>
    </section>

    <section v-else-if="logs.length" class="rp-card empty-card">
      <div class="rp-empty">
        <div class="rp-empty__icon"><AppIcon name="search" :size="27" /></div>
        <h3 class="rp-empty__title">没有匹配的日志</h3>
        <p class="rp-empty__text">调整关键词、级别或模块筛选后再试。</p>
        <el-button @click="resetFilters">重置筛选</el-button>
      </div>
    </section>

    <section v-else class="rp-card empty-card">
      <div class="rp-empty">
        <div class="rp-empty__icon"><AppIcon name="logs" :size="28" /></div>
        <h3 class="rp-empty__title">还没有操作记录</h3>
        <p class="rp-empty__text">
          完成一次环境诊断、扫描 ADB 设备或保存报告后，操作记录会自动出现在这里。
        </p>
        <div class="empty-actions">
          <el-button @click="navigate('env')">去环境诊断</el-button>
          <el-button :loading="logsLoading" @click="loadLogs(true)">
            刷新日志
          </el-button>
        </div>
      </div>
    </section>
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import type { LogEntry, LogLevel, PageId } from '@shared/types'
import AppIcon from '../components/AppIcon.vue'
import PageHeader from '../components/PageHeader.vue'
import { refreshLogs, store, toErrorMessage } from '../store'
import {
  formatClock,
  formatDateTime,
  logLevelLabel
} from '../utils/format'

interface LevelCount {
  level: LogLevel
  label: string
  count: number
}

export default defineComponent({
  name: 'LogsPage',
  components: { PageHeader, AppIcon },
  data() {
    return {
      query: '',
      levelFilter: 'all',
      scopeFilter: 'all',
      clearing: false
    }
  },
  computed: {
    logs(): LogEntry[] {
      return store.logs
    },
    logsLoading(): boolean {
      return store.logsLoading
    },
    logsError(): string | null {
      return store.logsError
    },
    logsPath(): string {
      return store.appInfo?.paths.logs || ''
    },
    retentionDays(): number {
      return store.settings.logRetentionDays
    },
    scopeOptions(): string[] {
      return Array.from(new Set(this.logs.map((log) => log.scope))).sort()
    },
    levelCounts(): LevelCount[] {
      const levels: Array<{ level: LogLevel; label: string }> = [
        { level: 'info', label: '信息' },
        { level: 'success', label: '成功' },
        { level: 'warn', label: '警告' },
        { level: 'error', label: '错误' }
      ]
      return levels.map((level) => ({
        ...level,
        count: this.logs.filter((log) => log.level === level.level).length
      }))
    },
    filteredLogs(): LogEntry[] {
      const query = this.query.trim().toLowerCase()
      return this.logs.filter((log) => {
        if (this.levelFilter !== 'all' && log.level !== this.levelFilter) return false
        if (this.scopeFilter !== 'all' && log.scope !== this.scopeFilter) return false
        if (!query) return true
        return `${log.message} ${log.scope} ${log.detail || ''}`.toLowerCase().includes(query)
      })
    }
  },
  mounted() {
    void this.loadLogs(false)
  },
  methods: {
    navigate(page: PageId): void {
      this.$emit('navigate', page)
    },
    async loadLogs(notify: boolean): Promise<void> {
      await refreshLogs(400)
      if (notify) {
        if (store.logsError) this.$message.error(store.logsError)
        else this.$message.success('操作日志已刷新')
      }
    },
    async clearAll(): Promise<void> {
      try {
        await this.$confirm('确定清空全部操作日志吗？此操作无法恢复。', '清空日志', {
          confirmButtonText: '清空',
          cancelButtonText: '取消',
          type: 'warning'
        })
      } catch {
        return
      }
      this.clearing = true
      try {
        await window.toolchain.clearLogs()
        await this.loadLogs(false)
        this.$message.success('操作日志已清空')
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      } finally {
        this.clearing = false
      }
    },
    async openLogsFolder(): Promise<void> {
      if (!this.logsPath) return
      try {
        const error = await window.toolchain.openPath(this.logsPath)
        if (error) this.$message.error(error)
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      }
    },
    resetFilters(): void {
      this.query = ''
      this.levelFilter = 'all'
      this.scopeFilter = 'all'
    },
    levelIcon(level: LogLevel): string {
      if (level === 'success') return 'check'
      if (level === 'warn' || level === 'error') return 'alert'
      return 'activity'
    },
    levelLabel(level: LogLevel): string {
      return logLevelLabel(level)
    },
    formatDate(value: string): string {
      return formatDateTime(value).slice(0, 10)
    },
    formatClock(value: string): string {
      return formatClock(value)
    }
  }
})
</script>

<style scoped>
.logs-error {
  margin-bottom: 16px;
}

.logs-error > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.logs-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 20px 22px;
  background: radial-gradient(circle at 93% -10%, rgba(10, 60, 150, 0.07), transparent 30%), #fff;
}

.logs-toolbar__summary {
  display: flex;
  align-items: center;
  gap: 13px;
  min-width: 0;
}

.logs-toolbar__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 43px;
  height: 43px;
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
  border-radius: 13px;
}

.logs-toolbar__summary h2 {
  margin: 5px 0 2px;
  color: var(--rp-ink);
  font-size: 18px;
  font-weight: 750;
}

.logs-toolbar__summary h2 span {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 23px;
  height: 23px;
  margin-left: 4px;
  padding: 0 6px;
  color: #fff;
  font-family: var(--rp-font-mono);
  font-size: 11px;
  vertical-align: 2px;
  background: var(--rp-brand-700);
  border-radius: 7px;
}

.logs-toolbar__summary p:last-child {
  max-width: 430px;
  margin: 0;
  overflow: hidden;
  color: var(--rp-faint);
  font-family: var(--rp-font-mono);
  font-size: 9.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.logs-toolbar__filters {
  display: flex;
  flex: 0 0 470px;
  gap: 8px;
}

.logs-toolbar__filters .el-input {
  flex: 1;
}

.log-select {
  width: 118px;
  flex: none;
}

.logs-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  margin: 14px 2px;
}

.level-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  color: var(--rp-muted);
  font-size: 10px;
  font-weight: 600;
  background: #fff;
  border: 1px solid #e6eef3;
  border-radius: 7px;
}

.level-chip i {
  width: 5px;
  height: 5px;
  background: #8ca3b4;
  border-radius: 50%;
}

.level-chip strong {
  color: var(--rp-ink);
  font-family: var(--rp-font-mono);
  font-size: 10px;
}

.level-chip.is-success i {
  background: var(--rp-brand-500);
}

.level-chip.is-warn i {
  background: #d59a32;
}

.level-chip.is-error i {
  background: #cb6464;
}

.logs-summary__hint {
  margin-left: auto;
  color: var(--rp-faint);
  font-size: 10px;
}

.logs-card {
  padding: 5px 22px;
  overflow: hidden;
}

.log-row {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 14px 2px 14px 13px;
  border-bottom: 1px solid #edf3f6;
}

.log-row:last-child {
  border-bottom: 0;
}

.log-row::before {
  position: absolute;
  top: 17px;
  bottom: 17px;
  left: 0;
  width: 2px;
  content: '';
  background: #d8e5ec;
  border-radius: 99px;
}

.log-row.is-success::before {
  background: #8fb0e8;
}

.log-row.is-warn::before {
  background: #dba647;
}

.log-row.is-error::before {
  background: #d47878;
}

.log-row__time {
  flex: 0 0 96px;
  text-align: right;
}

.log-row__time span {
  display: block;
  color: var(--rp-faint);
  font-family: var(--rp-font-mono);
  font-size: 9px;
}

.log-row__time strong {
  display: block;
  margin-top: 1px;
  color: #56798f;
  font-family: var(--rp-font-mono);
  font-size: 11.5px;
  font-weight: 600;
}

.log-row__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 27px;
  height: 27px;
  color: #5e8095;
  background: #eff5f8;
  border-radius: 9px;
}

.log-row.is-success .log-row__icon {
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
}

.log-row.is-warn .log-row__icon {
  color: #a15c07;
  background: #fff6e5;
}

.log-row.is-error .log-row__icon {
  color: var(--rp-danger);
  background: #fff1f1;
}

.log-row__main {
  flex: 1;
  min-width: 0;
}

.log-row__title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px;
}

.log-row__title strong {
  color: var(--rp-ink);
  font-size: 12px;
  font-weight: 700;
  line-height: 1.55;
}

.log-row__scope {
  padding: 1px 6px;
  color: #55768b;
  font-family: var(--rp-font-mono);
  font-size: 8.5px;
  background: #f2f7f9;
  border-radius: 5px;
}

.log-row__level {
  color: var(--rp-faint);
  font-size: 9.5px;
}

.log-row__detail {
  margin-top: 5px;
  padding: 8px 10px;
  color: #647e90;
  font-family: var(--rp-font-mono);
  font-size: 10px;
  line-height: 1.65;
  white-space: pre-wrap;
  word-break: break-word;
  background: #f8fbfc;
  border: 1px solid #edf3f6;
  border-radius: 8px;
}

.empty-card {
  padding: 24px;
}

.empty-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}

.empty-actions .el-button {
  margin: 0;
}

@media (max-width: 1280px) {
  .logs-toolbar {
    align-items: stretch;
    flex-direction: column;
    gap: 16px;
  }

  .logs-toolbar__filters {
    flex: none;
    width: 100%;
  }
}

@media (max-width: 780px) {
  .log-row {
    flex-wrap: wrap;
  }

  .log-row__time {
    flex-basis: 74px;
    text-align: left;
  }

  .logs-summary__hint {
    flex-basis: 100%;
    margin-left: 0;
  }
}
</style>
