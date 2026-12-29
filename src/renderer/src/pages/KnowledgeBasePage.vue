<template>
  <div class="page-view kb-page">
    <PageHeader
      eyebrow="KNOWLEDGE BASE"
      title="知识库"
      description="存放电机协议与 IMU 协议文档。导入的文件会复制到本机应用数据目录，原文件改动或移动不会影响知识库；文档只在应用内预览。"
    >
      <template #actions>
        <el-dropdown trigger="click" :disabled="importing" @command="importInto">
          <el-button type="primary" :loading="importing">
            导入文档
            <AppIcon class="kb-import__caret" name="chevron-down" :size="14" />
          </el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="motor">电机协议</el-dropdown-item>
              <el-dropdown-item command="imu">IMU 协议</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </template>
    </PageHeader>

    <div v-if="error" class="rp-notice rp-notice--danger kb-notice" role="alert">
      <AppIcon class="rp-notice__icon" name="alert" :size="17" />
      <div>
        <strong>知识库读取失败。</strong>
        <span>{{ error }}</span>
      </div>
    </div>

    <div v-if="skipped.length" class="rp-notice kb-notice">
      <AppIcon class="rp-notice__icon" name="alert" :size="17" />
      <div>
        <strong>有 {{ skipped.length }} 个文件未导入。</strong>
        <ul class="kb-skipped">
          <li v-for="file in skipped" :key="`${file.name}-${file.reason}`">
            {{ file.name }}：{{ file.reason }}
          </li>
        </ul>
      </div>
    </div>

    <section class="rp-card kb-toolbar">
      <div class="kb-toolbar__summary">
        <span class="kb-toolbar__icon"><AppIcon name="book" :size="20" /></span>
        <div>
          <p class="rp-section-label">PROTOCOL LIBRARY</p>
          <h2>协议文档 <span>{{ documents.length }}</span></h2>
          <p>电机协议 {{ counts.motor }} · IMU 协议 {{ counts.imu }}</p>
        </div>
      </div>
      <div class="kb-toolbar__filters">
        <el-radio-group v-model="activeCategory" class="kb-category">
          <el-radio-button value="all">全部</el-radio-button>
          <el-radio-button value="motor">电机协议</el-radio-button>
          <el-radio-button value="imu">IMU 协议</el-radio-button>
        </el-radio-group>
        <el-input v-model="query" placeholder="搜索文档名称" clearable>
          <template #prefix>
            <AppIcon name="search" :size="14" />
          </template>
        </el-input>
      </div>
    </section>

    <section v-if="filteredDocuments.length" class="kb-layout">
      <div class="rp-card kb-list">
        <div class="kb-list__head">
          <span>{{ filteredDocuments.length }} 个文档</span>
          <span v-if="loading">读取中…</span>
        </div>
        <ul>
          <li
            v-for="document in filteredDocuments"
            :key="document.id"
            class="kb-row"
            :class="{ 'is-active': document.id === selectedId }"
          >
            <button
              type="button"
              class="kb-row__select"
              :aria-current="document.id === selectedId ? 'true' : undefined"
              @click="select(document)"
            >
              <span class="kb-row__ext">{{ document.extension.toUpperCase() }}</span>
              <span class="kb-row__main">
                <strong>{{ document.name }}</strong>
                <span>
                  {{ categoryLabel(document.category) }} · {{ formatBytes(document.size) }} ·
                  {{ formatDateTime(document.addedAt) }}
                </span>
              </span>
            </button>
            <button
              type="button"
              class="kb-row__remove"
              :disabled="removingId === document.id"
              :aria-label="`删除 ${document.name}`"
              :title="`删除 ${document.name}`"
              @click="remove(document)"
            >
              <AppIcon name="trash" :size="14" />
            </button>
          </li>
        </ul>
      </div>

      <div class="rp-card kb-viewer" :aria-busy="previewLoading">
        <template v-if="selectedDocument">
          <div class="kb-viewer__head">
            <div>
              <p class="rp-section-label">{{ categoryLabel(selectedDocument.category) }}</p>
              <h3 class="kb-viewer__title">{{ selectedDocument.name }}</h3>
              <p class="kb-viewer__meta">
                {{ formatBytes(selectedDocument.size) }} · 导入于
                {{ formatDateTime(selectedDocument.addedAt) }}
              </p>
            </div>
            <span class="rp-pill" :class="{ 'rp-pill--info': previewKindLabel !== '不支持预览' }">
              {{ previewKindLabel }}
            </span>
          </div>

          <div class="kb-viewer__body">
            <div v-if="previewError" class="rp-notice rp-notice--danger">
              <AppIcon class="rp-notice__icon" name="alert" :size="17" />
              <div>
                <strong>文档预览失败。</strong>
                <span>{{ previewError }}</span>
              </div>
            </div>

            <template v-else-if="preview">
              <p v-if="hasContent && preview.note" class="kb-viewer__note">{{ preview.note }}</p>
              <iframe
                v-if="preview.kind === 'pdf' && objectUrl"
                class="kb-viewer__frame"
                :src="objectUrl"
                :title="`${selectedDocument.name} 预览`"
              ></iframe>
              <div v-else-if="preview.kind === 'image' && objectUrl" class="kb-viewer__image">
                <img :src="objectUrl" :alt="selectedDocument.name" />
              </div>
              <pre v-else-if="preview.text !== null" class="kb-viewer__text">{{ preview.text }}</pre>
              <p v-else class="kb-viewer__empty">
                {{ preview.note || '该格式暂不支持应用内预览。' }}
              </p>
            </template>

            <p v-else class="kb-viewer__empty">正在读取文档…</p>
          </div>
        </template>

        <div v-else class="rp-empty kb-viewer__placeholder">
          <div class="rp-empty__icon"><AppIcon name="fileSearch" :size="27" /></div>
          <h3 class="rp-empty__title">选择文档查看</h3>
          <p class="rp-empty__text">点击左侧列表中的文档，在应用内直接预览内容。</p>
        </div>
      </div>
    </section>

    <section v-else-if="documents.length" class="rp-card kb-empty-card">
      <div class="rp-empty">
        <div class="rp-empty__icon"><AppIcon name="search" :size="27" /></div>
        <h3 class="rp-empty__title">没有匹配的文档</h3>
        <p class="rp-empty__text">调整分类或关键词后再试。</p>
        <el-button @click="resetFilters">重置筛选</el-button>
      </div>
    </section>

    <section v-else class="rp-card kb-empty-card">
      <div class="rp-empty">
        <div class="rp-empty__icon"><AppIcon name="book" :size="28" /></div>
        <h3 class="rp-empty__title">知识库还是空的</h3>
        <p class="rp-empty__text">
          导入电机协议或 IMU 协议文档后，文件会保存在本机，并可以随时在应用内查阅。
        </p>
        <div class="kb-empty-actions">
          <el-button :loading="importing" @click="importInto('motor')">导入电机协议</el-button>
          <el-button :loading="importing" @click="importInto('imu')">导入 IMU 协议</el-button>
        </div>
      </div>
    </section>
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import type {
  KnowledgeCategory,
  KnowledgeDocument,
  KnowledgePreview,
  KnowledgeSkippedFile
} from '@shared/types'
import AppIcon from '../components/AppIcon.vue'
import PageHeader from '../components/PageHeader.vue'
import { toErrorMessage } from '../store'
import { formatBytes, formatDateTime } from '../utils/format'

type CategoryFilter = 'all' | KnowledgeCategory

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return new Blob([bytes], { type: mimeType })
}

export default defineComponent({
  name: 'KnowledgeBasePage',
  components: { PageHeader, AppIcon },
  data() {
    return {
      documents: [] as KnowledgeDocument[],
      loading: false,
      error: null as string | null,
      skipped: [] as KnowledgeSkippedFile[],
      activeCategory: 'all' as CategoryFilter,
      query: '',
      selectedId: null as string | null,
      preview: null as KnowledgePreview | null,
      previewLoading: false,
      previewError: null as string | null,
      objectUrl: null as string | null,
      importing: false,
      removingId: null as string | null,
      previewRequest: 0
    }
  },
  computed: {
    counts(): Record<KnowledgeCategory, number> {
      return {
        motor: this.documents.filter((document) => document.category === 'motor').length,
        imu: this.documents.filter((document) => document.category === 'imu').length
      }
    },
    filteredDocuments(): KnowledgeDocument[] {
      const query = this.query.trim().toLowerCase()
      return this.documents.filter((document) => {
        if (this.activeCategory !== 'all' && document.category !== this.activeCategory) return false
        if (!query) return true
        return document.name.toLowerCase().includes(query)
      })
    },
    selectedDocument(): KnowledgeDocument | null {
      if (!this.selectedId) return null
      return this.documents.find((document) => document.id === this.selectedId) || null
    },
    hasContent(): boolean {
      return !!this.preview && (this.preview.text !== null || this.objectUrl !== null)
    },
    previewKindLabel(): string {
      if (!this.preview) return '读取中'
      switch (this.preview.kind) {
        case 'pdf':
          return 'PDF'
        case 'image':
          return '图片'
        case 'text':
          return '文本'
        case 'docx':
          return 'Word 文本'
        default:
          return '不支持预览'
      }
    }
  },
  mounted() {
    void this.load()
  },
  beforeUnmount() {
    this.previewRequest += 1
    this.releaseObjectUrl()
  },
  methods: {
    categoryLabel(category: KnowledgeCategory): string {
      return category === 'motor' ? '电机协议' : 'IMU 协议'
    },
    formatBytes(value: number): string {
      return formatBytes(value)
    },
    formatDateTime(value: string): string {
      return formatDateTime(value)
    },
    async load(): Promise<void> {
      this.loading = true
      this.error = null
      try {
        this.documents = await window.toolchain.listKnowledgeDocuments()
      } catch (error) {
        this.error = toErrorMessage(error)
      } finally {
        this.loading = false
      }
    },
    resetFilters(): void {
      this.activeCategory = 'all'
      this.query = ''
    },
    releaseObjectUrl(): void {
      if (this.objectUrl) {
        URL.revokeObjectURL(this.objectUrl)
        this.objectUrl = null
      }
    },
    clearSelection(): void {
      this.previewRequest += 1
      this.selectedId = null
      this.preview = null
      this.previewError = null
      this.previewLoading = false
      this.releaseObjectUrl()
    },
    async importInto(category: KnowledgeCategory): Promise<void> {
      if (this.importing) return
      this.importing = true
      try {
        const result = await window.toolchain.importKnowledgeDocuments(category)
        if (result.canceled) return

        this.skipped = result.skipped
        this.documents = await window.toolchain.listKnowledgeDocuments()
        if (result.imported.length) {
          const first = result.imported[0]
          if (this.activeCategory !== 'all' && this.activeCategory !== first.category) {
            this.activeCategory = first.category
          }
          if (this.query.trim() && !first.name.toLowerCase().includes(this.query.trim().toLowerCase())) {
            this.query = ''
          }
          await this.select(first)
        }

        if (result.imported.length) {
          this.$message.success(`已导入 ${result.imported.length} 个文档`)
        } else {
          this.$message.warning('没有文件被导入')
        }
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      } finally {
        this.importing = false
      }
    },
    async select(document: KnowledgeDocument): Promise<void> {
      if (this.selectedId === document.id && (this.preview || this.previewLoading)) return

      this.previewRequest += 1
      const request = this.previewRequest
      this.selectedId = document.id
      this.preview = null
      this.previewError = null
      this.previewLoading = true
      this.releaseObjectUrl()

      try {
        const preview = await window.toolchain.readKnowledgeDocument(document.id)
        if (request !== this.previewRequest) return
        if (preview.base64 && preview.mimeType) {
          this.objectUrl = URL.createObjectURL(base64ToBlob(preview.base64, preview.mimeType))
        }
        this.preview = preview
      } catch (error) {
        if (request !== this.previewRequest) return
        this.previewError = toErrorMessage(error)
      } finally {
        if (request === this.previewRequest) this.previewLoading = false
      }
    },
    async remove(document: KnowledgeDocument): Promise<void> {
      try {
        await this.$confirm(`确定从知识库删除“${document.name}”吗？此操作无法恢复。`, '删除文档', {
          confirmButtonText: '删除',
          cancelButtonText: '取消',
          type: 'warning'
        })
      } catch {
        return
      }

      this.removingId = document.id
      try {
        this.documents = await window.toolchain.removeKnowledgeDocument(document.id)
        if (this.selectedId === document.id) this.clearSelection()
        this.$message.success('文档已删除')
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      } finally {
        this.removingId = null
      }
    }
  }
})
</script>

<style scoped>
.kb-import__caret {
  margin-left: 6px;
}

.kb-notice {
  margin-bottom: 16px;
}

.kb-notice > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.kb-skipped {
  margin: 4px 0 0;
  padding-left: 18px;
  font-size: 12px;
  line-height: 1.7;
  overflow-wrap: anywhere;
}

.kb-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 20px 22px;
  background: radial-gradient(circle at 93% -10%, rgba(10, 60, 150, 0.07), transparent 30%), #fff;
}

.kb-toolbar__summary {
  display: flex;
  align-items: center;
  gap: 13px;
  min-width: 0;
}

.kb-toolbar__icon {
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

.kb-toolbar__summary h2 {
  margin: 5px 0 2px;
  color: var(--rp-ink);
  font-size: 18px;
  font-weight: 750;
}

.kb-toolbar__summary h2 span {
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

.kb-toolbar__summary p:last-child {
  margin: 0;
  color: var(--rp-faint);
  font-size: 11px;
}

.kb-toolbar__filters {
  display: flex;
  align-items: center;
  gap: 10px;
}

.kb-toolbar__filters .el-input {
  width: 230px;
}

.kb-layout {
  display: grid;
  grid-template-columns: 340px minmax(0, 1fr);
  align-items: start;
  gap: 16px;
  margin-top: 16px;
}

.kb-list {
  max-height: calc(100vh - 300px);
  min-height: 320px;
  padding: 4px 10px 10px;
  overflow-y: auto;
}

.kb-list__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 8px 8px;
  color: var(--rp-faint);
  font-size: 11px;
}

.kb-list ul {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.kb-row {
  display: flex;
  align-items: stretch;
  gap: 2px;
  border: 1px solid transparent;
  border-radius: 13px;
  transition: background-color 0.18s ease, border-color 0.18s ease;
}

.kb-row:hover {
  background: var(--rp-brand-50);
}

.kb-row.is-active {
  background: var(--rp-brand-soft);
  border-color: var(--rp-brand-200);
}

.kb-row__select {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 10px;
  text-align: left;
  background: none;
  border: 0;
  border-radius: 13px;
  outline: none;
}

.kb-row__select:focus-visible {
  box-shadow: 0 0 0 2px var(--rp-brand-300);
}

.kb-row__ext {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 44px;
  height: 26px;
  color: var(--rp-brand-700);
  font-family: var(--rp-font-mono);
  font-size: 9.5px;
  font-weight: 700;
  background: #fff;
  border: 1px solid var(--rp-line);
  border-radius: 7px;
}

.kb-row__main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.kb-row__main strong {
  overflow: hidden;
  color: var(--rp-ink);
  font-size: 12.5px;
  font-weight: 650;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kb-row__main span {
  overflow: hidden;
  color: var(--rp-faint);
  font-size: 10.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kb-row__remove {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 32px;
  margin: 6px 4px 6px 0;
  color: var(--rp-faint);
  background: none;
  border: 0;
  border-radius: 9px;
  outline: none;
  transition: color 0.18s ease, background-color 0.18s ease;
}

.kb-row__remove:hover:not(:disabled) {
  color: var(--rp-danger);
  background: var(--rp-danger-soft);
}

.kb-row__remove:focus-visible {
  box-shadow: 0 0 0 2px var(--rp-brand-300);
}

.kb-row__remove:disabled {
  cursor: default;
  opacity: 0.45;
}

.kb-viewer {
  display: flex;
  flex-direction: column;
  min-height: 320px;
  overflow: hidden;
}

.kb-viewer__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 20px 22px 14px;
  border-bottom: 1px solid var(--rp-line-soft);
}

.kb-viewer__head > div {
  min-width: 0;
}

.kb-viewer__title {
  margin: 5px 0 2px;
  color: var(--rp-ink);
  font-size: 16px;
  font-weight: 700;
  overflow-wrap: anywhere;
}

.kb-viewer__meta {
  margin: 0;
  color: var(--rp-faint);
  font-size: 11px;
}

.kb-viewer__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
  padding: 14px 22px 22px;
}

.kb-viewer__note {
  margin: 0;
  color: var(--rp-faint);
  font-size: 11.5px;
}

.kb-viewer__frame {
  width: 100%;
  height: clamp(420px, calc(100vh - 380px), 900px);
  background: #fff;
  border: 1px solid var(--rp-line);
  border-radius: 12px;
}

.kb-viewer__image {
  display: flex;
  align-items: center;
  justify-content: center;
  max-height: clamp(420px, calc(100vh - 380px), 900px);
  padding: 12px;
  overflow: auto;
  background: var(--rp-soft);
  border: 1px solid var(--rp-line);
  border-radius: 12px;
}

.kb-viewer__image img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}

.kb-viewer__text {
  max-height: clamp(420px, calc(100vh - 380px), 900px);
  margin: 0;
  padding: 14px 16px;
  overflow: auto;
  color: var(--rp-text);
  font-family: var(--rp-font-mono);
  font-size: 12px;
  line-height: 1.7;
  tab-size: 4;
  white-space: pre-wrap;
  word-break: break-word;
  background: var(--rp-soft);
  border: 1px solid var(--rp-line);
  border-radius: 12px;
}

.kb-viewer__empty {
  margin: 0;
  padding: 48px 16px;
  color: var(--rp-faint);
  font-size: 12.5px;
  text-align: center;
}

.kb-viewer__placeholder {
  min-height: 320px;
}

.kb-empty-card {
  margin-top: 16px;
  padding: 24px;
}

.kb-empty-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}

.kb-empty-actions .el-button {
  margin: 0;
}

@media (max-width: 1180px) {
  .kb-toolbar {
    align-items: stretch;
    flex-direction: column;
    gap: 16px;
  }

  .kb-toolbar__filters {
    flex-wrap: wrap;
  }

  .kb-toolbar__filters .el-input {
    flex: 1;
    width: auto;
    min-width: 200px;
  }

  .kb-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .kb-list {
    max-height: 320px;
  }
}
</style>
