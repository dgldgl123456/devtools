export type SelfTestKey = 'tiltForward' | 'tiltLeft' | 'pushForward' | 'pushLeft'
export type SelfTestState = 'idle' | 'running' | 'pass' | 'fail' | 'retry'

export interface SelfTestStepDef {
  key: SelfTestKey
  title: string
  hint: string
  /** Body axis the change is expected on: 0 = x (forward), 1 = y (left). */
  axis: 0 | 1
  /** Expected sign of the change in the accelerometer reading: −1 or +1. */
  sign: -1 | 1
  /** `hold`: the pose is kept until the end; `peak`: a short push that ends where it started. */
  mode: 'hold' | 'peak'
}

export interface SelfTestSample {
  /** Epoch milliseconds. */
  t: number
  /** Accelerometer reading in the robot body frame (x forward, y left, z up). */
  acc: [number, number, number]
}

export interface SelfTestVerdict {
  state: 'pass' | 'fail' | 'retry'
  result: string
  /** The numbers the verdict rests on. */
  evidence: string
}

/** Total capture time per step. */
export const SELF_TEST_WINDOW_MS = 3500
/** The first and last part of the window are averaged; the user must hold still at the start. */
export const SELF_TEST_EDGE_MS = 500
/** A change smaller than this (m/s²) is treated as "no motion detected". */
export const SELF_TEST_THRESHOLD = 1.0

const AXIS_NAMES = ['x（前）', 'y（左）']

export const SELF_TEST_STEPS: SelfTestStepDef[] = [
  {
    key: 'tiltForward',
    title: '向前倾',
    hint: '点"开始"后先别动，然后把机器人上部向前压低并保持住，直到采集结束',
    axis: 0,
    sign: -1,
    mode: 'hold'
  },
  {
    key: 'tiltLeft',
    title: '向左倾',
    hint: '点"开始"后先别动，然后把机器人左侧压低并保持住，直到采集结束',
    axis: 1,
    sign: -1,
    mode: 'hold'
  },
  {
    key: 'pushForward',
    title: '向前推',
    hint: '点"开始"后先别动，然后把机器人向前推一小段再停住，等采集结束',
    axis: 0,
    sign: 1,
    mode: 'peak'
  },
  {
    key: 'pushLeft',
    title: '向左推',
    hint: '点"开始"后先别动，然后把机器人向左推一小段再停住，等采集结束',
    axis: 1,
    sign: 1,
    mode: 'peak'
  }
]

function signed(value: number): string {
  return `${value < 0 ? '-' : '+'}${Math.abs(value).toFixed(2)}`
}

function mean(list: SelfTestSample[], axis: number): number {
  if (!list.length) return 0
  return list.reduce((sum, sample) => sum + sample.acc[axis], 0) / list.length
}

/**
 * Judges one step from the samples captured during the window. The expected
 * signs follow from the body frame: with the nose down the forward axis reads
 * less than before, with the left side down the left axis reads less, and a
 * push toward an axis first reads more on that axis.
 */
export function evaluateSelfTestStep(
  def: SelfTestStepDef,
  samples: SelfTestSample[]
): SelfTestVerdict {
  const axisName = AXIS_NAMES[def.axis]
  const span = samples.length ? samples[samples.length - 1].t - samples[0].t : 0
  if (samples.length < 5 || span < SELF_TEST_WINDOW_MS * 0.6) {
    return {
      state: 'retry',
      result: '采集到的数据不够',
      evidence: `只采到 ${samples.length} 个样本、${(span / 1000).toFixed(1)} 秒；请确认 IMU 仍在读取后重试`
    }
  }
  const first = samples[0].t
  const last = samples[samples.length - 1].t
  const baseline = mean(
    samples.filter((sample) => sample.t - first <= SELF_TEST_EDGE_MS),
    def.axis
  )

  if (def.mode === 'hold') {
    const end = mean(
      samples.filter((sample) => last - sample.t <= SELF_TEST_EDGE_MS),
      def.axis
    )
    const delta = end - baseline
    const evidence = `${axisName}：开始时 ${baseline.toFixed(2)}，结束时 ${end.toFixed(
      2
    )}，变化 ${signed(delta)} m/s²（判定阈值 ${SELF_TEST_THRESHOLD}）`
    if (Math.abs(delta) < SELF_TEST_THRESHOLD) {
      return {
        state: 'retry',
        result: '没有检测到明显动作',
        evidence: `${evidence}；请把动作幅度做大一点后重试`
      }
    }
    if (Math.sign(delta) === def.sign) return { state: 'pass', result: '方向正确', evidence }
    return {
      state: 'fail',
      result: '方向相反',
      evidence: `${evidence}；期望${def.sign < 0 ? '变负' : '变正'}`
    }
  }

  const firstHit = samples.find(
    (sample) =>
      sample.t - first > SELF_TEST_EDGE_MS &&
      Math.abs(sample.acc[def.axis] - baseline) >= SELF_TEST_THRESHOLD
  )
  const peak = samples.reduce(
    (best, sample) =>
      Math.abs(sample.acc[def.axis] - baseline) > Math.abs(best - baseline)
        ? sample.acc[def.axis]
        : best,
    baseline
  )
  const evidence = `${axisName}：开始时 ${baseline.toFixed(2)}，过程中最大偏离 ${signed(
    peak - baseline
  )} m/s²（判定阈值 ${SELF_TEST_THRESHOLD}）`
  if (!firstHit) {
    return {
      state: 'retry',
      result: '没有检测到明显动作',
      evidence: `${evidence}；请推快一点后重试`
    }
  }
  const delta = firstHit.acc[def.axis] - baseline
  if (Math.sign(delta) === def.sign) {
    return {
      state: 'pass',
      result: '方向正确',
      evidence: `${evidence}；最先出现的是${delta > 0 ? '正' : '负'}向`
    }
  }
  return {
    state: 'fail',
    result: '方向相反',
    evidence: `${evidence}；最先出现的是${delta > 0 ? '正' : '负'}向，期望${def.sign > 0 ? '正' : '负'}向`
  }
}

export function summarizeSelfTest(states: Record<SelfTestKey, SelfTestState>): string {
  if (SELF_TEST_STEPS.every((step) => states[step.key] === 'pass')) {
    return '四项都通过：前、左、上三个轴的方向都与当前 extrinsic_R 一致。'
  }
  const lines: string[] = []
  const tiltForward = states.tiltForward
  const tiltLeft = states.tiltLeft
  if (tiltForward === 'fail' && tiltLeft === 'fail') {
    lines.push('向前倾和向左倾都测到了相反方向：extrinsic_R 绕竖直轴差了 180°，把第 1、2 行取反。')
  } else if (tiltForward === 'fail') {
    lines.push('前/后方向与当前 extrinsic_R 不符。')
  } else if (tiltLeft === 'fail') {
    lines.push('左/右方向与当前 extrinsic_R 不符。')
  }
  if (
    (states.pushForward === 'fail' || states.pushLeft === 'fail') &&
    tiltForward !== 'fail' &&
    tiltLeft !== 'fail'
  ) {
    lines.push('平移加速度的方向和倾角结论不一致，请重测这两步。')
  }
  return lines.join('')
}
