<template>
  <div class="page-view model-page">
    <PageHeader
      eyebrow="DEVICE DEBUG"
      title="真机调试"
      description="连接真机后自动读取 URDF 与 STL 网格并预览：USB 通过 ADB 自动检测，无线通过 SSH 用户名和密码加密读取。"
    >
      <template #actions>
        <el-button
          :type="following ? 'primary' : 'default'"
          :loading="poseStarting"
          :disabled="busy"
          @click="toggleFollow"
        >
          {{ following ? '停止跟随' : '实时跟随姿态' }}
        </el-button>
      </template>
    </PageHeader>

    <RobotConnectCard :busy="busy" :fetch-model="fetchModelViaSsh" />

    <div v-if="loadError && hasModel" class="rp-notice rp-notice--danger model-page__error">
      <AppIcon class="rp-notice__icon" name="alert" :size="17" />
      <div>
        <strong>本次操作没有替换当前模型。</strong>
        <span>{{ loadError }}</span>
      </div>
    </div>

    <section class="model-file-card rp-card">
      <div class="model-file-card__main">
        <span class="model-file-card__icon"><AppIcon name="box" :size="22" /></span>
        <div class="model-file-card__copy">
          <p class="rp-section-label">ROBOT MODEL</p>
          <div class="model-file-card__title">
            <h2>{{ hasModel ? modelName : '等待连接机器人' }}</h2>
            <span v-if="modelKind" class="rp-pill">{{ modelKind }}</span>
          </div>
          <p class="model-file-card__path" :title="modelLocation">
            {{
              modelLocation ||
              'USB 连接后自动读取，或在上方填写 IP / 用户名 / 密码通过 SSH 读取 /opt/roboparty/share'
            }}
          </p>
          <div
            class="model-file-card__status"
            :class="{ 'is-loading': loading, 'is-error': !!loadError }"
          >
            <span v-if="loading" class="mini-spinner"></span>
            <span>{{ statusText }}</span>
          </div>
        </div>
      </div>
      <div v-if="stats" class="model-file-card__stats">
        <div>
          <span>连杆</span>
          <strong>{{ stats.linkCount }}</strong>
        </div>
        <div>
          <span>关节</span>
          <strong>{{ stats.jointCount }}</strong>
        </div>
        <div>
          <span>网格</span>
          <strong>{{ stats.meshCount }}</strong>
        </div>
        <div>
          <span>三角面</span>
          <strong>{{ formatNumber(stats.triangleCount) }}</strong>
        </div>
      </div>
    </section>

    <section v-if="following || pose" class="rp-card pose-card">
      <div class="rp-card__head">
        <div>
          <p class="rp-section-label">POSE</p>
          <h3 class="rp-card__title">当前位姿</h3>
          <p class="rp-card__subtitle">{{ poseNote }}</p>
        </div>
        <span class="rp-pill">{{ following ? '实时跟随中' : '已停止' }}</span>
      </div>
      <div class="rp-card__body pose-card__body">
        <div class="pose-item">
          <span>横滚</span>
          <strong>{{ attitudeText('roll') }}</strong>
        </div>
        <div class="pose-item">
          <span>俯仰</span>
          <strong>{{ attitudeText('pitch') }}</strong>
        </div>
        <div class="pose-item">
          <span>航向</span>
          <strong>{{ attitudeText('yaw') }}</strong>
        </div>
      </div>
    </section>

    <details v-if="warnings.length" class="model-warnings">
      <summary>
        <AppIcon name="alert" :size="14" />
        {{ warnings.length }} 条模型读取提示
      </summary>
      <ul>
        <li v-for="warning in warnings" :key="warning">{{ warning }}</li>
      </ul>
    </details>

    <div class="model-layout">
      <section class="viewer-card">
        <div ref="viewerHost" class="viewer-host">
          <canvas ref="viewerCanvas" class="viewer-canvas" aria-label="真机调试 3D 模型视图"></canvas>

          <div v-if="hasModel && !loading" class="viewer-toolbar" role="toolbar" aria-label="3D 视图工具">
            <button class="viewer-tool" type="button" title="把整个模型放进视野" @click="fitView">
              适配
            </button>
            <span class="viewer-tool-sep"></span>
            <button
              v-for="view in viewDefs"
              :key="view.id"
              class="viewer-tool"
              type="button"
              :title="view.hint"
              @click="setView(view.id)"
            >
              {{ view.label }}
            </button>
            <span class="viewer-tool-sep"></span>
            <button
              v-for="toggle in toggleDefs"
              :key="toggle.key"
              class="viewer-tool"
              :class="{ 'is-active': toggles[toggle.key] }"
              type="button"
              :title="toggle.hint"
              :aria-pressed="toggles[toggle.key] ? 'true' : 'false'"
              @click="toggleView(toggle.key)"
            >
              {{ toggle.label }}
            </button>
          </div>

          <div v-if="loading" class="viewer-overlay viewer-overlay--loading">
            <span class="viewer-spinner"></span>
            <strong>{{ loadingMessage || '正在加载模型…' }}</strong>
            <small>从机器人 /opt/roboparty/share 只读拉取 URDF 与网格，不会修改板端文件</small>
          </div>

          <div v-else-if="!hasModel" class="viewer-overlay">
            <template v-if="loadError">
              <span class="viewer-empty__icon viewer-empty__icon--error">
                <AppIcon name="alert" :size="28" />
              </span>
              <h3>模型读取失败</h3>
              <p>{{ loadError }}</p>
              <div class="viewer-empty__actions">
                <button class="viewer-action viewer-action--primary" type="button" @click="detectRobot">
                  检测 USB 机器人
                </button>
                <button class="viewer-action" type="button" @click="loadSample">加载示例机械臂</button>
              </div>
            </template>
            <template v-else>
              <span class="viewer-empty__icon"><AppIcon name="box" :size="30" /></span>
              <h3>等待连接机器人</h3>
              <p>
                USB 连接机器人后会自动读取板端 <code>/opt/roboparty/share</code> 下的 URDF 与 STL 网格；
                也可以在上方“无线连接（SSH）”中填写 IP、用户名和密码无线读取。无需手动选择文件。
              </p>
              <div class="viewer-empty__actions">
                <button class="viewer-action viewer-action--primary" type="button" @click="detectRobot">
                  检测 USB 机器人
                </button>
                <button class="viewer-action" type="button" @click="loadSample">加载示例机械臂</button>
              </div>
              <div class="viewer-empty__formats">USB ADB · WIRELESS SSH · /opt/roboparty/share</div>
            </template>
          </div>

          <template v-else>
            <div class="viewer-hint">左键旋转 · 右键平移 · 滚轮缩放 · 单击部件选中对应关节</div>
            <div v-if="selectionText" class="viewer-selection">{{ selectionText }}</div>
          </template>
        </div>
      </section>

      <aside class="joint-panel rp-card">
        <div class="joint-panel__header">
          <div class="joint-panel__title">
            <span class="joint-panel__icon"><AppIcon name="sliders" :size="18" /></span>
            <div>
              <p class="rp-section-label">JOINTS</p>
              <h3>关节调节</h3>
            </div>
          </div>
          <span class="rp-pill" :class="{ 'rp-pill--success': hasModel }">
            {{ hasModel ? `${movableCount} 个可动` : '未加载' }}
          </span>
        </div>

        <div class="joint-panel__body">
          <el-input
            v-model="jointFilter"
            class="joint-search"
            size="small"
            placeholder="筛选关节名称"
            :disabled="!hasModel"
            clearable
          >
            <template #prefix>
              <AppIcon name="search" :size="14" />
            </template>
          </el-input>

          <div class="joint-actions">
            <el-radio-group v-model="unit" size="small">
              <el-radio-button value="deg">°</el-radio-button>
              <el-radio-button value="rad">rad</el-radio-button>
            </el-radio-group>
            <div class="joint-action-buttons">
              <el-button size="small" :disabled="!hasModel" @click="zeroJoints">全部归零</el-button>
              <el-button size="small" :disabled="!hasModel" @click="copyPose">复制姿态</el-button>
            </div>
          </div>

          <p class="joint-note">关节调节仅作用于画面中的模型，不会向机器人发送控制指令。</p>

          <div v-if="!hasModel" class="joint-empty">
            <AppIcon name="sliders" :size="25" />
            <span>加载模型后可在这里调节关节。</span>
          </div>
          <div v-else-if="!filteredJoints.length" class="joint-empty">
            <AppIcon name="search" :size="25" />
            <span>{{ joints.length ? '没有匹配的关节。' : '该模型没有可动关节。' }}</span>
          </div>
          <div v-else class="joint-list">
            <div
              v-for="joint in filteredJoints"
              :key="joint.name"
              class="joint-row"
              :class="{
                'is-selected': selectedJoint === joint.name,
                'is-at-limit': isAtLimit(joint),
                'is-disabled': !joint.movable
              }"
              :data-joint="joint.name"
            >
              <div class="joint-row__head">
                <button
                  class="joint-name"
                  type="button"
                  :title="`在模型中高亮 ${joint.name} 驱动的连杆`"
                  @click="selectJoint(joint.name)"
                >
                  {{ joint.name }}
                </button>
                <span class="joint-type" :title="joint.jointType">{{ jointTypeLabel(joint.jointType) }}</span>
                <span v-if="joint.mimicJoint" class="joint-chip">从动</span>
              </div>

              <div class="joint-row__body">
                <input
                  class="joint-range"
                  type="range"
                  :min="joint.lower"
                  :max="joint.upper"
                  :step="sliderStep(joint)"
                  :value="joint.value"
                  :disabled="!joint.movable"
                  :aria-label="`${joint.name} 关节滑条`"
                  @input="onRangeInput(joint, $event)"
                />
                <label class="joint-number">
                  <input
                    type="number"
                    :value="formatJointValue(joint, joint.value)"
                    :min="displayMin(joint)"
                    :max="displayMax(joint)"
                    :step="numberStep(joint)"
                    :disabled="!joint.movable"
                    :aria-label="`${joint.name} 关节数值`"
                    @change="onNumberChange(joint, $event)"
                  />
                  <span>{{ unitLabel(joint) }}</span>
                </label>
                <button
                  class="joint-reset"
                  type="button"
                  title="归零（超出限位时取最近的限位值）"
                  :disabled="!joint.movable"
                  @click="resetJoint(joint)"
                >
                  ↺
                </button>
              </div>

              <div class="joint-limits">
                <span>{{ formatJointLimit(joint, joint.lower) }}</span>
                <span>{{ formatJointLimit(joint, joint.upper) }}</span>
              </div>
              <div v-if="!joint.movable" class="joint-follow">{{ jointNote(joint) }}</div>
            </div>
          </div>
        </div>
      </aside>
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent, markRaw } from 'vue'
import type {
  AdbDevice,
  ModelSessionInfo,
  RobotJointState,
  RobotModelFetchResult,
  RobotPoseSnapshot,
  SshModelFetchRequest
} from '@shared/types'
import sampleUrdf from '../assets/sample-arm.urdf?raw'
import AppIcon from '../components/AppIcon.vue'
import PageHeader from '../components/PageHeader.vue'
import RobotConnectCard from '../components/RobotConnectCard.vue'
import { refreshDevices, store, toErrorMessage } from '../store'
import {
  ModelViewer,
  type ModelJointInfo,
  type ModelLoadResult,
  type ModelLoadStats,
  type ModelSelection,
  type ModelToggles,
  type ModelViewName
} from '../three/ModelViewer'

type SourceKind = 'file' | 'sample' | 'robot' | 'ssh'
type Unit = 'deg' | 'rad'

interface ModelLoadOptions {
  kind: string
  source: SourceKind
  location: string
  extraWarnings?: string[]
}

interface ViewDefinition {
  id: ModelViewName
  label: string
  hint: string
}

interface ToggleDefinition {
  key: keyof ModelToggles
  label: string
  hint: string
}

interface ParsedUrdf {
  document: Document
  robotName: string
  assetFilenames: string[]
}

interface SamplePose {
  base_yaw?: number
  shoulder_pitch?: number
  elbow_pitch?: number
  wrist_pitch?: number
  tool_slide?: number
}

const SAMPLE_POSE: SamplePose = {
  base_yaw: 0.38,
  shoulder_pitch: 0.55,
  elbow_pitch: -1.1,
  wrist_pitch: 0.45,
  tool_slide: 0.035
}

function parseUrdfText(text: string, fileName: string): ParsedUrdf {
  const document = new DOMParser().parseFromString(text, 'application/xml')
  if (document.querySelector('parsererror')) throw new Error('URDF 不是有效的 XML')
  const root = document.documentElement
  if (!root || root.localName.toLowerCase() !== 'robot') {
    throw new Error('URDF 根元素必须是 <robot>')
  }
  if (document.getElementsByTagName('link').length === 0) {
    throw new Error('URDF 中没有任何 <link>')
  }
  const robotName =
    root.getAttribute('name')?.trim() || fileName.replace(/\.[^.]+$/, '') || '未命名模型'
  const assetFilenames = new Set<string>()

  for (const visual of Array.from(document.getElementsByTagName('visual'))) {
    for (const mesh of Array.from(visual.getElementsByTagName('mesh'))) {
      const filename = mesh.getAttribute('filename')?.trim()
      if (filename) assetFilenames.add(filename)
    }
  }
  for (const texture of Array.from(document.getElementsByTagName('texture'))) {
    const filename = texture.getAttribute('filename')?.trim()
    if (filename) assetFilenames.add(filename)
  }

  return {
    document,
    robotName,
    assetFilenames: [...assetFilenames]
  }
}

function applyAssetUrls(document: Document, session: ModelSessionInfo): void {
  const bindings = new Map(session.assets.map((asset) => [asset.filename, asset]))
  for (const visual of Array.from(document.getElementsByTagName('visual'))) {
    for (const mesh of Array.from(visual.getElementsByTagName('mesh'))) {
      const filename = mesh.getAttribute('filename')?.trim()
      if (!filename) continue
      const binding = bindings.get(filename)
      mesh.setAttribute('filename', binding?.url ?? `missing:${filename}`)
    }
  }
  for (const texture of Array.from(document.getElementsByTagName('texture'))) {
    const filename = texture.getAttribute('filename')?.trim()
    if (!filename) continue
    const binding = bindings.get(filename)
    if (binding?.url) texture.setAttribute('filename', binding.url)
    else texture.removeAttribute('filename')
  }
}

function mergeWarnings(base: string[], failedAssets: string[]): string[] {
  const merged = [...base]
  for (const name of failedAssets) {
    if (!merged.some((warning) => warning.includes(name))) {
      merged.push(`网格加载失败：${name}`)
    }
  }
  return merged
}

export default defineComponent({
  name: 'Model3DPage',
  components: { PageHeader, AppIcon, RobotConnectCard },
  data() {
    return {
      loading: false,
      detecting: false,
      loadingMessage: '',
      loadError: '',
      autoFetchSerial: '',
      sshRequest: null as SshModelFetchRequest | null,
      following: false,
      poseStarting: false,
      pose: null as RobotPoseSnapshot | null,
      poseNote: '',
      poseTimer: 0,
      posePolling: false,
      pageActive: false,
      stats: null as ModelLoadStats | null,
      joints: [] as ModelJointInfo[],
      warnings: [] as string[],
      modelName: '',
      modelKind: '',
      modelLocation: '',
      modelSource: null as SourceKind | null,
      currentFilePath: '',
      jointFilter: '',
      unit: 'deg' as Unit,
      toggles: { grid: true, axes: false, frames: false, wireframe: false } as ModelToggles,
      selectedJoint: null as string | null,
      selectedLinkName: '',
      viewer: null as ModelViewer | null,
      viewDefs: [
        { id: 'front', label: '正视', hint: '从正前方（+X）看' },
        { id: 'side', label: '侧视', hint: '从侧面（+Y）看' },
        { id: 'top', label: '俯视', hint: '从正上方看' },
        { id: 'iso', label: '轴测', hint: '斜 45° 视角' }
      ] as ViewDefinition[],
      toggleDefs: [
        { key: 'grid', label: '地面', hint: '显示或隐藏地面网格' },
        { key: 'axes', label: '关节轴', hint: '显示关节旋转轴' },
        { key: 'frames', label: '坐标系', hint: '显示连杆坐标系' },
        { key: 'wireframe', label: '线框', hint: '切换线框显示' }
      ] as ToggleDefinition[]
    }
  },
  computed: {
    scanResult() {
      return store.devices.data
    },
    readyDevices(): AdbDevice[] {
      return (this.scanResult?.devices ?? []).filter((device) => device.state === 'device')
    },
    hasModel(): boolean {
      return !!this.stats
    },
    busy(): boolean {
      return this.loading || this.detecting
    },
    movableCount(): number {
      return this.stats?.movableJointCount ?? 0
    },
    filteredJoints(): ModelJointInfo[] {
      const filter = this.jointFilter.trim().toLowerCase()
      return filter
        ? this.joints.filter((joint) => joint.name.toLowerCase().includes(filter))
        : this.joints
    },
    statusText(): string {
      if (this.loading) return this.loadingMessage || '正在加载模型…'
      if (this.loadError) return this.loadError
      if (this.stats) {
        return `已渲染 ${this.stats.meshCount} 个网格对象 · ${this.formatNumber(
          this.stats.triangleCount
        )} 个三角面`
      }
      if (!this.scanResult) return '正在检测 USB ADB 机器人…'
      if (!this.scanResult.available) return '未找到 ADB（USB 自动读取不可用，仍可使用上方 SSH）'
      if (!this.readyDevices.length) return '等待连接：USB ADB 自动读取，或在上方通过 SSH 读取'
      return '已发现 USB 机器人，正在准备读取模型…'
    },
    selectionText(): string {
      if (!this.selectedLinkName) return ''
      return this.selectedJoint
        ? `连杆 ${this.selectedLinkName} · 由关节 ${this.selectedJoint} 驱动`
        : `连杆 ${this.selectedLinkName} · 根连杆或无可动关节`
    }
  },
  watch: {
    readyDevices(devices: AdbDevice[]): void {
      if (this.pageActive) this.onReadyDevicesChanged(devices)
    }
  },
  mounted() {
    this.pageActive = true
    window.addEventListener('focus', this.handleWindowFocus)
    try {
      this.ensureViewer()
    } catch (error) {
      this.loadError = `无法初始化 3D 视图：${toErrorMessage(error)}`
    }
    this.onReadyDevicesChanged(this.readyDevices)
    this.refreshConnectedDevices()
  },
  activated() {
    this.pageActive = true
    window.addEventListener('focus', this.handleWindowFocus)
    if (this.viewer) {
      this.viewer.setActive(true)
      this.$nextTick(() => this.viewer?.refreshViewport())
    }
    this.onReadyDevicesChanged(this.readyDevices)
    this.refreshConnectedDevices()
  },
  deactivated() {
    this.pageActive = false
    window.removeEventListener('focus', this.handleWindowFocus)
    this.viewer?.setActive(false)
    void this.stopFollow()
  },
  beforeUnmount() {
    this.pageActive = false
    window.removeEventListener('focus', this.handleWindowFocus)
    void this.stopFollow()
    this.viewer?.dispose()
    this.viewer = null
  },
  methods: {
    ensureViewer(): ModelViewer {
      if (this.viewer) return this.viewer
      const canvas = this.$refs.viewerCanvas as HTMLCanvasElement | undefined
      const host = this.$refs.viewerHost as HTMLElement | undefined
      if (!canvas || !host) throw new Error('3D 视图容器尚未就绪')
      const viewer = new ModelViewer(canvas, host, {
        onSelection: (selection: ModelSelection | null) => {
          this.selectedJoint = selection?.jointName ?? null
          this.selectedLinkName = selection?.linkName ?? ''
          if (selection?.jointName) this.scrollJointIntoView(selection.jointName)
        },
        onContextLost: () => {
          this.loadError = '显卡渲染上下文丢失，请重新进入本页恢复模型。'
        }
      })
      this.viewer = markRaw(viewer)
      for (const key of Object.keys(this.toggles) as Array<keyof ModelToggles>) {
        viewer.setToggle(key, this.toggles[key])
      }
      return viewer
    },
    handleWindowFocus(): void {
      if (this.pageActive) this.refreshConnectedDevices()
    },
    refreshConnectedDevices(): void {
      // 仅在进入页面、返回窗口或手动操作时检查 ADB，不做后台定时轮询。
      if (store.devices.loading) return
      void refreshDevices().catch(() => undefined)
    },
    pickRobot(devices: AdbDevice[]): AdbDevice | null {
      return devices.find((device) => device.transport === 'USB') ?? devices[0] ?? null
    },
    onReadyDevicesChanged(devices: AdbDevice[]): void {
      // 设备列表只用来判断有没有可读的机器人。进入页面、窗口重新获得焦点都不会自动读取模型，
      // 读取只由“检测 USB 机器人”按钮或上方的 SSH 连接触发。
      if (!this.pickRobot(devices)) this.autoFetchSerial = ''
    },
    async detectRobot(): Promise<void> {
      if (this.busy || this.detecting) return
      this.detecting = true
      try {
        const scan = await refreshDevices()
        if (!scan.available) {
          this.$message.warning('未找到 ADB，请先完成环境诊断')
          return
        }
        if (scan.error) {
          this.$message.warning(scan.error)
          return
        }
        const ready = scan.devices.filter((device) => device.state === 'device')
        const target = this.pickRobot(ready)
        if (!target) {
          this.autoFetchSerial = ''
          this.$message.info('未发现已连接的 USB ADB 机器人；无线请在上方通过 SSH 连接')
          return
        }
        await this.loadFromRobot(target.serial)
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      } finally {
        this.detecting = false
      }
    },
    async fetchModelViaSsh(request: SshModelFetchRequest): Promise<void> {
      if (this.loading) throw new Error('模型正在加载中，请稍候')
      this.loading = true
      this.loadError = ''
      this.loadingMessage = '正在通过 SSH 连接机器人并读取模型…'
      try {
        const result = await window.toolchain.fetchRobotModelViaSsh(request)
        this.loadingMessage = `已通过 SSH 读取 ${result.fileCount} 个文件，正在解析 URDF…`
        // loadFromPath 会接管 loading 状态。
        this.loading = false
        const ok = await this.loadFromPath(result.urdfPath, {
          kind: 'SSH 模型',
          source: 'ssh',
          location: `${result.serial} · ${result.remoteUrdf}`,
          extraWarnings: result.warnings
        })
        if (!ok) throw new Error(this.loadError || 'SSH 模型解析失败')
        this.sshRequest = { ...request }
      } catch (error) {
        this.loadError = toErrorMessage(error)
        throw error
      } finally {
        this.loading = false
        this.loadingMessage = ''
      }
    },
    async loadFromRobot(serial?: string): Promise<void> {
      if (this.loading) return
      this.loading = true
      this.loadError = ''
      this.loadingMessage = '正在从 ADB 机器人读取 URDF 与 STL 网格…'
      if (serial) this.autoFetchSerial = serial
      try {
        const result = await window.toolchain.fetchRobotModel(serial)
        this.autoFetchSerial = result.serial
        this.loadingMessage = `已从 USB 机器人 ${result.serial} 读取 ${result.fileCount} 个文件，正在解析 URDF…`
        // loadFromPath 会自己管理 loading/loadingMessage，这里先交还控制权。
        this.loading = false
        await this.loadFromPath(result.urdfPath, {
          kind: '机器人模型',
          source: 'robot',
          location: `${result.serial} · ${result.remoteUrdf}`,
          extraWarnings: result.warnings
        })
      } catch (error) {
        this.loadError = toErrorMessage(error)
      } finally {
        this.loading = false
        this.loadingMessage = ''
      }
    },
    async loadFromPath(path: string, options?: ModelLoadOptions): Promise<boolean> {
      this.loadError = ''
      this.loading = true
      this.loadingMessage = `正在读取 ${path.split(/[\\/]/).pop() || 'URDF'}…`
      try {
        const payload = await window.toolchain.readModelFile(path)
        this.loadingMessage = '正在解析 URDF…'
        const parsed = parseUrdfText(payload.text, payload.name)
        let sessionWarnings: string[] = []

        if (parsed.assetFilenames.length) {
          this.loadingMessage = `正在准备 ${parsed.assetFilenames.length} 个模型资源…`
          const session = await window.toolchain.createModelSession({
            urdfPath: payload.path,
            assetFilenames: parsed.assetFilenames
          })
          sessionWarnings = session.warnings.slice()
          applyAssetUrls(parsed.document, session)
        }

        this.loadingMessage = '正在加载模型与网格…'
        const viewer = this.ensureViewer()
        const result = await viewer.loadModel(parsed.document, parsed.robotName)
        if (!result) return false
        this.commitLoadedModel(
          result,
          parsed.robotName,
          options?.kind ?? 'URDF 文件',
          options?.source ?? 'file',
          payload.path,
          options?.location ?? payload.path,
          mergeWarnings(
            [...(options?.extraWarnings ?? []), ...sessionWarnings],
            result.failedAssets
          )
        )
        return true
      } catch (error) {
        this.loadError = toErrorMessage(error)
        return false
      } finally {
        this.loading = false
        this.loadingMessage = ''
      }
    },
    async loadSample(): Promise<void> {
      if (this.loading) return
      const wasSample = this.modelSource === 'sample'
      this.loadError = ''
      this.loading = true
      this.loadingMessage = '正在加载示例机械臂…'
      try {
        const parsed = parseUrdfText(sampleUrdf, 'rp-demo-arm.urdf')
        const viewer = this.ensureViewer()
        const result = await viewer.loadModel(parsed.document, parsed.robotName)
        if (!result) return
        this.commitLoadedModel(
          result,
          parsed.robotName,
          '内置示例',
          'sample',
          '',
          '内置示例 · rp-demo-arm.urdf · 无外部网格文件',
          mergeWarnings([], result.failedAssets)
        )
        if (!wasSample) this.applySamplePose()
      } catch (error) {
        this.loadError = toErrorMessage(error)
      } finally {
        this.loading = false
        this.loadingMessage = ''
      }
    },
    commitLoadedModel(
      result: ModelLoadResult,
      fallbackName: string,
      kind: string,
      source: SourceKind,
      filePath: string,
      location: string,
      warnings: string[]
    ): void {
      this.stats = result.stats
      this.joints = result.joints
      this.modelName = result.stats.robotName || fallbackName
      this.modelKind = kind
      this.modelSource = source
      this.currentFilePath = filePath
      this.modelLocation = location
      this.warnings = warnings
      this.selectedJoint = null
      this.selectedLinkName = ''
      this.loadError = ''
    },
    applySamplePose(): void {
      const viewer = this.viewer
      if (!viewer) return
      for (const [name, value] of Object.entries(SAMPLE_POSE)) {
        if (typeof value === 'number') viewer.setJointValue(name, value)
      }
      this.syncJointValues()
      viewer.fit()
    },
    syncJointValues(): void {
      const viewer = this.viewer
      if (!viewer) return
      for (const joint of this.joints) {
        joint.value = viewer.getJointValue(joint.name)
      }
    },
    fitView(): void {
      this.viewer?.fit()
    },
    setView(view: ModelViewName): void {
      this.viewer?.setView(view)
    },
    toggleView(key: keyof ModelToggles): void {
      this.toggles[key] = !this.toggles[key]
      this.viewer?.setToggle(key, this.toggles[key])
    },
    selectJoint(name: string): void {
      this.viewer?.selectJoint(name)
    },
    resetJoint(joint: ModelJointInfo): void {
      if (!this.viewer || !joint.movable) return
      this.viewer.setJointValue(joint.name, 0)
      this.syncJointValues()
    },
    zeroJoints(): void {
      if (!this.viewer) return
      this.viewer.setAllJointsZero()
      this.syncJointValues()
    },
    async copyPose(): Promise<void> {
      const viewer = this.viewer
      if (!viewer) return
      try {
        await window.toolchain.copyText(JSON.stringify(viewer.getPose(), null, 2))
        this.$message.success('姿态已复制到剪贴板')
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      }
    },
    async toggleFollow(): Promise<void> {
      if (this.following) {
        await this.stopFollow()
        return
      }
      if (this.busy || this.poseStarting) return
      const request = this.sshRequest
      if (!request) {
        this.$message.warning('请先在上方通过 SSH 连接机器人')
        return
      }
      this.poseStarting = true
      try {
        await window.toolchain.startPoseStream(request)
        this.following = true
        this.pose = null
        this.poseNote = '正在等待机器人的关节角…'
        this.poseTimer = window.setInterval(() => void this.pollPose(), 50)
        void this.pollPose()
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      } finally {
        this.poseStarting = false
      }
    },
    async pollPose(): Promise<void> {
      if (this.posePolling) return
      this.posePolling = true
      try {
        const snapshot = await window.toolchain.readRobotPose()
        if (!snapshot.running) {
          this.clearPoseTimer()
          this.following = false
          this.$message.warning('姿态跟随已断开')
          return
        }
        this.pose = snapshot
        const applied = snapshot.joints.length ? this.applyJointStates(snapshot.joints) : 0
        this.poseNote = this.describePose(snapshot, applied)
      } catch (error) {
        this.clearPoseTimer()
        this.following = false
        this.$message.error(toErrorMessage(error))
      } finally {
        this.posePolling = false
      }
    },
    async stopFollow(): Promise<void> {
      this.clearPoseTimer()
      if (!this.following) return
      this.following = false
      try {
        await window.toolchain.stopPoseStream()
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      }
    },
    clearPoseTimer(): void {
      if (!this.poseTimer) return
      window.clearInterval(this.poseTimer)
      this.poseTimer = 0
    },
    applyJointStates(states: RobotJointState[]): number {
      const viewer = this.viewer
      if (!viewer) return 0
      const positions = new Map(states.map((state) => [state.name, state.position]))
      let applied = 0
      for (const joint of this.joints) {
        if (!joint.movable || !joint.supported) continue
        const value = positions.get(joint.name)
        if (value === undefined || !Number.isFinite(value)) continue
        viewer.setJointValue(joint.name, value)
        applied += 1
      }
      this.syncJointValues()
      return applied
    },
    describePose(pose: RobotPoseSnapshot, applied: number): string {
      const parts: string[] = []
      if (pose.jointError) parts.push(pose.jointError)
      else if (pose.joints.length) parts.push(`读取 ${pose.joints.length} 个关节，套用到模型 ${applied} 个`)
      else parts.push('正在等待机器人的关节角…')
      if (pose.attitude) parts.push('机体姿态来自 IMU')
      else if (pose.imuError) parts.push(`IMU 未读取：${pose.imuError}`)
      else parts.push('正在等待 IMU 数据…')
      return parts.join('；')
    },
    attitudeText(axis: 'roll' | 'pitch' | 'yaw'): string {
      const attitude = this.pose?.attitude
      return attitude ? `${attitude[axis].toFixed(1)}°` : '—'
    },
    onRangeInput(joint: ModelJointInfo, event: Event): void {
      if (!joint.movable || !this.viewer) return
      const value = Number((event.target as HTMLInputElement).value)
      if (!Number.isFinite(value)) return
      this.viewer.setJointValue(joint.name, value)
      this.syncJointValues()
    },
    onNumberChange(joint: ModelJointInfo, event: Event): void {
      if (!joint.movable || !this.viewer) return
      const input = event.target as HTMLInputElement
      const displayValue = Number(input.value)
      if (!Number.isFinite(displayValue)) {
        input.value = this.formatJointValue(joint, joint.value)
        return
      }
      const actual = this.viewer.setJointValue(joint.name, this.fromDisplayValue(joint, displayValue))
      this.syncJointValues()
      input.value = this.formatJointValue(joint, actual)
    },
    scrollJointIntoView(name: string): void {
      this.$nextTick(() => {
        const root = this.$el as HTMLElement | undefined
        if (!root) return
        const row = Array.from(root.querySelectorAll<HTMLElement>('.joint-row')).find(
          (item) => item.dataset.joint === name
        )
        row?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      })
    },
    formatNumber(value: number): string {
      return value.toLocaleString('zh-CN')
    },
    isAngular(joint: ModelJointInfo): boolean {
      return joint.jointType === 'revolute' || joint.jointType === 'continuous'
    },
    toDisplayValue(joint: ModelJointInfo, value: number): number {
      return this.isAngular(joint) && this.unit === 'deg' ? value * (180 / Math.PI) : value
    },
    fromDisplayValue(joint: ModelJointInfo, value: number): number {
      return this.isAngular(joint) && this.unit === 'deg' ? value / (180 / Math.PI) : value
    },
    decimalPlaces(joint: ModelJointInfo): number {
      if (this.isAngular(joint)) return this.unit === 'deg' ? 1 : 3
      return 4
    },
    unitLabel(joint: ModelJointInfo): string {
      if (this.isAngular(joint)) return this.unit === 'deg' ? '°' : 'rad'
      if (joint.jointType === 'prismatic') return 'm'
      return ''
    },
    formatJointValue(joint: ModelJointInfo, value: number): string {
      return this.toDisplayValue(joint, value).toFixed(this.decimalPlaces(joint))
    },
    formatJointLimit(joint: ModelJointInfo, value: number): string {
      const unit = this.unitLabel(joint)
      return `${this.formatJointValue(joint, value)}${unit ? ` ${unit}` : ''}`
    },
    displayMin(joint: ModelJointInfo): number {
      return Number(this.toDisplayValue(joint, joint.lower).toFixed(this.decimalPlaces(joint)))
    },
    displayMax(joint: ModelJointInfo): number {
      return Number(this.toDisplayValue(joint, joint.upper).toFixed(this.decimalPlaces(joint)))
    },
    sliderStep(joint: ModelJointInfo): number {
      return Math.max((joint.upper - joint.lower) / 4000, 1e-5)
    },
    numberStep(joint: ModelJointInfo): number {
      if (this.isAngular(joint)) return this.unit === 'deg' ? 0.1 : 0.001
      return 0.0005
    },
    isAtLimit(joint: ModelJointInfo): boolean {
      if (joint.jointType === 'continuous' || !joint.movable || joint.upper <= joint.lower) return false
      return (
        Math.abs(joint.value - joint.lower) < 1e-6 || Math.abs(joint.value - joint.upper) < 1e-6
      )
    },
    jointTypeLabel(type: string): string {
      switch (type) {
        case 'revolute':
          return '旋转'
        case 'continuous':
          return '连续'
        case 'prismatic':
          return '移动'
        case 'planar':
          return '平面'
        case 'floating':
          return '浮动'
        default:
          return type
      }
    },
    jointNote(joint: ModelJointInfo): string {
      if (joint.mimicJoint) {
        return `跟随 ${joint.mimicJoint}（×${joint.mimicMultiplier}，偏移 ${joint.mimicOffset}）`
      }
      if (!joint.supported) return `${joint.jointType} 关节暂不支持手动调节`
      return '上下限相同，无法调节'
    }
  }
})
</script>

<style scoped>
.model-page__error {
  margin-bottom: 16px;
  font-size: 12px;
}

.model-page__error > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.model-file-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 26px;
  padding: 17px 20px;
  background: radial-gradient(circle at 96% -20%, rgba(10, 60, 150, 0.08), transparent 32%), #fff;
}

.model-file-card__main {
  display: flex;
  align-items: flex-start;
  gap: 13px;
  min-width: 0;
}

.model-file-card__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 44px;
  height: 44px;
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
  border-radius: 13px;
}

.model-file-card__copy {
  min-width: 0;
}

.model-file-card__title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin: 4px 0 2px;
}

.model-file-card__title h2 {
  margin: 0;
  color: var(--rp-ink);
  font-size: 17px;
  font-weight: 750;
  letter-spacing: -0.01em;
}

.model-file-card__path {
  max-width: 680px;
  margin: 0;
  overflow: hidden;
  color: var(--rp-muted);
  font-family: var(--rp-font-mono);
  font-size: 10px;
  line-height: 1.6;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.model-file-card__status {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
  color: var(--rp-muted);
  font-size: 11px;
  line-height: 1.55;
}

.model-file-card__status.is-error {
  color: var(--rp-danger);
}

.model-file-card__stats {
  display: grid;
  flex: none;
  grid-template-columns: repeat(4, auto);
  gap: 22px;
  padding-left: 24px;
  border-left: 1px solid #edf3f6;
}

.model-file-card__stats > div {
  text-align: right;
}

.model-file-card__stats span {
  display: block;
  color: var(--rp-faint);
  font-size: 9.5px;
  font-weight: 600;
}

.model-file-card__stats strong {
  display: block;
  margin-top: 2px;
  color: var(--rp-ink);
  font-family: var(--rp-font-mono);
  font-size: 17px;
  font-weight: 700;
  white-space: nowrap;
}

.mini-spinner {
  width: 10px;
  height: 10px;
  border: 1.5px solid #c6d7f3;
  border-top-color: var(--rp-brand-600);
  border-radius: 50%;
  animation: model-spin 0.9s linear infinite;
}

.model-warnings {
  margin-top: 12px;
  padding: 10px 14px;
  color: #7d5a1b;
  font-size: 11px;
  line-height: 1.65;
  background: #fffaf0;
  border: 1px solid #f0dfbb;
  border-radius: 12px;
}

.model-warnings summary {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
  cursor: pointer;
  list-style: none;
}

.model-warnings summary::-webkit-details-marker {
  display: none;
}

.model-warnings ul {
  display: grid;
  gap: 4px;
  margin: 8px 0 0;
  padding: 0 0 0 18px;
  color: #8c6a2d;
}

.model-warnings li {
  overflow-wrap: anywhere;
}

.model-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 318px;
  gap: 16px;
  align-items: stretch;
  margin-top: 16px;
}

.viewer-card {
  min-width: 0;
  height: clamp(460px, calc(100vh - 300px), 600px);
  overflow: hidden;
  background: #03122d;
  border: 1px solid #0e2e63;
  border-radius: var(--rp-radius-lg);
  box-shadow: 0 24px 55px rgba(3, 16, 45, 0.32);
}

.viewer-host {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: radial-gradient(circle at 52% 72%, rgba(143, 176, 232, 0.16), transparent 38%),
    radial-gradient(circle at 87% 12%, rgba(10, 60, 150, 0.34), transparent 31%),
    linear-gradient(160deg, #020a1b 0%, #04132d 54%, #061d4a 100%);
}

.viewer-host::before {
  position: absolute;
  inset: 0;
  pointer-events: none;
  content: '';
  background-image: radial-gradient(rgba(255, 255, 255, 0.11) 1px, transparent 1px);
  background-size: 26px 26px;
  mask-image: radial-gradient(circle at 55% 55%, transparent 0%, #000 100%);
  opacity: 0.18;
}

.viewer-canvas {
  position: absolute;
  inset: 0;
  z-index: 1;
  width: 100%;
  height: 100%;
  display: block;
  cursor: grab;
}

.viewer-canvas:active {
  cursor: grabbing;
}

.viewer-toolbar {
  position: absolute;
  top: 12px;
  right: 12px;
  left: 12px;
  z-index: 4;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  padding: 7px 8px;
  background: rgba(3, 14, 35, 0.78);
  border: 1px solid rgba(228, 236, 250, 0.14);
  border-radius: 12px;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.18);
  backdrop-filter: blur(12px);
}

.viewer-tool {
  height: 28px;
  padding: 0 9px;
  color: #c9d9f3;
  font-size: 10.5px;
  font-weight: 600;
  background: rgba(255, 255, 255, 0.055);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 7px;
  transition: color 0.16s ease, background-color 0.16s ease, border-color 0.16s ease;
}

.viewer-tool:hover {
  color: #fff;
  background: rgba(255, 255, 255, 0.12);
  border-color: rgba(228, 236, 250, 0.28);
}

.viewer-tool.is-active {
  color: #061d4a;
  background: #c6d7f3;
  border-color: #c6d7f3;
}

.viewer-tool.is-active:hover {
  color: #061d4a;
  background: #e4ecfa;
  border-color: #e4ecfa;
}

.viewer-tool-sep {
  width: 1px;
  height: 18px;
  margin: 0 2px;
  background: rgba(255, 255, 255, 0.12);
}

.viewer-overlay {
  position: absolute;
  inset: 0;
  z-index: 3;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 32px;
  text-align: center;
  background: rgba(3, 14, 35, 0.78);
  backdrop-filter: blur(3px);
}

.viewer-overlay--loading {
  gap: 7px;
  color: #e4ecfa;
}

.viewer-overlay--loading strong {
  font-size: 13px;
  font-weight: 650;
}

.viewer-overlay--loading small {
  color: #9db4d9;
  font-size: 10.5px;
}

.viewer-spinner {
  width: 34px;
  height: 34px;
  margin-bottom: 7px;
  border: 3px solid rgba(198, 215, 243, 0.18);
  border-top-color: #c6d7f3;
  border-radius: 50%;
  animation: model-spin 1s linear infinite;
}

.viewer-overlay h3 {
  margin: 0 0 5px;
  color: #e4ecfa;
  font-size: 16px;
  font-weight: 700;
}

.viewer-overlay p {
  max-width: 460px;
  margin: 0 0 16px;
  color: #9db4d9;
  font-size: 11.5px;
  line-height: 1.8;
}

.viewer-overlay code {
  padding: 1px 5px;
  color: #c6d7f3;
  font-size: 10px;
  background: rgba(198, 215, 243, 0.09);
  border-radius: 4px;
}

.viewer-empty__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 58px;
  height: 58px;
  margin-bottom: 13px;
  color: #c6d7f3;
  background: rgba(10, 60, 150, 0.1);
  border: 1px solid rgba(198, 215, 243, 0.13);
  border-radius: 18px;
}

.viewer-empty__icon--error {
  color: #f0a3a3;
  background: rgba(239, 68, 68, 0.1);
  border-color: rgba(248, 113, 113, 0.16);
}

.viewer-empty__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}

.viewer-action {
  height: 34px;
  padding: 0 13px;
  color: #c9d9f3;
  font-size: 11.5px;
  font-weight: 600;
  background: rgba(255, 255, 255, 0.055);
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 9px;
  transition: color 0.16s ease, background-color 0.16s ease, border-color 0.16s ease;
}

.viewer-action:hover {
  color: #fff;
  background: rgba(255, 255, 255, 0.12);
  border-color: rgba(228, 236, 250, 0.3);
}

.viewer-action--primary {
  color: #082f75;
  background: #e4ecfa;
  border-color: #e4ecfa;
}

.viewer-action--primary:hover {
  color: #061d4a;
  background: #e4ecfa;
  border-color: #e4ecfa;
}

.viewer-empty__formats {
  margin-top: 16px;
  color: #7c95bc;
  font-family: var(--rp-font-mono);
  font-size: 8.5px;
  font-weight: 600;
  letter-spacing: 0.12em;
}

.viewer-hint {
  position: absolute;
  bottom: 11px;
  left: 14px;
  z-index: 2;
  pointer-events: none;
  color: #8ea6cb;
  font-size: 9.5px;
}

.viewer-selection {
  position: absolute;
  right: 14px;
  bottom: 11px;
  z-index: 2;
  max-width: 62%;
  padding: 5px 9px;
  overflow: hidden;
  color: #f4f7fd;
  font-size: 10px;
  text-overflow: ellipsis;
  white-space: nowrap;
  pointer-events: none;
  background: rgba(10, 60, 150, 0.9);
  border: 1px solid rgba(228, 236, 250, 0.2);
  border-radius: 7px;
}

.joint-panel {
  display: flex;
  flex-direction: column;
  height: clamp(460px, calc(100vh - 300px), 600px);
  min-width: 0;
  overflow: hidden;
}

.joint-panel__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 17px 17px 12px;
  border-bottom: 1px solid #edf3f6;
}

.joint-panel__title {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.joint-panel__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 34px;
  height: 34px;
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
  border-radius: 10px;
}

.joint-panel__title h3 {
  margin: 3px 0 0;
  color: var(--rp-ink);
  font-size: 14px;
  font-weight: 700;
}

.joint-panel__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  padding: 12px 14px 10px;
}

.joint-search {
  width: 100%;
}

.joint-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 9px;
}

.joint-action-buttons {
  display: flex;
  gap: 5px;
}

.joint-action-buttons :deep(.el-button) {
  margin: 0;
  padding: 0 8px;
  font-size: 10.5px;
}

.joint-actions :deep(.el-radio-button__inner) {
  height: 30px;
  padding: 7px 9px;
  line-height: 15px;
  font-size: 10.5px;
}

.joint-note {
  margin: 8px 0 9px;
  color: var(--rp-faint);
  font-size: 10px;
  line-height: 1.55;
}

.joint-list {
  flex: 1;
  min-height: 0;
  margin: 0 -4px;
  padding: 0 4px 2px;
  overflow-x: hidden;
  overflow-y: auto;
  border-top: 1px solid #edf3f6;
}

.joint-row {
  padding: 9px 5px 8px;
  border-bottom: 1px solid #eef3f6;
  border-radius: 7px;
  transition: background-color 0.16s ease, box-shadow 0.16s ease;
}

.joint-row:last-child {
  border-bottom: 0;
}

.joint-row.is-selected {
  background: #f4f7fd;
  box-shadow: inset 3px 0 0 var(--rp-brand-700);
}

.joint-row.is-disabled {
  opacity: 0.74;
}

.joint-row__head {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.joint-name {
  flex: 1;
  min-width: 0;
  padding: 0;
  overflow: hidden;
  color: var(--rp-ink);
  font-family: var(--rp-font-mono);
  font-size: 10.5px;
  font-weight: 600;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
  background: none;
  border: 0;
}

.joint-name:hover {
  color: var(--rp-brand-700);
}

.joint-type {
  flex: none;
  color: var(--rp-faint);
  font-size: 9.5px;
}

.joint-chip {
  flex: none;
  padding: 1px 5px;
  color: var(--rp-brand-700);
  font-size: 8px;
  font-weight: 600;
  background: var(--rp-brand-soft);
  border: 1px solid var(--rp-brand-200);
  border-radius: 4px;
}

.joint-row__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 78px 24px;
  gap: 7px;
  align-items: center;
  margin-top: 5px;
}

.joint-range {
  width: 100%;
  height: 18px;
  margin: 0;
  accent-color: var(--rp-brand-700);
  cursor: pointer;
}

.joint-range:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.joint-number {
  display: flex;
  align-items: center;
  height: 27px;
  padding: 0 5px 0 6px;
  background: #fff;
  border: 1px solid #d8e3eb;
  border-radius: 7px;
}

.joint-number:focus-within {
  border-color: var(--rp-brand-600);
  box-shadow: 0 0 0 2px rgba(23, 78, 166, 0.1);
}

.joint-number input {
  width: 100%;
  min-width: 0;
  padding: 0;
  color: var(--rp-ink);
  font-family: var(--rp-font-mono);
  font-size: 10px;
  text-align: right;
  background: transparent;
  border: 0;
  outline: none;
  appearance: textfield;
}

.joint-number input::-webkit-inner-spin-button,
.joint-number input::-webkit-outer-spin-button {
  margin: 0;
  appearance: none;
}

.joint-number input:disabled {
  color: #8ea1b0;
}

.joint-number span {
  flex: none;
  margin-left: 3px;
  color: var(--rp-muted);
  font-size: 9px;
}

.joint-reset {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 27px;
  padding: 0;
  color: #57788d;
  font-size: 13px;
  line-height: 1;
  background: #f4f7fd;
  border: 1px solid #dbe7ed;
  border-radius: 7px;
  transition: color 0.16s ease, border-color 0.16s ease;
}

.joint-reset:hover:not(:disabled) {
  color: var(--rp-brand-700);
  border-color: #8fb0e8;
}

.joint-reset:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.joint-limits {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  margin-top: 3px;
  color: #9aacb9;
  font-family: var(--rp-font-mono);
  font-size: 8.5px;
}

.joint-row.is-at-limit .joint-number {
  border-color: #efc892;
  background: #fffaf2;
}

.joint-follow {
  margin-top: 4px;
  color: var(--rp-muted);
  font-size: 9.5px;
  line-height: 1.5;
}

.joint-empty {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: #90a4b3;
  font-size: 11px;
  line-height: 1.7;
  text-align: center;
}

@keyframes model-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 1280px) {
  .model-layout {
    grid-template-columns: minmax(0, 1fr) 292px;
  }

  .model-file-card__stats {
    gap: 15px;
    padding-left: 18px;
  }
}

.pose-card {
  margin-top: 16px;
}

.pose-card__body {
  display: flex;
  flex-wrap: wrap;
  gap: 28px;
}

.pose-item {
  display: grid;
  gap: 4px;
}

.pose-item span {
  color: var(--rp-muted);
  font-size: 12px;
}

.pose-item strong {
  color: var(--rp-ink);
  font-family: var(--rp-font-mono);
  font-size: 20px;
  font-weight: 700;
}

@media (max-width: 1100px) {
  .model-file-card {
    align-items: flex-start;
    flex-direction: column;
    gap: 14px;
  }

  .model-file-card__stats {
    width: 100%;
    padding: 12px 0 0;
    border-top: 1px solid #edf3f6;
    border-left: 0;
  }

  .model-file-card__stats > div {
    text-align: left;
  }

  .model-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .joint-panel {
    height: 410px;
  }
}

@media (max-width: 760px) {
  .viewer-toolbar {
    top: 8px;
    right: 8px;
    left: 8px;
  }

  .viewer-card {
    height: 430px;
  }
}
</style>
