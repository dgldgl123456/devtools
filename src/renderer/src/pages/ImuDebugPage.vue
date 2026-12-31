<template>
  <div class="page-view imu-page">
    <PageHeader
      eyebrow="IMU DEBUG"
      title="IMU 调试"
      description="通过无线 SSH 连接机器人，自动获取 IMU 配置；读数按 extrinsic_R 换算到机体前左上（x 前、y 左、z 上）。"
    />

    <RobotConnectCard
      purpose="连接机器人"
      tip="仅执行只读操作读取 IMU 配置与数据，不修改机器人文件。"
      :busy="running || starting"
      :connected="connected"
      :connect="connectRobot"
      :disconnect="disconnectRobot"
    >
      <template #fields>
        <div class="imu-config">
          <div class="imu-field">
            <span class="imu-field__label">IMU 型号</span>
            <el-select
              v-model="imuType"
              class="imu-field__control"
              placeholder="获取后自动填入"
              disabled
            >
              <el-option
                v-for="item in imuTypes"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </div>
          <div class="imu-field">
            <span class="imu-field__label">接口类型</span>
            <el-select
              v-model="interfaceType"
              class="imu-field__control"
              placeholder="获取后自动填入"
              disabled
            >
              <el-option label="串口" value="serial" />
              <el-option label="CAN" value="can" />
              <el-option label="CAN FD" value="canfd" />
            </el-select>
          </div>
          <div class="imu-field">
            <span class="imu-field__label">接口</span>
            <el-input
              v-model="interfaceName"
              class="imu-field__control"
              placeholder="获取后自动填入"
              disabled
            />
          </div>
          <div class="imu-field">
            <span class="imu-field__label">{{ baudrateLabel }}</span>
            <el-input
              v-model="baudrate"
              class="imu-field__control"
              placeholder="获取后自动填入"
              disabled
            />
          </div>
          <div class="imu-field">
            <span class="imu-field__label">节点 ID</span>
            <el-input
              v-model="imuId"
              class="imu-field__control"
              placeholder="获取后自动填入"
              disabled
            />
          </div>
          <div class="imu-field imu-field--wide">
            <div class="imu-field__head">
              <span class="imu-field__label">安装旋转 extrinsic_R（IMU → 机体）</span>
              <!-- 后续开放：编辑后写回机器人配置。现在只留入口，不实现。 -->
              <el-button size="small" disabled title="后续开放：编辑后写回机器人配置">编辑</el-button>
            </div>
            <div v-if="extrinsicR.length === 9" class="imu-matrix">
              <span v-for="(value, index) in extrinsicR" :key="index">{{ formatMatrix(value) }}</span>
            </div>
            <span v-else class="imu-matrix__empty">未配置</span>
          </div>
        </div>
        <div class="imu-actions">
          <el-button v-if="running" @click="stop">停止读取</el-button>
          <el-button
            v-else
            type="primary"
            :loading="starting"
            :disabled="!canRead"
            @click="fetchAndRead"
          >
            获取
          </el-button>
          <el-button v-if="running" :loading="diagnosing" @click="runDiagnosis">诊断</el-button>
          <span class="imu-actions__hint">{{ hint }}</span>
        </div>
      </template>
    </RobotConnectCard>

    <section class="imu-panels">
      <article v-for="panel in panels" :key="panel.key" class="rp-card imu-panel">
        <div class="rp-card__head">
          <div>
            <p class="rp-section-label">{{ panel.eyebrow }}</p>
            <h3 class="rp-card__title">{{ panel.title }}</h3>
          </div>
          <span class="rp-pill">{{ panel.unit }}</span>
        </div>
        <div class="rp-card__body imu-panel__body">
          <template v-if="sample">
            <div v-for="(name, index) in panel.axes" :key="name" class="imu-axis">
              <span class="imu-axis__name">{{ name }}</span>
              <strong class="imu-axis__value">{{ formatValue(panel.values[index]) }}</strong>
            </div>
          </template>
          <p v-else class="imu-panel__empty">暂无数据</p>
        </div>
      </article>
    </section>

    <section v-if="diagnosis" class="rp-card imu-diag">
      <div class="rp-card__head">
        <div>
          <p class="rp-section-label">DIAGNOSIS</p>
          <h3 class="rp-card__title">诊断</h3>
          <p class="rp-card__subtitle">
            每条结论都列出机器人上读到的依据，没有依据的不下结论。诊断只读，不发送任何帧。
          </p>
        </div>
        <span class="rp-pill">{{ diagnosisTime }}</span>
      </div>
      <div class="rp-card__body imu-diag__body">
        <article
          v-for="(finding, index) in diagnosis.findings"
          :key="index"
          class="imu-finding"
          :class="`is-${finding.level}`"
        >
          <strong class="imu-finding__title">{{ finding.title }}</strong>
          <ul class="imu-finding__evidence">
            <li v-for="(line, lineIndex) in finding.evidence" :key="lineIndex">{{ line }}</li>
          </ul>
          <p v-if="finding.suggestion" class="imu-finding__suggestion">
            建议：{{ finding.suggestion }}
          </p>
        </article>
      </div>
    </section>

    <p class="imu-check" :class="`is-${selfCheck.state}`">{{ selfCheck.text }}</p>

    <section class="rp-card imu-selftest">
      <div class="rp-card__head">
        <div>
          <p class="rp-section-label">SELF TEST</p>
          <h3 class="rp-card__title">坐标系自测</h3>
          <p class="rp-card__subtitle">
            点"开始"后按提示手动摆动机器人，程序根据 IMU 读数判断方向是否与当前 extrinsic_R
            一致。每步都给出实测数值作为依据。
          </p>
        </div>
        <span class="rp-pill">{{ selfTestPassed }}/{{ selfTestSteps.length }} 通过</span>
      </div>
      <div class="rp-card__body imu-selftest__body">
        <div
          v-for="step in selfTestSteps"
          :key="step.key"
          class="imu-step"
          :class="`is-${step.state}`"
        >
          <div class="imu-step__text">
            <strong>{{ step.title }}</strong>
            <p>{{ step.hint }}</p>
            <p v-if="step.verdict" class="imu-step__result">{{ step.verdict.result }}</p>
            <p v-if="step.verdict" class="imu-step__evidence">{{ step.verdict.evidence }}</p>
          </div>
          <el-button
            size="small"
            :disabled="!canSelfTest"
            :loading="step.state === 'running'"
            @click="startSelfTestStep(step.key)"
          >
            {{ step.state === 'running' ? '采集中' : step.state === 'idle' ? '开始' : '重测' }}
          </el-button>
        </div>
        <p v-if="selfTestSummary" class="imu-selftest__summary">{{ selfTestSummary }}</p>
        <p v-if="!running" class="imu-selftest__hint">先点"获取"开始读取 IMU，再做自测。</p>
      </div>
    </section>

    <section class="rp-card imu-stage">
      <div class="rp-card__head">
        <div>
          <p class="rp-section-label">3D ATTITUDE</p>
          <h3 class="rp-card__title">3D 姿态</h3>
          <p class="rp-card__subtitle">
            箭头是机体轴（红 X 前、绿 Y 左、蓝 Z 上），盒子是 IMU 的实际安装姿态。
          </p>
        </div>
        <span class="rp-pill">拖动旋转 · 滚轮缩放</span>
      </div>
      <div class="rp-card__body imu-stage__body">
        <ImuViewer v-if="sample" :quat="sample.quat" :mounting="extrinsicR" />
        <p v-else class="imu-panel__empty">暂无数据</p>
      </div>
    </section>
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import type { ImuConfigInfo, ImuDiagnosis, ImuSample, SshModelFetchRequest } from '@shared/types'
import ImuViewer from '../components/ImuViewer.vue'
import PageHeader from '../components/PageHeader.vue'
import RobotConnectCard from '../components/RobotConnectCard.vue'
import { toErrorMessage } from '../store'
import { formatClock } from '../utils/format'
import {
  evaluateSelfTestStep,
  SELF_TEST_STEPS,
  SELF_TEST_WINDOW_MS,
  summarizeSelfTest,
  type SelfTestKey,
  type SelfTestSample,
  type SelfTestState,
  type SelfTestStepDef,
  type SelfTestVerdict
} from '../utils/selfTest'

interface Panel {
  key: string
  eyebrow: string
  title: string
  unit: string
  axes: string[]
  values: number[]
}

interface SelfCheck {
  state: 'idle' | 'moving' | 'ok' | 'fail'
  text: string
}

const RAD_TO_DEG = 180 / Math.PI
const GRAVITY = 9.81
const POLL_INTERVAL_MS = 100

function eulerFromQuat(quat: number[]): [number, number, number] {
  const [w, x, y, z] = quat
  const roll = Math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y))
  const pitch = Math.asin(Math.max(-1, Math.min(1, 2 * (w * y - z * x))))
  const yaw = Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z))
  return [roll * RAD_TO_DEG, pitch * RAD_TO_DEG, yaw * RAD_TO_DEG]
}

export default defineComponent({
  name: 'ImuDebugPage',
  components: { PageHeader, RobotConnectCard, ImuViewer },
  data() {
    return {
      imuType: '',
      imuTypes: [
        { value: 'MCT7123', label: 'MCT7123' },
        { value: 'FSS', label: 'FSS（原极）' },
        { value: 'HIPNUC', label: 'HIPNUC' }
      ],
      interfaceType: '',
      interfaceName: '',
      baudrate: '',
      imuId: '',
      extrinsicR: [] as number[],
      configPath: '',
      connected: false,
      serial: '',
      robotHasImuPy: false,
      packageVersion: '',
      starting: false,
      running: false,
      polling: false,
      sample: null as ImuSample | null,
      diagnosing: false,
      diagnosis: null as ImuDiagnosis | null,
      diagnoseAt: 0,
      selfTestStates: {
        tiltForward: 'idle',
        tiltLeft: 'idle',
        pushForward: 'idle',
        pushLeft: 'idle'
      } as Record<SelfTestKey, SelfTestState>,
      selfTestResults: {} as Partial<Record<SelfTestKey, SelfTestVerdict>>,
      selfTestRun: null as { key: SelfTestKey; startedAt: number; samples: SelfTestSample[] } | null,
      timer: 0
    }
  },
  computed: {
    canRead(): boolean {
      return this.connected && this.robotHasImuPy
    },
    hint(): string {
      if (!this.connected) return '先连接机器人，再获取'
      if (!this.robotHasImuPy) return '机器人上没有找到 imu_py，无法获取'
      const version = this.packageVersion ? ` · roboparty-imu ${this.packageVersion}` : ''
      if (this.running) return `读取中 · ${this.serial}${version}`
      if (this.configPath) return `配置来自 ${this.configPath}`
      return `已连接 ${this.serial}${version}`
    },
    baudrateLabel(): string {
      if (this.interfaceType === 'can') return '波特率（仲裁域）'
      if (this.interfaceType === 'canfd') return '波特率（仲裁 / 数据）'
      return '波特率'
    },
    diagnosisTime(): string {
      return this.diagnosis ? formatClock(new Date(this.diagnosis.checkedAt)) : ''
    },
    selfTestSteps(): Array<SelfTestStepDef & { state: SelfTestState; verdict: SelfTestVerdict | null }> {
      return SELF_TEST_STEPS.map((step) => ({
        ...step,
        state: this.selfTestStates[step.key],
        verdict: this.selfTestResults[step.key] ?? null
      }))
    },
    canSelfTest(): boolean {
      return this.running && !!this.sample && !this.selfTestRun
    },
    selfTestPassed(): number {
      return SELF_TEST_STEPS.filter((step) => this.selfTestStates[step.key] === 'pass').length
    },
    selfTestSummary(): string {
      const settled = SELF_TEST_STEPS.every((step) => {
        const state = this.selfTestStates[step.key]
        return state !== 'idle' && state !== 'running'
      })
      return settled ? summarizeSelfTest(this.selfTestStates) : ''
    },
    panels(): Panel[] {
      const sample = this.sample
      return [
        {
          key: 'attitude',
          eyebrow: 'ATTITUDE',
          title: '姿态角',
          unit: '°',
          axes: ['横滚 Roll', '俯仰 Pitch', '航向 Yaw'],
          values: sample ? eulerFromQuat(sample.quat) : []
        },
        {
          key: 'gyro',
          eyebrow: 'ANGULAR RATE',
          title: '角速度',
          unit: '°/s',
          axes: ['X', 'Y', 'Z'],
          values: sample ? sample.angVel.map((value) => value * RAD_TO_DEG) : []
        },
        {
          key: 'accel',
          eyebrow: 'ACCELERATION',
          title: '加速度',
          unit: 'm/s²',
          axes: ['X', 'Y', 'Z'],
          values: sample ? sample.linAcc : []
        }
      ]
    },
    selfCheck(): SelfCheck {
      const sample = this.sample
      if (!sample) return { state: 'idle', text: '前左上自检：暂无数据' }
      if (this.extrinsicR.length !== 9) {
        return {
          state: 'fail',
          text: '前左上自检未通过：机器人没配 extrinsic_R，没有换算，数值仍是 IMU 自己的轴'
        }
      }
      const rate = Math.hypot(...sample.angVel) * RAD_TO_DEG
      if (rate > 3) {
        return { state: 'moving', text: '前左上自检：机器人运动中，站直静止后自动判断' }
      }
      const [ax, ay, az] = sample.linAcc
      const g = Math.hypot(ax, ay, az)
      if (Math.abs(g - GRAVITY) > 1.5) {
        return {
          state: 'fail',
          text: `前左上自检未通过：加速度模长 ${g.toFixed(2)} 不像重力，无法判断`
        }
      }
      const [roll, pitch] = eulerFromQuat(sample.quat)
      const level = Math.abs(ax) <= 0.25 * g && Math.abs(ay) <= 0.25 * g
      if (level && az > 0) {
        return {
          state: 'ok',
          text: `前左上自检通过：重力沿 +Z（z = ${az.toFixed(2)}），横滚 ${roll.toFixed(1)}°、俯仰 ${pitch.toFixed(1)}°`
        }
      }
      if (level && az < 0) {
        return { state: 'fail', text: '前左上自检未通过：重力沿 −Z，坐标系上下反了' }
      }
      return {
        state: 'fail',
        text: `前左上自检未通过：重力主要不在 Z 轴（x ${ax.toFixed(1)}，y ${ay.toFixed(1)}，z ${az.toFixed(1)}），机器人没站直或 extrinsic_R 不对`
      }
    }
  },
  mounted() {
    void this.restore()
  },
  beforeUnmount() {
    // The connection and the reader stay alive while the user visits other pages.
    this.clearTimer()
  },
  methods: {
    async restore(): Promise<void> {
      try {
        const snapshot = await window.toolchain.readImuSample()
        this.connected = snapshot.connected
        this.serial = snapshot.robot?.serial ?? ''
        this.robotHasImuPy = snapshot.robot?.imuPy ?? false
        this.packageVersion = snapshot.robot?.packageVersion ?? ''
        if (snapshot.config) this.applyConfig(snapshot.config)
        else this.clearConfig()
        this.sample = snapshot.sample
        if (snapshot.running) {
          this.running = true
          this.diagnoseAt = Date.now() + 3000
          this.timer = window.setInterval(() => void this.poll(), POLL_INTERVAL_MS)
        }
      } catch (error) {
        console.warn('恢复 IMU 调试状态失败', error)
      }
    },
    async connectRobot(request: SshModelFetchRequest): Promise<void> {
      const info = await window.toolchain.connectImuRobot(request)
      this.serial = info.serial
      this.robotHasImuPy = info.imuPy
      this.packageVersion = info.packageVersion
      this.connected = true
    },
    async disconnectRobot(): Promise<void> {
      this.clearTimer()
      this.running = false
      this.sample = null
      await window.toolchain.disconnectImuRobot()
      this.connected = false
      this.serial = ''
      this.robotHasImuPy = false
      this.packageVersion = ''
      this.clearConfig()
      this.diagnosis = null
      this.diagnoseAt = 0
      this.resetSelfTest()
    },
    async fetchAndRead(): Promise<void> {
      if (!this.connected) {
        this.$message.warning('请先连接机器人')
        return
      }
      this.starting = true
      try {
        const config = await window.toolchain.fetchImuConfig()
        this.applyConfig(config)
        await window.toolchain.startImuDebug(config)
        this.running = true
        this.diagnosis = null
        this.diagnoseAt = Date.now() + 3000
        this.resetSelfTest()
        this.timer = window.setInterval(() => void this.poll(), POLL_INTERVAL_MS)
        void this.poll()
      } catch (error) {
        this.$message.error(toErrorMessage(error))
        await this.syncConnection()
      } finally {
        this.starting = false
      }
    },
    stop(): void {
      this.clearTimer()
      if (!this.running) return
      this.running = false
      this.sample = null
      this.diagnoseAt = 0
      this.resetSelfTest()
      void window.toolchain.stopImuDebug()
    },
    async runDiagnosis(): Promise<void> {
      if (this.diagnosing || !this.connected) return
      this.diagnosing = true
      try {
        this.diagnosis = await window.toolchain.runImuDiagnostics()
        this.diagnoseAt = Date.now() + 30000
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      } finally {
        this.diagnosing = false
      }
    },
    startSelfTestStep(key: SelfTestKey): void {
      if (!this.canSelfTest) return
      this.selfTestStates[key] = 'running'
      this.selfTestRun = { key, startedAt: Date.now(), samples: [] }
    },
    captureSelfTestSample(sample: ImuSample | null): void {
      const run = this.selfTestRun
      if (!run || !sample) return
      run.samples.push({
        t: Date.now(),
        acc: [sample.linAcc[0], sample.linAcc[1], sample.linAcc[2]]
      })
      if (Date.now() - run.startedAt < SELF_TEST_WINDOW_MS) return
      const def = SELF_TEST_STEPS.find((step) => step.key === run.key)
      const verdict = def ? evaluateSelfTestStep(def, run.samples) : null
      this.selfTestRun = null
      if (!def || !verdict) return
      this.selfTestResults[run.key] = verdict
      this.selfTestStates[run.key] = verdict.state
    },
    resetSelfTest(): void {
      this.selfTestRun = null
      for (const step of SELF_TEST_STEPS) {
        this.selfTestStates[step.key] = 'idle'
        delete this.selfTestResults[step.key]
      }
    },
    async poll(): Promise<void> {
      if (this.polling) return
      this.polling = true
      try {
        const snapshot = await window.toolchain.readImuSample()
        this.sample = snapshot.sample
        this.captureSelfTestSample(snapshot.sample)
        if (!snapshot.connected) {
          this.clearTimer()
          this.running = false
          this.connected = false
          this.robotHasImuPy = false
          this.clearConfig()
          this.$message.warning('SSH 连接已断开')
        } else if (!snapshot.running) {
          this.clearTimer()
          this.running = false
          this.$message.info('IMU 读取已结束')
        } else if (
          !this.sample &&
          this.diagnoseAt &&
          Date.now() >= this.diagnoseAt &&
          !this.diagnosing
        ) {
          // No data for a while: find out why, on the robot, with evidence.
          void this.runDiagnosis()
        }
      } catch (error) {
        this.clearTimer()
        this.running = false
        this.sample = null
        this.$message.error(toErrorMessage(error))
      } finally {
        this.polling = false
      }
    },
    async syncConnection(): Promise<void> {
      const snapshot = await window.toolchain.readImuSample()
      if (snapshot.connected) return
      this.connected = false
      this.robotHasImuPy = false
    },
    applyConfig(config: ImuConfigInfo): void {
      this.configPath = config.configPath
      this.imuType = config.imuType
      this.interfaceType = config.interfaceType
      this.interfaceName = config.interfaceName
      this.baudrate = this.formatBaudrate(config)
      this.imuId = String(config.imuId)
      this.extrinsicR = config.extrinsicR
    },
    clearConfig(): void {
      this.configPath = ''
      this.imuType = ''
      this.interfaceType = ''
      this.interfaceName = ''
      this.baudrate = ''
      this.imuId = ''
      this.extrinsicR = []
    },
    clearTimer(): void {
      if (!this.timer) return
      window.clearInterval(this.timer)
      this.timer = 0
    },
    formatValue(value: number): string {
      if (!Number.isFinite(value)) return '—'
      const text = Math.abs(value).toFixed(2)
      return value < 0 ? `-${text}` : `+${text}`
    },
    formatMatrix(value: number): string {
      return Number.isInteger(value) ? String(value) : value.toFixed(2)
    },
    formatBaudrate(config: ImuConfigInfo): string {
      const rate = (value: number): string => {
        if (!value) return ''
        if (value % 1_000_000 === 0) return `${value / 1_000_000}M`
        if (value % 1000 === 0) return `${value / 1000}k`
        return String(value)
      }
      if (config.interfaceType === 'serial') return rate(config.baudrate)
      const arbitration = rate(config.bitrate || config.baudrate)
      const data = rate(config.dataBitrate)
      return data ? `${arbitration} / ${data}` : arbitration
    }
  }
})
</script>

<style scoped>
.imu-config {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
  margin-top: 12px;
}

.imu-field {
  display: grid;
  gap: 8px;
}

.imu-field__label {
  color: var(--rp-muted);
  font-size: 12px;
  font-weight: 600;
}

.imu-field__control {
  width: 100%;
}

.imu-field--wide {
  grid-column: 1 / -1;
}

.imu-matrix {
  display: grid;
  grid-template-columns: repeat(3, max-content);
  gap: 2px 18px;
  justify-content: start;
  color: var(--rp-ink);
  font-family: var(--rp-font-mono);
  font-size: 12.5px;
}

.imu-matrix__empty {
  color: var(--rp-faint);
  font-size: 12.5px;
}

.imu-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-top: 14px;
}

.imu-actions__hint {
  color: var(--rp-muted);
  font-size: 12px;
}

.imu-panels {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  margin-top: 16px;
}

.imu-panel__body {
  display: grid;
  gap: 10px;
}

.imu-panel__empty {
  margin: 0;
  color: var(--rp-faint);
  font-size: 13px;
}

.imu-axis {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.imu-axis__name {
  color: var(--rp-muted);
  font-size: 12.5px;
}

.imu-axis__value {
  color: var(--rp-ink);
  font-family: var(--rp-font-mono);
  font-size: 22px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.imu-check {
  margin: 12px 2px 0;
  color: var(--rp-muted);
  font-size: 12.5px;
}

.imu-check.is-ok {
  color: var(--rp-brand-700);
}

.imu-check.is-fail {
  color: var(--rp-danger);
}

.imu-diag {
  margin-top: 16px;
}

.imu-diag__body {
  display: grid;
  gap: 10px;
}

.imu-finding {
  padding: 12px 14px;
  border: 1px solid var(--rp-line);
  border-left: 4px solid var(--rp-muted);
  border-radius: 10px;
}

.imu-finding.is-error {
  border-left-color: var(--rp-danger);
}

.imu-finding.is-warning {
  border-left-color: #d9822b;
}

.imu-finding__title {
  display: block;
  color: var(--rp-ink);
  font-size: 14px;
}

.imu-finding__evidence {
  margin: 6px 0 0;
  padding-left: 18px;
  color: var(--rp-muted);
  font-family: var(--rp-font-mono);
  font-size: 12px;
  line-height: 1.7;
}

.imu-finding__suggestion {
  margin: 6px 0 0;
  color: var(--rp-ink);
  font-size: 12.5px;
}

.imu-field__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.imu-selftest {
  margin-top: 16px;
}

.imu-selftest__body {
  display: grid;
  gap: 10px;
}

.imu-step {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 14px;
  border: 1px solid var(--rp-line);
  border-left: 4px solid var(--rp-line);
  border-radius: 10px;
}

.imu-step.is-pass {
  border-left-color: var(--rp-brand-700);
}

.imu-step.is-fail {
  border-left-color: var(--rp-danger);
}

.imu-step.is-retry {
  border-left-color: #d9822b;
}

.imu-step__text {
  display: grid;
  gap: 4px;
}

.imu-step__text p {
  margin: 0;
  color: var(--rp-muted);
  font-size: 12.5px;
}

.imu-step__text .imu-step__result {
  color: var(--rp-ink);
  font-weight: 600;
}

.imu-step__text .imu-step__evidence {
  font-family: var(--rp-font-mono);
  font-size: 12px;
}

.imu-selftest__summary {
  margin: 4px 0 0;
  color: var(--rp-ink);
  font-size: 13px;
  font-weight: 600;
}

.imu-selftest__hint {
  margin: 0;
  color: var(--rp-muted);
  font-size: 12.5px;
}

.imu-stage {
  margin-top: 12px;
}

@media (max-width: 1080px) {
  .imu-panels {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
