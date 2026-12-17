<template>
  <div class="page-view firmware-page">
    <PageHeader
      eyebrow="FIRMWARE"
      title="固件烧录"
      description="选择目标通道与固件镜像，校验文件并生成可归档的烧录计划。执行器尚未接入，本页不会向设备发送任何数据。"
    >
      <template #actions>
        <el-button @click="navigate('devices')">设备连接</el-button>
        <el-button type="primary" @click="navigate('reports')">
          报告中心
        </el-button>
      </template>
    </PageHeader>

    <div class="rp-notice rp-notice--info">
      <AppIcon class="rp-notice__icon" name="info" :size="17" />
      <div>
        <strong>界面占位 · 烧录执行器尚未接入</strong>
        <span>
          当前版本可以完成目标选择、镜像选择、文件 SHA-256 校验、计划生成与归档；
          “执行烧录”按钮保持禁用，避免在硬件通道未验证时误操作。
        </span>
      </div>
    </div>

    <section class="wizard rp-card">
      <div
        v-for="(step, index) in wizardSteps"
        :key="step.key"
        class="wizard-step"
        :class="[`is-${step.state}`]"
      >
        <div class="wizard-step__index">
          <AppIcon v-if="step.state === 'done'" name="check" :size="14" :stroke-width="2.4" />
          <span v-else>{{ index + 1 }}</span>
        </div>
        <div class="wizard-step__text">
          <strong>{{ step.title }}</strong>
          <small>{{ step.detail }}</small>
        </div>
      </div>
    </section>

    <div class="firmware-grid">
      <div class="firmware-main">
        <section class="rp-card target-card">
          <div class="rp-card__head">
            <div>
              <p class="rp-section-label">STEP 01</p>
              <h3 class="rp-card__title">选择目标通道</h3>
              <p class="rp-card__subtitle">不同目标使用不同的物理通道与校验方式。</p>
            </div>
            <span class="rp-pill">已选择 {{ targetInfo.title }}</span>
          </div>
          <div class="rp-card__body">
            <div class="target-grid" role="radiogroup" aria-label="烧录目标">
              <button
                v-for="item in targets"
                :key="item.id"
                class="target-option"
                :class="[`tone-${item.tone}`, { 'is-selected': target === item.id }]"
                type="button"
                role="radio"
                :aria-checked="target === item.id ? 'true' : 'false'"
                @click="selectTarget(item.id)"
              >
                <span class="target-option__icon"><AppIcon :name="item.icon" :size="19" /></span>
                <span class="target-option__main">
                  <span class="target-option__title">
                    <strong>{{ item.title }}</strong>
                    <em>{{ item.transport }}</em>
                  </span>
                  <small>{{ item.description }}</small>
                </span>
                <span class="target-option__radio">
                  <AppIcon v-if="target === item.id" name="check" :size="12" :stroke-width="2.6" />
                </span>
              </button>
            </div>
            <div class="target-detail">
              <div class="target-detail__head">
                <span class="target-detail__icon" :class="`tone-${targetInfo.tone}`">
                  <AppIcon :name="targetInfo.icon" :size="18" />
                </span>
                <div>
                  <strong>{{ targetInfo.title }} · {{ targetInfo.transport }}</strong>
                  <span>{{ targetInfo.description }}</span>
                </div>
              </div>
              <ol class="target-steps">
                <li v-for="(item, index) in targetInfo.steps" :key="item">
                  <span>{{ index + 1 }}</span>
                  {{ item }}
                </li>
              </ol>
            </div>
          </div>
        </section>

        <section class="rp-card file-card">
          <div class="rp-card__head">
            <div>
              <p class="rp-section-label">STEP 02</p>
              <h3 class="rp-card__title">选择固件镜像</h3>
              <p class="rp-card__subtitle">
                支持 .bin / .hex / .img / .uf2 / .zip。文件只在本机读取，不会上传。
              </p>
            </div>
            <span v-if="firmware" class="rp-pill rp-pill--success">
              <AppIcon name="check" :size="12" />
              已选择
            </span>
            <span v-else class="rp-pill">尚未选择</span>
          </div>
          <div class="rp-card__body">
            <button
              v-if="!firmware"
              class="file-dropzone"
              type="button"
              :disabled="picking"
              @click="pickFirmware"
            >
              <span class="file-dropzone__icon">
                <AppIcon name="upload" :size="27" />
              </span>
              <strong>{{ picking ? '正在打开文件选择器…' : '点击选择固件文件' }}</strong>
              <span>从本机选择一个固件镜像，随后会自动计算 SHA-256 校验值。</span>
              <em>支持 bin / hex / img / uf2 / zip</em>
            </button>

            <div v-else class="file-selected">
              <div class="file-selected__main">
                <span class="file-selected__icon">
                  <AppIcon name="file" :size="23" />
                </span>
                <div class="file-selected__text">
                  <strong :title="firmware.name">{{ firmware.name }}</strong>
                  <span>
                    {{ formatBytes(firmware.size) }} · {{ firmware.extension.toUpperCase() }} ·
                    修改于 {{ formatDateTime(firmware.modifiedAt) }}
                  </span>
                  <code :title="firmware.path">{{ firmware.path }}</code>
                </div>
              </div>
              <div class="file-selected__actions">
                <el-button :disabled="hashing" @click="pickFirmware">
                  重新选择
                </el-button>
                <el-button text @click="clearFirmware">移除</el-button>
              </div>
            </div>

            <div v-if="firmware" class="hash-box">
              <div class="hash-box__head">
                <span class="rp-section-label">SHA-256</span>
                <span v-if="hashing" class="hash-box__status is-loading">
                  <span class="hash-spinner"></span>
                  正在计算
                </span>
                <span v-else-if="hash" class="hash-box__status is-ready">
                  <AppIcon name="check" :size="13" />
                  计算完成
                </span>
                <span v-else class="hash-box__status is-error">
                  <AppIcon name="alert" :size="13" />
                  计算失败
                </span>
              </div>
              <div v-if="hash" class="hash-box__value">
                <code>{{ hash }}</code>
                <el-button text @click="copyHash">复制</el-button>
              </div>
              <div v-else-if="hashing" class="hash-skeleton">
                <span></span><span></span>
              </div>
              <div v-else class="hash-error">
                <span>{{ hashError || '无法计算文件哈希。' }}</span>
                <el-button text @click="computeHash">重试</el-button>
              </div>
            </div>
          </div>
        </section>
      </div>

      <aside class="firmware-side">
        <section class="rp-card check-card">
          <div class="rp-card__head">
            <div>
              <p class="rp-section-label">PRECHECK</p>
              <h3 class="rp-card__title">烧录前检查</h3>
            </div>
          </div>
          <div class="rp-card__body check-card__body">
            <div v-for="check in prechecks" :key="check.label" class="precheck">
              <span class="precheck__icon" :class="`is-${check.tone}`">
                <AppIcon
                  :name="check.tone === 'ok' ? 'check' : check.tone === 'warn' ? 'alert' : 'info'"
                  :size="14"
                />
              </span>
              <div>
                <strong>{{ check.label }}</strong>
                <span>{{ check.detail }}</span>
              </div>
            </div>
          </div>
        </section>

        <section class="rp-card safety-card">
          <div class="rp-card__head">
            <div>
              <p class="rp-section-label">SAFETY</p>
              <h3 class="rp-card__title">烧录安全</h3>
            </div>
          </div>
          <div class="rp-card__body safety-card__body">
            <div v-for="item in targetInfo.safety" :key="item" class="safety-line">
              <AppIcon name="shield" :size="14" />
              <span>{{ item }}</span>
            </div>
          </div>
        </section>

        <div class="rp-notice rp-notice--info side-notice">
          <AppIcon class="rp-notice__icon" name="info" :size="16" />
          <span>
            下一步会生成一份 JSON 烧录计划，可保存到报告中心。计划包含目标、镜像路径、大小、SHA-256
            与执行步骤，但不代表已经完成烧录。
          </span>
        </div>
      </aside>
    </div>

    <section class="rp-card plan-card">
      <div class="rp-card__head plan-card__head">
        <div>
          <p class="rp-section-label">STEP 03</p>
          <h3 class="rp-card__title">烧录计划</h3>
          <p class="rp-card__subtitle">
            生成后可保存到报告中心。执行器接入前，计划只作为操作依据和归档材料。
          </p>
        </div>
        <div class="plan-card__actions">
          <el-button
            :disabled="!canGenerate"
            :loading="generating"
            @click="generatePlan"
          >
            {{ plan ? '重新生成' : '生成计划' }}
          </el-button>
          <el-button
            type="primary"
            :disabled="!plan"
            :loading="savingPlan"
            @click="savePlan"
          >
            保存到报告中心
          </el-button>
        </div>
      </div>
      <div class="rp-card__body plan-card__body">
        <div v-if="plan" class="plan-content">
          <div class="plan-summary">
            <div v-for="item in planSummary" :key="item.label" class="plan-summary__item">
              <span>{{ item.label }}</span>
              <strong :title="item.value">{{ item.value }}</strong>
            </div>
          </div>
          <pre class="rp-code-block plan-code">{{ planJson }}</pre>
        </div>
        <div v-else class="plan-empty">
          <div class="plan-empty__icon"><AppIcon name="file" :size="27" /></div>
          <div>
            <strong>还没有生成烧录计划</strong>
            <p>
              选择目标并添加固件文件后，点击“生成计划”。计划会包含 SHA-256 校验值与步骤说明。
            </p>
          </div>
          <el-button
            type="primary"
            :disabled="!canGenerate"
            :loading="generating"
            @click="generatePlan"
          >
            生成计划
          </el-button>
        </div>
        <div class="plan-execute">
          <div>
            <strong>执行烧录</strong>
            <span>烧录执行器将在设备通道验证后接入，当前不会向设备发送任何数据。</span>
          </div>
          <el-tooltip content="烧录执行器尚未接入" placement="top">
            <span class="disabled-wrap">
              <el-button type="primary" disabled>开始烧录</el-button>
            </span>
          </el-tooltip>
        </div>
      </div>
    </section>
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import type { PageId, PickedFile } from '@shared/types'
import AppIcon from '../components/AppIcon.vue'
import PageHeader from '../components/PageHeader.vue'
import { refreshReports, saveReportAndRefresh, toErrorMessage } from '../store'
import { fileTimestamp, formatBytes, formatDateTime } from '../utils/format'

type TargetId = 'board' | 'can' | 'respeaker'

interface TargetInfo {
  id: TargetId
  title: string
  transport: string
  icon: string
  tone: string
  description: string
  steps: string[]
  safety: string[]
}

interface WizardStep {
  key: string
  title: string
  detail: string
  state: 'done' | 'active' | 'pending'
}

interface Precheck {
  label: string
  detail: string
  tone: 'ok' | 'warn' | 'info'
}

interface Plan {
  format: 'roboparty-firmware-plan'
  generatedAt: string
  target: TargetId
  targetLabel: string
  transport: string
  firmware: {
    name: string
    path: string
    size: number
    extension: string
    modifiedAt: string
    sha256: string
  }
  executor: {
    state: 'not-connected'
    label: string
  }
  steps: string[]
  safety: string[]
}

const TARGETS: TargetInfo[] = [
  {
    id: 'board',
    title: '主控板',
    transport: 'ADB',
    icon: 'chip',
    tone: 'primary',
    description: '通过 USB ADB 更新板端软件、刷写 HPM 固件并复检 CAN。',
    steps: [
      '确认 ADB 设备在线并核对目标序列号',
      '确认固件包版本与板端当前版本匹配',
      '通过 ADB 写入镜像并保留完整操作日志',
      '重启后读取板卡快照并检查 USB、BMS 与 CAN'
    ],
    safety: [
      '烧录过程中不要断开 USB 线缆或切断板卡供电。',
      '确认板卡电源容量充足，避免升级过程中掉电。',
      '升级前保存当前版本快照，方便回溯问题。'
    ]
  },
  {
    id: 'can',
    title: '串联电机',
    transport: 'CAN FD',
    icon: 'can',
    tone: 'neutral',
    description: '检测 ID 1～8 并进行零力矩通信，不使能、不标零。',
    steps: [
      '连接 ZLG CAN FD 适配器并确认终端电阻',
      '自动检测总线上 ID 1～8 的电机',
      '仅发送零力矩通信并读取遥测数据',
      '完成后断开连接并保留测试结果'
    ],
    safety: [
      '连接不会使能或标零电机，禁止在未确认安全前发送使能命令。',
      '接入硬件前确认台架周围无人、活动范围内无遮挡。',
      '总线两端通常各需一个 120Ω 终端电阻。'
    ]
  },
  {
    id: 'respeaker',
    title: '麦克风',
    transport: 'USB',
    icon: 'usb',
    tone: 'blue',
    description: '烧录 ReSpeaker 单通道或六通道固件并恢复音频接口。',
    steps: [
      '确认 ReSpeaker USB 设备已直接连接到电脑',
      '读取 USB 版本与录音格式，确认固件通道类型',
      '烧录单通道或六通道固件',
      '完成后恢复音频接口并核对录音格式'
    ],
    safety: [
      '烧录时不要通过 Hub 或延长线连接，避免枚举失败。',
      '可能需要管理员权限安装设备驱动。',
      '烧录完成后检查系统录音设备是否恢复正常。'
    ]
  }
]

const ALLOWED_EXTENSIONS = ['bin', 'hex', 'img', 'uf2', 'zip']

export default defineComponent({
  name: 'FirmwarePage',
  components: { PageHeader, AppIcon },
  data() {
    return {
      targets: TARGETS,
      target: 'board' as TargetId,
      firmware: null as PickedFile | null,
      hash: '',
      hashError: '',
      hashing: false,
      picking: false,
      plan: null as Plan | null,
      generating: false,
      savingPlan: false
    }
  },
  computed: {
    targetInfo(): TargetInfo {
      return this.targets.find((item) => item.id === this.target) || this.targets[0]
    },
    wizardSteps(): WizardStep[] {
      return [
        {
          key: 'target',
          title: '选择目标通道',
          detail: `${this.targetInfo.title} · ${this.targetInfo.transport}`,
          state: 'done'
        },
        {
          key: 'file',
          title: '选择固件镜像',
          detail: this.firmware ? this.firmware.name : '尚未选择文件',
          state: this.firmware ? 'done' : 'active'
        },
        {
          key: 'plan',
          title: '生成烧录计划',
          detail: this.plan ? '计划已生成，可归档' : '等待生成',
          state: this.plan ? 'done' : this.firmware ? 'active' : 'pending'
        }
      ]
    },
    canGenerate(): boolean {
      return !!this.firmware && !!this.hash && !this.hashing && !this.generating
    },
    prechecks(): Precheck[] {
      return [
        {
          label: '目标通道',
          detail: `${this.targetInfo.title} · ${this.targetInfo.transport}`,
          tone: 'ok'
        },
        {
          label: '固件文件',
          detail: this.firmware ? `${this.firmware.name} · ${formatBytes(this.firmware.size)}` : '尚未选择',
          tone: this.firmware ? 'ok' : 'warn'
        },
        {
          label: 'SHA-256 校验',
          detail: this.hashing ? '正在计算' : this.hash ? '已计算，可在计划中核对' : '等待文件',
          tone: this.hash ? 'ok' : this.hashing ? 'info' : 'warn'
        },
        {
          label: '烧录执行器',
          detail: '尚未接入，当前不会执行真实烧录',
          tone: 'warn'
        }
      ]
    },
    planJson(): string {
      return this.plan ? JSON.stringify(this.plan, null, 2) : ''
    },
    planSummary(): Array<{ label: string; value: string }> {
      if (!this.plan) return []
      return [
        { label: '目标', value: `${this.plan.targetLabel} · ${this.plan.transport}` },
        { label: '固件', value: this.plan.firmware.name },
        { label: '大小', value: formatBytes(this.plan.firmware.size) },
        { label: '执行器', value: '未接入（仅生成计划）' }
      ]
    }
  },
  methods: {
    navigate(page: PageId): void {
      this.$emit('navigate', page)
    },
    selectTarget(target: TargetId): void {
      if (this.target === target) return
      this.target = target
      this.plan = null
    },
    async pickFirmware(): Promise<void> {
      if (this.picking) return
      this.picking = true
      try {
        const file = await window.toolchain.pickFile([
          { name: '固件镜像', extensions: ALLOWED_EXTENSIONS }
        ])
        if (!file) return
        if (!ALLOWED_EXTENSIONS.includes(file.extension)) {
          this.$message.warning(`不支持的文件类型：.${file.extension || '未知'}`)
          return
        }
        this.firmware = file
        this.hash = ''
        this.hashError = ''
        this.plan = null
        await this.computeHash()
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      } finally {
        this.picking = false
      }
    },
    async computeHash(): Promise<void> {
      if (!this.firmware || this.hashing) return
      this.hashing = true
      this.hashError = ''
      try {
        this.hash = await window.toolchain.hashFile(this.firmware.path)
      } catch (error) {
        this.hash = ''
        this.hashError = `SHA-256 计算失败：${toErrorMessage(error)}`
      } finally {
        this.hashing = false
      }
    },
    clearFirmware(): void {
      this.firmware = null
      this.hash = ''
      this.hashError = ''
      this.plan = null
    },
    async copyHash(): Promise<void> {
      if (!this.hash) return
      try {
        await window.toolchain.copyText(this.hash)
        this.$message.success('SHA-256 已复制')
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      }
    },
    generatePlan(): void {
      if (!this.canGenerate || !this.firmware) return
      this.generating = true
      try {
        const target = this.targetInfo
        this.plan = {
          format: 'roboparty-firmware-plan',
          generatedAt: new Date().toISOString(),
          target: target.id,
          targetLabel: target.title,
          transport: target.transport,
          firmware: {
            name: this.firmware.name,
            path: this.firmware.path,
            size: this.firmware.size,
            extension: this.firmware.extension,
            modifiedAt: this.firmware.modifiedAt,
            sha256: this.hash
          },
          executor: {
            state: 'not-connected',
            label: '烧录执行器尚未接入'
          },
          steps: [...target.steps],
          safety: [...target.safety]
        }
        this.$message.success('烧录计划已生成，可保存到报告中心')
      } finally {
        this.generating = false
      }
    },
    async savePlan(): Promise<void> {
      if (!this.plan || this.savingPlan) return
      this.savingPlan = true
      try {
        const record = await saveReportAndRefresh({
          name: `烧录计划 · ${this.plan.targetLabel} · ${fileTimestamp()}`,
          kind: 'firmware-plan',
          summary: `${this.plan.firmware.name} · ${formatBytes(this.plan.firmware.size)} · 执行器未接入`,
          data: this.plan
        })
        await refreshReports()
        this.$message.success(`烧录计划已保存：${record.name}`)
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      } finally {
        this.savingPlan = false
      }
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
.firmware-page .rp-notice {
  margin-bottom: 16px;
}

.firmware-page .rp-notice > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.wizard {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0;
  padding: 16px 25px;
  margin-bottom: 16px;
  background: radial-gradient(circle at 100% 0%, rgba(10, 60, 150, 0.08), transparent 30%), #fff;
}

.wizard-step {
  position: relative;
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
  padding-right: 30px;
}

.wizard-step__index {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 32px;
  height: 32px;
  color: #6e8798;
  font-family: var(--rp-font-mono);
  font-size: 12px;
  font-weight: 700;
  background: #f1f5f8;
  border: 1px solid #e3ebf1;
  border-radius: 10px;
}

.wizard-step.is-active .wizard-step__index {
  color: #fff;
  background: var(--rp-brand-700);
  border-color: var(--rp-brand-700);
  box-shadow: 0 7px 15px rgba(10, 60, 150, 0.2);
}

.wizard-step.is-done .wizard-step__index {
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
  border-color: #c6d7f3;
}

.wizard-step__text {
  min-width: 0;
}

.wizard-step__text strong {
  display: block;
  color: var(--rp-ink);
  font-size: 12px;
  font-weight: 700;
}

.wizard-step.is-pending .wizard-step__text strong {
  color: #738897;
}

.wizard-step__text small {
  display: block;
  overflow: hidden;
  margin-top: 1px;
  color: var(--rp-muted);
  font-size: 10.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.firmware-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.48fr) minmax(300px, 0.52fr);
  gap: 16px;
  align-items: start;
}

.firmware-main {
  display: grid;
  gap: 16px;
  min-width: 0;
}

.target-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.target-option {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-width: 0;
  padding: 13px 12px;
  color: var(--rp-text);
  text-align: left;
  background: #fafcfd;
  border: 1px solid #e7eef3;
  border-radius: 12px;
  transition: border-color 0.18s ease, box-shadow 0.18s ease, background-color 0.18s ease,
    transform 0.18s ease;
}

.target-option:hover {
  border-color: #c6d7f3;
  transform: translateY(-1px);
}

.target-option.is-selected {
  background: #f4f7fd;
  border-color: #8fb0e8;
  box-shadow: 0 0 0 3px rgba(23, 78, 166, 0.08);
}

.target-option__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 34px;
  height: 34px;
  color: #55778b;
  background: #eff5f8;
  border-radius: 10px;
}

.target-option.tone-primary .target-option__icon {
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
}

.target-option.tone-neutral .target-option__icon {
  color: var(--rp-muted);
  background: #f2f4f8;
}

.target-option.tone-blue .target-option__icon {
  color: var(--rp-brand-600);
  background: var(--rp-brand-50);
}

.target-option__main {
  min-width: 0;
}

.target-option__title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
}

.target-option__title strong {
  color: var(--rp-ink);
  font-size: 12px;
  font-weight: 700;
}

.target-option__title em {
  padding: 1px 5px;
  color: #698394;
  font-size: 8.5px;
  font-style: normal;
  font-weight: 600;
  background: #f0f5f8;
  border-radius: 4px;
}

.target-option__main small {
  display: block;
  margin-top: 4px;
  color: var(--rp-muted);
  font-size: 10px;
  line-height: 1.55;
}

.target-option__radio {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 16px;
  height: 16px;
  margin-left: auto;
  color: #fff;
  background: #fff;
  border: 1px solid #cbd9e3;
  border-radius: 50%;
}

.target-option.is-selected .target-option__radio {
  background: var(--rp-brand-700);
  border-color: var(--rp-brand-700);
}

.target-detail {
  margin-top: 13px;
  padding: 14px 15px;
  background: #f8fbfc;
  border: 1px solid #e9f1f5;
  border-radius: 12px;
}

.target-detail__head {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.target-detail__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 32px;
  height: 32px;
  color: #53758a;
  background: #eef4f8;
  border-radius: 9px;
}

.target-detail__icon.tone-primary {
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
}

.target-detail__icon.tone-neutral {
  color: var(--rp-muted);
  background: #f2f4f8;
}

.target-detail__icon.tone-blue {
  color: var(--rp-brand-600);
  background: var(--rp-brand-50);
}

.target-detail__head strong {
  display: block;
  color: var(--rp-ink);
  font-size: 12px;
  font-weight: 700;
}

.target-detail__head span:not(.target-detail__icon) {
  display: block;
  margin-top: 2px;
  color: var(--rp-muted);
  font-size: 10.5px;
  line-height: 1.6;
}

.target-steps {
  display: grid;
  gap: 8px;
  margin: 13px 0 0;
  padding: 13px 0 0;
  list-style: none;
  border-top: 1px solid #e8f0f4;
}

.target-steps li {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  color: var(--rp-muted);
  font-size: 10.5px;
  line-height: 1.6;
}

.target-steps li span {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 17px;
  height: 17px;
  margin-top: 1px;
  color: var(--rp-brand-700);
  font-family: var(--rp-font-mono);
  font-size: 8px;
  font-weight: 700;
  background: var(--rp-brand-soft);
  border-radius: 5px;
}

.file-card .rp-card__body {
  padding-top: 16px;
}

.file-dropzone {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 195px;
  padding: 24px;
  color: var(--rp-muted);
  background: #f9fcfc;
  border: 1.5px dashed #c6d7f3;
  border-radius: 14px;
  transition: border-color 0.18s ease, background-color 0.18s ease;
}

.file-dropzone:hover {
  background: #f4f7fd;
  border-color: #8fb0e8;
}

.file-dropzone:disabled {
  cursor: wait;
  opacity: 0.65;
}

.file-dropzone__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 52px;
  height: 52px;
  margin-bottom: 11px;
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
  border-radius: 16px;
}

.file-dropzone strong {
  color: var(--rp-ink);
  font-size: 13px;
  font-weight: 700;
}

.file-dropzone > span:not(.file-dropzone__icon) {
  margin-top: 4px;
  font-size: 11px;
}

.file-dropzone em {
  margin-top: 9px;
  color: var(--rp-faint);
  font-size: 10px;
  font-style: normal;
}

.file-selected {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 15px;
  background: #f8fbfc;
  border: 1px solid #e8f0f4;
  border-radius: 12px;
}

.file-selected__main {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
}

.file-selected__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 42px;
  height: 42px;
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
  border-radius: 12px;
}

.file-selected__text {
  min-width: 0;
}

.file-selected__text strong {
  display: block;
  overflow: hidden;
  color: var(--rp-ink);
  font-size: 12.5px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.file-selected__text span {
  display: block;
  margin-top: 2px;
  color: var(--rp-muted);
  font-size: 10.5px;
}

.file-selected__text code {
  display: block;
  margin-top: 3px;
  overflow: hidden;
  max-width: 420px;
  padding: 0;
  color: #7f93a3;
  font-size: 9.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
  background: transparent;
}

.file-selected__actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 4px;
}

.file-selected__actions .el-button {
  margin: 0;
}

.hash-box {
  margin-top: 13px;
  padding: 13px 15px;
  background: #041b45;
  border-radius: 12px;
}

.hash-box__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.hash-box .rp-section-label {
  color: #7ea0b4;
}

.hash-box__status {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 10px;
  font-weight: 600;
}

.hash-box__status.is-ready {
  color: #c6d7f3;
}

.hash-box__status.is-loading {
  color: #d7b86c;
}

.hash-box__status.is-error {
  color: #f0a1a1;
}

.hash-spinner {
  width: 11px;
  height: 11px;
  border: 1.5px solid rgba(255, 255, 255, 0.15);
  border-top-color: #d7b86c;
  border-radius: 50%;
  animation: firmware-spin 0.9s linear infinite;
}

.hash-box__value {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-top: 7px;
}

.hash-box__value code {
  flex: 1;
  padding: 0;
  overflow-wrap: anywhere;
  color: #c6d7f3;
  font-size: 10.5px;
  line-height: 1.6;
  background: transparent;
}

.hash-box__value .el-button {
  flex: none;
  padding: 0;
  color: #c6d7f3;
  font-size: 10px;
}

.hash-skeleton {
  display: grid;
  gap: 7px;
  margin-top: 11px;
}

.hash-skeleton span {
  display: block;
  height: 8px;
  background: linear-gradient(90deg, #082f75, #0a3c96, #082f75);
  background-size: 200% 100%;
  border-radius: 4px;
  animation: firmware-shimmer 1.3s linear infinite;
}

.hash-skeleton span:last-child {
  width: 62%;
}

.hash-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 7px;
  color: #efaeae;
  font-size: 10.5px;
}

.hash-error .el-button {
  padding: 0;
  color: #c6d7f3;
  font-size: 10px;
}

.firmware-side {
  display: grid;
  gap: 14px;
  min-width: 0;
}

.check-card__body {
  display: grid;
  gap: 3px;
  padding-top: 14px;
}

.precheck {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 9px 0;
  border-bottom: 1px solid #eef3f6;
}

.precheck:last-child {
  border-bottom: 0;
}

.precheck__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 25px;
  height: 25px;
  color: #57788d;
  background: #eff5f8;
  border-radius: 8px;
}

.precheck__icon.is-ok {
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
}

.precheck__icon.is-warn {
  color: #a15c07;
  background: #fff6e5;
}

.precheck strong {
  display: block;
  color: var(--rp-ink);
  font-size: 11.5px;
  font-weight: 700;
}

.precheck span:not(.precheck__icon) {
  display: block;
  margin-top: 2px;
  color: var(--rp-muted);
  font-size: 10.5px;
  line-height: 1.55;
}

.safety-card__body {
  display: grid;
  gap: 10px;
  padding-top: 14px;
}

.safety-line {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  color: var(--rp-muted);
  font-size: 10.5px;
  line-height: 1.65;
}

.safety-line :deep(.app-icon) {
  flex: none;
  margin-top: 2px;
  color: #5b85d0;
}

.side-notice {
  font-size: 10.5px;
  line-height: 1.7;
}

.plan-card {
  margin-top: 16px;
  overflow: hidden;
}

.plan-card__head {
  align-items: center;
  padding-bottom: 15px;
}

.plan-card__actions {
  display: flex;
  flex: none;
  gap: 8px;
}

.plan-card__actions .el-button {
  margin: 0;
}

.plan-card__body {
  padding-top: 0;
}

.plan-content {
  display: grid;
  gap: 13px;
}

.plan-summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 11px;
}

.plan-summary__item {
  min-width: 0;
  padding: 10px 12px;
  background: #f8fbfc;
  border: 1px solid #e9f1f5;
  border-radius: 10px;
}

.plan-summary__item span {
  display: block;
  color: var(--rp-faint);
  font-size: 9.5px;
  font-weight: 600;
}

.plan-summary__item strong {
  display: block;
  margin-top: 2px;
  overflow: hidden;
  color: var(--rp-ink);
  font-size: 11px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.plan-code {
  max-height: 310px;
  font-size: 11px;
}

.plan-empty {
  display: flex;
  align-items: center;
  gap: 13px;
  padding: 5px 0 18px;
}

.plan-empty__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 48px;
  height: 48px;
  color: #5c8496;
  background: #eef5f8;
  border-radius: 14px;
}

.plan-empty strong {
  color: var(--rp-ink);
  font-size: 12.5px;
  font-weight: 700;
}

.plan-empty p {
  margin: 3px 0 0;
  color: var(--rp-muted);
  font-size: 11px;
  line-height: 1.65;
}

.plan-empty .el-button {
  flex: none;
  margin-left: auto;
}

.plan-execute {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  margin-top: 17px;
  padding: 14px 16px;
  background: #fffaf0;
  border: 1px solid #f1e0b9;
  border-radius: 12px;
}

.plan-execute strong {
  display: block;
  color: var(--rp-ink);
  font-size: 12px;
  font-weight: 700;
}

.plan-execute span {
  display: block;
  margin-top: 2px;
  color: #8e6b2e;
  font-size: 10.5px;
  line-height: 1.6;
}

.disabled-wrap {
  display: inline-block;
}

@keyframes firmware-spin {
  to {
    transform: rotate(360deg);
  }
}

@keyframes firmware-shimmer {
  to {
    background-position: -200% 0;
  }
}

@media (max-width: 1280px) {
  .firmware-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .firmware-side {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .side-notice {
    grid-column: 1 / -1;
  }
}

@media (max-width: 860px) {
  .target-grid,
  .wizard {
    grid-template-columns: minmax(0, 1fr);
  }

  .wizard-step {
    padding: 6px 0;
  }

  .firmware-side {
    grid-template-columns: minmax(0, 1fr);
  }

  .plan-summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .plan-card__head,
  .plan-empty,
  .plan-execute,
  .file-selected {
    align-items: flex-start;
    flex-direction: column;
  }

  .plan-card__actions,
  .file-selected__actions {
    flex-wrap: wrap;
  }
}
</style>
