<template>
  <div class="page-view reports-page">
    <PageHeader
      eyebrow="REPORTS"
      title="报告中心"
      description="环境诊断报告与烧录计划统一保存在本机报告目录，支持筛选、预览、定位与删除。"
    >
      <template #actions>
        <el-button @click="openReportsFolder">打开目录</el-button>
        <el-button :loading="reportsLoading" @click="loadReports(true)">
          刷新
        </el-button>
        <el-button
          type="primary"
          :loading="savingEnv"
          @click="handleSaveEnvironment"
        >
          保存当前诊断
        </el-button>
      </template>
    </PageHeader>

    <div v-if="reportsError" class="rp-notice rp-notice--danger reports-error">
      <AppIcon class="rp-notice__icon" name="alert" :size="17" />
      <div>
        <strong>读取报告目录失败。</strong>
        <span>{{ reportsError }}</span>
      </div>
    </div>

    <section class="reports-toolbar rp-card">
      <div class="reports-toolbar__summary">
        <span class="reports-toolbar__icon"><AppIcon name="file" :size="21" /></span>
        <div>
          <p class="rp-section-label">ARCHIVE</p>
          <h2>已归档报告 <span>{{ reports.length }}</span></h2>
          <p :title="reportsPath">
            {{ reportsPath || '报告目录尚未初始化' }}
          </p>
        </div>
      </div>
      <div class="reports-toolbar__stats">
        <div>
          <span>环境诊断</span>
          <strong>{{ kindCount('environment') }}</strong>
        </div>
        <div>
          <span>烧录计划</span>
          <strong>{{ kindCount('firmware-plan') }}</strong>
        </div>
      </div>
      <div class="reports-toolbar__filters">
        <el-input
          v-model="query"
          placeholder="搜索报告名称或摘要"
          clearable
        >
          <template #prefix>
            <AppIcon name="search" :size="14" />
          </template>
        </el-input>
        <el-select v-model="kindFilter" class="kind-filter">
          <el-option label="全部类型" value="all" />
          <el-option label="环境诊断" value="environment" />
          <el-option label="烧录计划" value="firmware-plan" />
        </el-select>
      </div>
    </section>

    <section v-if="filteredReports.length" class="rp-card reports-table-card">
      <el-table :data="filteredReports" class="reports-table">
        <el-table-column label="报告" min-width="300">
          <template #default="{ row }">
            <div class="report-cell">
              <span class="report-cell__icon" :class="`is-${row.kind}`">
                <AppIcon :name="row.kind === 'environment' ? 'env' : 'upload'" :size="17" />
              </span>
              <div class="report-cell__text">
                <strong :title="row.name">{{ row.name }}</strong>
                <span :title="row.summary">{{ row.summary || '暂无摘要' }}</span>
              </div>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="类型" width="112">
          <template #default="{ row }">
            <span class="rp-pill" :class="row.kind === 'environment' ? 'rp-pill--success' : 'rp-pill--info'">
              {{ kindLabel(row.kind) }}
            </span>
          </template>
        </el-table-column>
        <el-table-column label="大小" width="95">
          <template #default="{ row }">
            <span class="report-meta">{{ formatBytes(row.size) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="创建时间" width="155">
          <template #default="{ row }">
            <span class="report-meta">{{ formatDateTime(row.createdAt) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="174" align="right">
          <template #default="{ row }">
            <el-button text @click="previewReport(row)">查看</el-button>
            <el-button text @click="revealReport(row)">定位</el-button>
            <el-button
              text
              class="danger-link"
              :loading="deletingId === row.id"
              @click="deleteReport(row)"
            >
              删除
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </section>

    <section v-else-if="reports.length" class="rp-card empty-card">
      <div class="rp-empty">
        <div class="rp-empty__icon"><AppIcon name="search" :size="27" /></div>
        <h3 class="rp-empty__title">没有匹配的报告</h3>
        <p class="rp-empty__text">调整关键词或报告类型后再试。</p>
        <el-button @click="resetFilters">重置筛选</el-button>
      </div>
    </section>

    <section v-else class="rp-card empty-card">
      <div class="rp-empty">
        <div class="rp-empty__icon"><AppIcon name="file" :size="28" /></div>
        <h3 class="rp-empty__title">还没有保存报告</h3>
        <p class="rp-empty__text">
          在环境诊断页保存诊断结果，或在固件烧录页生成并保存烧录计划。报告会以 JSON
          文件保存在本机报告目录。
        </p>
        <div class="empty-actions">
          <el-button @click="navigate('env')">去环境诊断</el-button>
          <el-button
            type="primary"
            :loading="savingEnv"
            @click="handleSaveEnvironment"
          >
            保存当前诊断
          </el-button>
        </div>
      </div>
    </section>

    <section class="report-tips">
      <div class="report-tip rp-card">
        <span class="report-tip__icon"><AppIcon name="shield" :size="18" /></span>
        <div>
          <strong>本地存储</strong>
          <p>报告写入本机用户数据目录，不会上传到远端服务。</p>
        </div>
      </div>
      <div class="report-tip rp-card">
        <span class="report-tip__icon"><AppIcon name="file" :size="18" /></span>
        <div>
          <strong>可读格式</strong>
          <p>每份报告都是带格式版本和创建时间的 JSON 文档，方便后续解析。</p>
        </div>
      </div>
      <div class="report-tip rp-card">
        <span class="report-tip__icon"><AppIcon name="clock" :size="18" /></span>
        <div>
          <strong>可追溯</strong>
          <p>保存动作会写入操作日志，并保留生成时的原始数据。</p>
        </div>
      </div>
    </section>

    <el-dialog
      title="报告预览"
      v-model="previewVisible"
      width="760px"
      append-to-body
      @closed="handlePreviewClosed"
    >
      <div v-if="previewLoading" class="preview-loading">
        <span class="preview-spinner"></span>
        正在读取报告…
      </div>
      <div v-else-if="previewError" class="preview-error">
        <AppIcon name="alert" :size="18" />
        <span>{{ previewError }}</span>
      </div>
      <template v-else-if="previewRecord">
        <div class="preview-meta">
          <div>
            <span class="rp-pill" :class="previewRecord.kind === 'environment' ? 'rp-pill--success' : 'rp-pill--info'">
              {{ kindLabel(previewRecord.kind) }}
            </span>
            <strong>{{ previewRecord.name }}</strong>
          </div>
          <span>{{ formatDateTime(previewRecord.createdAt) }} · {{ formatBytes(previewRecord.size) }}</span>
        </div>
        <pre class="rp-code-block preview-json">{{ previewText }}</pre>
      </template>
      <template #footer>
        <el-button :disabled="!previewRecord" @click="revealReport(previewRecord)">
          在文件夹中显示
        </el-button>
        <el-button :disabled="!previewRecord" @click="openReport(previewRecord)">
          用系统应用打开
        </el-button>
        <el-button type="primary" @click="previewVisible = false">关闭</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import type { PageId, ReportDocument, ReportRecord } from '@shared/types'
import AppIcon from '../components/AppIcon.vue'
import PageHeader from '../components/PageHeader.vue'
import {
  refreshReports,
  saveEnvironmentReport,
  store,
  toErrorMessage
} from '../store'
import { formatBytes, formatDateTime, reportKindLabel } from '../utils/format'

export default defineComponent({
  name: 'ReportsPage',
  components: { PageHeader, AppIcon },
  data() {
    return {
      query: '',
      kindFilter: 'all',
      savingEnv: false,
      deletingId: '',
      previewVisible: false,
      previewLoading: false,
      previewError: '',
      previewRecord: null as ReportRecord | null,
      previewDocument: null as ReportDocument | null
    }
  },
  computed: {
    reports(): ReportRecord[] {
      return store.reports
    },
    reportsLoading(): boolean {
      return store.reportsLoading
    },
    reportsError(): string | null {
      return store.reportsError
    },
    reportsPath(): string {
      return store.appInfo?.paths.reports || ''
    },
    filteredReports(): ReportRecord[] {
      const query = this.query.trim().toLowerCase()
      return this.reports.filter((report) => {
        if (this.kindFilter !== 'all' && report.kind !== this.kindFilter) return false
        if (!query) return true
        return `${report.name} ${report.summary} ${report.fileName}`.toLowerCase().includes(query)
      })
    },
    previewText(): string {
      return this.previewDocument ? JSON.stringify(this.previewDocument, null, 2) : ''
    }
  },
  mounted() {
    void this.loadReports(false)
  },
  methods: {
    navigate(page: PageId): void {
      this.$emit('navigate', page)
    },
    async loadReports(notify: boolean): Promise<void> {
      await refreshReports()
      if (notify) {
        if (store.reportsError) this.$message.error(store.reportsError)
        else this.$message.success('报告列表已刷新')
      }
    },
    kindCount(kind: string): number {
      return this.reports.filter((report) => report.kind === kind).length
    },
    kindLabel(kind: string): string {
      return reportKindLabel(kind)
    },
    async handleSaveEnvironment(): Promise<void> {
      if (this.savingEnv) return
      if (!store.env.data) {
        this.$message.info('请先在环境诊断页完成一次诊断')
        this.navigate('env')
        return
      }
      this.savingEnv = true
      try {
        const record = await saveEnvironmentReport(store.env.data)
        this.$message.success(`报告已保存：${record.name}`)
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      } finally {
        this.savingEnv = false
      }
    },
    async openReportsFolder(): Promise<void> {
      if (!this.reportsPath) {
        this.$message.warning('报告目录尚未初始化')
        return
      }
      try {
        const error = await window.toolchain.openPath(this.reportsPath)
        if (error) this.$message.error(error)
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      }
    },
    async previewReport(record: ReportRecord): Promise<void> {
      this.previewRecord = record
      this.previewDocument = null
      this.previewError = ''
      this.previewLoading = true
      this.previewVisible = true
      try {
        this.previewDocument = await window.toolchain.readReport(record.filePath)
      } catch (error) {
        this.previewError = toErrorMessage(error)
      } finally {
        this.previewLoading = false
      }
    },
    handlePreviewClosed(): void {
      this.previewRecord = null
      this.previewDocument = null
      this.previewError = ''
      this.previewLoading = false
    },
    async revealReport(record: ReportRecord | null): Promise<void> {
      if (!record) return
      try {
        await window.toolchain.revealReport(record.filePath)
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      }
    },
    async openReport(record: ReportRecord | null): Promise<void> {
      if (!record) return
      try {
        await window.toolchain.openReport(record.filePath)
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      }
    },
    async deleteReport(record: ReportRecord): Promise<void> {
      try {
        await this.$confirm(
          `确定删除报告“${record.name}”吗？这会删除本机的 JSON 文件，且无法恢复。`,
          '删除报告',
          {
            confirmButtonText: '删除',
            cancelButtonText: '取消',
            type: 'warning'
          }
        )
      } catch {
        return
      }
      this.deletingId = record.id
      try {
        await window.toolchain.deleteReport(record.filePath)
        await this.loadReports(false)
        if (this.previewRecord?.id === record.id) this.previewVisible = false
        this.$message.success('报告已删除')
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      } finally {
        this.deletingId = ''
      }
    },
    resetFilters(): void {
      this.query = ''
      this.kindFilter = 'all'
    },
    formatBytes(value: number): string {
      return formatBytes(value)
    },
    formatDateTime(value: string): string {
      return formatDateTime(value)
    }
  }
})
</script>

<style scoped>
.reports-error {
  margin-bottom: 16px;
}

.reports-error > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.reports-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 20px 22px;
  margin-bottom: 16px;
  background: radial-gradient(circle at 93% -10%, rgba(10, 60, 150, 0.08), transparent 30%), #fff;
}

.reports-toolbar__summary {
  display: flex;
  align-items: center;
  gap: 13px;
  min-width: 0;
}

.reports-toolbar__icon {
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

.reports-toolbar__summary h2 {
  margin: 5px 0 2px;
  color: var(--rp-ink);
  font-size: 18px;
  font-weight: 750;
}

.reports-toolbar__summary h2 span {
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

.reports-toolbar__summary p:last-child {
  max-width: 360px;
  margin: 0;
  overflow: hidden;
  color: var(--rp-faint);
  font-family: var(--rp-font-mono);
  font-size: 9.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.reports-toolbar__stats {
  display: flex;
  gap: 24px;
  padding: 0 22px;
  border-left: 1px solid #ecf2f5;
  border-right: 1px solid #ecf2f5;
}

.reports-toolbar__stats > div > span {
  display: block;
  color: var(--rp-faint);
  font-size: 9.5px;
  font-weight: 600;
}

.reports-toolbar__stats > div > strong {
  display: block;
  margin-top: 2px;
  color: var(--rp-ink);
  font-family: var(--rp-font-mono);
  font-size: 20px;
  font-weight: 700;
}

.reports-toolbar__filters {
  display: flex;
  flex: 0 0 335px;
  gap: 8px;
}

.reports-toolbar__filters .el-input {
  flex: 1;
}

.kind-filter {
  width: 112px;
  flex: none;
}

.reports-table-card {
  overflow: hidden;
}

.reports-table {
  padding: 0 8px 8px;
}

.reports-table th.el-table__cell:first-child,
.reports-table td.el-table__cell:first-child {
  padding-left: 14px;
}

.report-cell {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
}

.report-cell__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 35px;
  height: 35px;
  color: #53768b;
  background: #eff5f8;
  border-radius: 11px;
}

.report-cell__icon.is-environment {
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
}

.report-cell__icon.is-firmware-plan {
  color: var(--rp-brand-600);
  background: var(--rp-brand-50);
}

.report-cell__text {
  min-width: 0;
}

.report-cell__text strong {
  display: block;
  overflow: hidden;
  color: var(--rp-ink);
  font-size: 12px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.report-cell__text span {
  display: block;
  max-width: 480px;
  margin-top: 2px;
  overflow: hidden;
  color: var(--rp-muted);
  font-size: 10.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.report-meta {
  color: var(--rp-muted);
  font-size: 11px;
}

.reports-table .el-button.is-text {
  padding: 3px 4px;
  font-size: 11px;
}

.danger-link {
  color: #b45a5a !important;
}

.danger-link:hover {
  color: #b91c1c !important;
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

.report-tips {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
  margin-top: 16px;
}

.report-tip {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 15px 16px;
  box-shadow: 0 4px 14px rgba(16, 42, 67, 0.025);
}

.report-tip__icon {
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

.report-tip strong {
  display: block;
  color: var(--rp-ink);
  font-size: 11.5px;
  font-weight: 700;
}

.report-tip p {
  margin: 2px 0 0;
  color: var(--rp-muted);
  font-size: 10.5px;
  line-height: 1.6;
}

.preview-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  min-height: 190px;
  color: var(--rp-muted);
  font-size: 12px;
}

.preview-spinner {
  width: 18px;
  height: 18px;
  border: 2px solid #e4ecfa;
  border-top-color: var(--rp-brand-600);
  border-radius: 50%;
  animation: preview-spin 0.9s linear infinite;
}

.preview-error {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 150px;
  color: var(--rp-danger);
  font-size: 12px;
}

.preview-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 15px;
  margin-bottom: 12px;
  color: var(--rp-faint);
  font-size: 10.5px;
}

.preview-meta > div {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.preview-meta strong {
  overflow: hidden;
  color: var(--rp-ink);
  font-size: 12px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preview-json {
  max-height: 52vh;
  font-size: 11px;
}

@keyframes preview-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 1280px) {
  .reports-toolbar {
    align-items: stretch;
    flex-direction: column;
    gap: 16px;
  }

  .reports-toolbar__stats {
    padding: 0;
    border: 0;
  }

  .reports-toolbar__filters {
    flex: none;
    width: 100%;
  }
}

@media (max-width: 980px) {
  .report-tips {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
