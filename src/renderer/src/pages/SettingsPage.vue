<template>
  <div class="page-view settings-page">
    <PageHeader
      eyebrow="PREFERENCES"
      title="设置"
      description="配置工作区目录、默认传输通道、启动行为与日志保留天数。设置保存在本机用户数据目录。"
    >
      <template #actions>
        <el-button :disabled="!dirty || saving" @click="resetForm">
          重置
        </el-button>
        <el-button
          type="primary"
          :disabled="!dirty || !workspaceReady"
          :loading="saving"
          @click="saveSettings"
        >
          保存设置
        </el-button>
      </template>
    </PageHeader>

    <div class="rp-notice rp-notice--info settings-notice">
      <AppIcon class="rp-notice__icon" name="info" :size="17" />
      <span>
        所有设置只保存在当前电脑。工作区与默认通道在保存后立即用于后续页面；启动页面与自动诊断在下次启动时生效。
      </span>
    </div>

    <div class="settings-grid">
      <div class="settings-main">
        <section class="rp-card setting-card">
          <div class="rp-card__head">
            <div>
              <p class="rp-section-label">WORKSPACE</p>
              <h3 class="rp-card__title">工作区</h3>
              <p class="rp-card__subtitle">用于打开本地工程目录，不参与模型加载或固件验证。</p>
            </div>
            <span class="rp-pill">本机路径</span>
          </div>
          <div class="rp-card__body">
            <div class="setting-row">
              <div class="setting-row__copy">
                <strong>工作区目录</strong>
                <span>仪表盘和快捷入口会在这里打开当前工作区。</span>
              </div>
              <div class="setting-row__control path-control">
                <el-input
                  v-model="form.workspacePath"
                  placeholder="选择或输入工作区目录"
                  clearable
                />
                <el-button @click="chooseWorkspace">
                  选择目录
                </el-button>
              </div>
            </div>
          </div>
        </section>

        <section class="rp-card setting-card">
          <div class="rp-card__head">
            <div>
              <p class="rp-section-label">STARTUP</p>
              <h3 class="rp-card__title">启动与默认行为</h3>
              <p class="rp-card__subtitle">决定应用启动后停在哪里，以及设备页优先显示哪种传输方式。</p>
            </div>
          </div>
          <div class="rp-card__body setting-card__body">
            <div class="setting-row">
              <div class="setting-row__copy">
                <strong>启动页面 <em class="next-boot">下次启动生效</em></strong>
                <span>应用每次启动时默认打开的功能页面。</span>
              </div>
              <div class="setting-row__control control--select">
                <el-select v-model="form.startupPage">
                  <el-option
                    v-for="item in startupOptions"
                    :key="item.id"
                    :label="item.label"
                    :value="item.id"
                  />
                </el-select>
              </div>
            </div>

            <div class="setting-row">
              <div class="setting-row__copy">
                <strong>默认传输通道</strong>
                <span>进入“设备连接”时默认选中的通道页签。</span>
              </div>
              <div class="setting-row__control">
                <el-radio-group v-model="form.defaultTransport">
                  <el-radio-button value="adb">ADB</el-radio-button>
                  <el-radio-button value="serial">串口</el-radio-button>
                  <el-radio-button value="can">CAN FD</el-radio-button>
                </el-radio-group>
              </div>
            </div>

            <div class="setting-row setting-row--last">
              <div class="setting-row__copy">
                <strong>启动时自动诊断 <em class="next-boot">下次启动生效</em></strong>
                <span>启动后在后台检查 Node.js、npm、Git、ADB 等工具，不会阻塞窗口显示。</span>
              </div>
              <div class="setting-row__control">
                <el-switch
                  v-model="form.autoDiagnose"
                  active-text="开启"
                  inactive-text="关闭"
                />
              </div>
            </div>
          </div>
        </section>

        <section class="rp-card setting-card">
          <div class="rp-card__head">
            <div>
              <p class="rp-section-label">LOG DATA</p>
              <h3 class="rp-card__title">日志与数据</h3>
              <p class="rp-card__subtitle">操作日志超过保留天数后，不再出现在操作日志页中。</p>
            </div>
          </div>
          <div class="rp-card__body">
            <div class="setting-row setting-row--last">
              <div class="setting-row__copy">
                <strong>日志保留天数</strong>
                <span>按日志创建时间过滤；不会删除磁盘上的报告文件。</span>
              </div>
              <div class="setting-row__control control--select">
                <el-select v-model="form.logRetentionDays">
                  <el-option
                    v-for="days in retentionOptions"
                    :key="days"
                    :label="`保留 ${days} 天`"
                    :value="days"
                  />
                </el-select>
              </div>
            </div>
          </div>
        </section>
      </div>

      <aside class="settings-side">
        <section class="rp-card preview-card">
          <div class="rp-card__head">
            <div>
              <p class="rp-section-label">CURRENT VALUES</p>
              <h3 class="rp-card__title">当前配置预览</h3>
            </div>
            <span v-if="dirty" class="rp-pill rp-pill--warning">
              <span class="rp-dot"></span>
              有未保存修改
            </span>
            <span v-else class="rp-pill rp-pill--success">
              <AppIcon name="check" :size="12" />
              已保存
            </span>
          </div>
          <div class="rp-card__body preview-card__body">
            <div class="rp-kv">
              <div class="rp-kv__row">
                <span class="rp-kv__key">工作区</span>
                <span class="rp-kv__value">{{ workspaceLabel }}</span>
              </div>
              <div class="rp-kv__row">
                <span class="rp-kv__key">默认通道</span>
                <span class="rp-kv__value">{{ transportName }}</span>
              </div>
              <div class="rp-kv__row">
                <span class="rp-kv__key">启动页面</span>
                <span class="rp-kv__value">{{ startupName }}</span>
              </div>
              <div class="rp-kv__row">
                <span class="rp-kv__key">自动诊断</span>
                <span class="rp-kv__value">{{ form.autoDiagnose ? '开启' : '关闭' }}</span>
              </div>
              <div class="rp-kv__row">
                <span class="rp-kv__key">日志保留</span>
                <span class="rp-kv__value">{{ form.logRetentionDays }} 天</span>
              </div>
            </div>
            <div v-if="dirty" class="preview-diff">
              <AppIcon name="info" :size="14" />
              <span>修改尚未写入磁盘，点击右上角“保存设置”后会立即生效。</span>
            </div>
          </div>
        </section>

        <section class="rp-card paths-card">
          <div class="rp-card__head">
            <div>
              <p class="rp-section-label">DATA LOCATIONS</p>
              <h3 class="rp-card__title">数据目录</h3>
            </div>
          </div>
          <div class="rp-card__body paths-card__body">
            <div v-for="item in dataLocations" :key="item.label" class="data-location">
              <div class="data-location__copy">
                <span>{{ item.label }}</span>
                <code :title="item.path">{{ item.path || '尚未初始化' }}</code>
              </div>
              <el-button
                text
                :disabled="!item.path"
                @click="openLocation(item.path)"
              >
                打开
              </el-button>
            </div>
          </div>
        </section>

        <div class="rp-notice rp-notice--info side-notice">
          <AppIcon class="rp-notice__icon" name="shield" :size="16" />
          <span>
            设置、报告和日志均写入 <code>%APPDATA%</code> 下的应用数据目录。卸载应用时不会自动删除这些文件。
          </span>
        </div>
      </aside>
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import type { AppSettings } from '@shared/types'
import AppIcon from '../components/AppIcon.vue'
import PageHeader from '../components/PageHeader.vue'
import { allNavItems, pageLabels } from '../navigation'
import { applySettings, store, toErrorMessage } from '../store'
import { transportLabel, workspaceName } from '../utils/format'

export default defineComponent({
  name: 'SettingsPage',
  components: { PageHeader, AppIcon },
  data() {
    return {
      form: { ...store.settings } as AppSettings,
      saving: false,
      startupOptions: allNavItems.map((item) => ({ id: item.id, label: item.label })),
      retentionOptions: [7, 14, 30, 90, 180]
    }
  },
  computed: {
    dirty(): boolean {
      return JSON.stringify(this.form) !== JSON.stringify(store.settings)
    },
    workspaceReady(): boolean {
      return !!this.form.workspacePath && !!this.form.workspacePath.trim()
    },
    workspaceLabel(): string {
      return workspaceName(this.form.workspacePath)
    },
    transportName(): string {
      return transportLabel(this.form.defaultTransport)
    },
    startupName(): string {
      return pageLabels[this.form.startupPage] || '工作台'
    },
    dataLocations(): Array<{ label: string; path: string }> {
      const paths = store.appInfo?.paths
      return [
        { label: '应用数据目录', path: paths?.userData || '' },
        { label: '日志目录', path: paths?.logs || '' },
        { label: '报告目录', path: paths?.reports || '' },
        { label: '设置文件', path: paths?.settings || '' }
      ]
    }
  },
  methods: {
    async chooseWorkspace(): Promise<void> {
      try {
        const directory = await window.toolchain.pickDirectory()
        if (directory) this.form.workspacePath = directory
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      }
    },
    resetForm(): void {
      this.form = { ...store.settings }
    },
    async saveSettings(): Promise<void> {
      if (this.saving) return
      if (!this.workspaceReady) {
        this.$message.warning('请选择一个工作区目录')
        return
      }
      this.saving = true
      try {
        const saved = await applySettings({ ...this.form })
        this.form = { ...saved }
        this.$message.success('设置已保存')
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      } finally {
        this.saving = false
      }
    },
    async openLocation(path: string): Promise<void> {
      if (!path) return
      try {
        const error = await window.toolchain.openPath(path)
        if (error) this.$message.error(error)
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      }
    }
  }
})
</script>

<style scoped>
.settings-notice {
  margin-bottom: 16px;
}

.settings-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(300px, 0.65fr);
  gap: 16px;
  align-items: start;
}

.settings-main {
  display: grid;
  gap: 16px;
  min-width: 0;
}

.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 15px 0;
  border-bottom: 1px solid #edf3f6;
}

.setting-row:first-child {
  padding-top: 0;
}

.setting-row--last {
  padding-bottom: 0;
  border-bottom: 0;
}

.setting-row__copy {
  flex: 1;
  min-width: 0;
}

.setting-row__copy strong {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px;
  color: var(--rp-ink);
  font-size: 12.5px;
  font-weight: 700;
}

.setting-row__copy > span {
  display: block;
  margin-top: 3px;
  color: var(--rp-muted);
  font-size: 10.5px;
  line-height: 1.65;
}

.next-boot {
  padding: 1px 6px;
  color: var(--rp-brand-700);
  font-size: 9px;
  font-style: normal;
  font-weight: 600;
  background: var(--rp-brand-soft);
  border: 1px solid var(--rp-brand-200);
  border-radius: 5px;
}

.setting-row__control {
  display: flex;
  flex: 0 0 230px;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

.setting-row__control.control--select {
  flex-basis: 190px;
}

.setting-row__control :deep(.el-select) {
  width: 100%;
}

.setting-row__control :deep(.el-radio-button__inner) {
  height: 36px;
  padding: 10px 15px;
  line-height: 16px;
}

.path-control {
  flex-basis: 370px;
}

.path-control .el-input {
  flex: 1;
}

.path-control .el-button {
  flex: none;
  margin: 0;
}

.settings-side {
  display: grid;
  gap: 14px;
  min-width: 0;
}

.preview-card .rp-card__head {
  align-items: center;
}

.preview-card__body {
  padding-top: 15px;
}

.preview-diff {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin-top: 16px;
  padding: 9px 11px;
  color: #9a6a1d;
  font-size: 10.5px;
  line-height: 1.6;
  background: #fffaf0;
  border: 1px solid #f2e2bf;
  border-radius: 9px;
}

.preview-diff :deep(.app-icon) {
  flex: none;
  margin-top: 2px;
}

.paths-card__body {
  display: grid;
  gap: 2px;
  padding-top: 12px;
}

.data-location {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 0;
  border-bottom: 1px solid #eef3f6;
}

.data-location:last-child {
  border-bottom: 0;
}

.data-location__copy {
  min-width: 0;
}

.data-location__copy span {
  display: block;
  color: var(--rp-faint);
  font-size: 9.5px;
  font-weight: 600;
}

.data-location__copy code {
  display: block;
  max-width: 255px;
  margin-top: 2px;
  overflow: hidden;
  padding: 0;
  color: #58788d;
  font-size: 9.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
  background: transparent;
}

.data-location .el-button {
  flex: none;
  padding: 2px 0;
  font-size: 10.5px;
}

.side-notice {
  font-size: 10.5px;
  line-height: 1.7;
}

.side-notice code {
  font-size: 10px;
}

@media (max-width: 1280px) {
  .settings-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .settings-side {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .side-notice {
    grid-column: 1 / -1;
  }
}

@media (max-width: 900px) {
  .setting-row {
    align-items: flex-start;
    flex-direction: column;
    gap: 10px;
  }

  .setting-row__control,
  .path-control {
    flex-basis: auto;
    width: 100%;
    justify-content: flex-start;
  }

  .settings-side {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
