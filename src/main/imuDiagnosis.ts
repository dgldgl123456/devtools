import type {
  ImuDiagnosisFacts,
  ImuFinding,
  ImuFrameCount,
  ImuInterfaceType
} from '../shared/types'

export interface DiagnosisInput {
  facts: ImuDiagnosisFacts
  imuType: string
  interfaceType: ImuInterfaceType
  interfaceName: string
  imuId: number
  baudrate: number
  /** Lines the robot-side driver printed to stderr while reading. */
  driverWarnings: string[]
  /** Whether this tool's own reader currently holds the interface. */
  readerActive: boolean
  /** Whether the reader is producing fresh samples right now. */
  sampleFresh: boolean
}

interface Expected {
  ids: number[]
  /** Required frame length; null when the driver accepts any length. */
  length: number | null
  maxLength: number | null
  standardOnly: boolean
  /** J1939 frames are identified by their source address, not by a fixed ID. */
  j1939: boolean
  text: string
}

export function formatId(id: number): string {
  return `0x${id.toString(16).toUpperCase().padStart(3, '0')}`
}

export function formatRate(value: number): string {
  if (!value) return ''
  if (value % 1_000_000 === 0) return `${value / 1_000_000}M`
  if (value % 1000 === 0) return `${value / 1000}k`
  return String(value)
}

export function describeFrames(frames: ImuFrameCount[]): string {
  if (!frames.length) return '无'
  return frames
    .slice(0, 6)
    .map(
      (frame) =>
        `${formatId(frame.id)}${frame.extended ? '（扩展帧）' : ''} ${frame.len} 字节 ×${frame.count}`
    )
    .join('、')
}

/**
 * Frames the driver accepts, taken from the driver sources:
 * FSS CAN FD ids node / 0x200+node with a 64-byte payload, FSS classic CAN ids
 * 0x65..0x69 and 0xC8, MCT7123 ids 0x180+imu_id..+2 with a 64-byte payload,
 * HIPNUC J1939 frames filtered by source address.
 */
export function expectedFrames(
  imuType: string,
  interfaceType: ImuInterfaceType,
  imuId: number
): Expected {
  const type = imuType.toUpperCase()
  if (type === 'FSS' && interfaceType === 'canfd') {
    const node = imuId || 0x7f
    const ids = [node, 0x200 + node]
    return {
      ids,
      length: 64,
      maxLength: null,
      standardOnly: false,
      j1939: false,
      text: `ID ${ids.map(formatId).join(' 或 ')}（imu_id ${imuId || '0，按默认 0x7F'}），64 字节`
    }
  }
  if (type === 'FSS') {
    const ids = [0x65, 0x66, 0x67, 0x68, 0x69, 0xc8]
    return {
      ids,
      length: null,
      maxLength: 8,
      standardOnly: true,
      j1939: false,
      text: `标准帧 ID ${ids.map(formatId).join('、')}，不超过 8 字节（经典 CAN 不按节点 ID 过滤）`
    }
  }
  if (type === 'MCT7123') {
    const ids = [0x180 + imuId, 0x181 + imuId, 0x182 + imuId]
    return {
      ids,
      length: 64,
      maxLength: null,
      standardOnly: false,
      j1939: false,
      text: `ID ${ids.map(formatId).join('、')}（0x180 + imu_id 起的 3 个），64 字节`
    }
  }
  if (type === 'HIPNUC') {
    return {
      ids: [],
      length: null,
      maxLength: null,
      standardOnly: false,
      j1939: true,
      text: `J1939 扩展帧${imuId ? `，源地址（节点）${imuId}` : '（imu_id 0：不按节点过滤）'}`
    }
  }
  return {
    ids: [],
    length: null,
    maxLength: null,
    standardOnly: false,
    j1939: false,
    text: '未知型号，无法给出接收条件'
  }
}

function idMatches(frame: ImuFrameCount, expected: Expected, imuType: string): boolean {
  if (expected.j1939) return frame.extended
  if (expected.standardOnly && frame.extended) return false
  const id = imuType.toUpperCase() === 'MCT7123' ? frame.id & 0x7ff : frame.id
  return expected.ids.includes(id)
}

function frameMatches(frame: ImuFrameCount, expected: Expected, imuType: string): boolean {
  if (!idMatches(frame, expected, imuType)) return false
  if (expected.length !== null && frame.len !== expected.length) return false
  if (expected.maxLength !== null && frame.len > expected.maxLength) return false
  return true
}

/** Node ID the frames on the bus would match, when it can be read off the IDs. */
function suggestNodeId(input: DiagnosisInput, frames: ImuFrameCount[]): number | null {
  const top = [...frames].sort((a, b) => b.count - a.count)[0]
  if (!top) return null
  const type = input.imuType.toUpperCase()
  if (type === 'FSS' && input.interfaceType === 'canfd') {
    if (top.id >= 1 && top.id < 0x200) return top.id
    if (top.id >= 0x200 && top.id < 0x300) return top.id - 0x200
  }
  if (type === 'MCT7123') {
    const low = top.id & 0x7ff
    if (low >= 0x180 && low <= 0x180 + 257) return low - 0x180
  }
  if (type === 'HIPNUC' && top.extended) return top.id & 0xff
  return null
}

function serialFindings(input: DiagnosisInput): ImuFinding[] {
  const { facts, driverWarnings, sampleFresh } = input
  const path = input.interfaceName
  const findings: ImuFinding[] = []
  if (facts.deviceFound === false) {
    findings.push({
      level: 'error',
      title: '串口设备不存在',
      evidence: [`机器人上找不到 ${path}`],
      suggestion: '检查设备是否上电、接线，以及驱动是否加载（ls /dev/ttyUSB*）'
    })
    return findings
  }
  if (facts.isCharDevice === false) {
    findings.push({
      level: 'error',
      title: `${path} 不是串口设备`,
      evidence: ['该路径存在，但不是字符设备'],
      suggestion: '核对 robot.yaml 里的 imu_interface'
    })
  }
  if (facts.readable === false || facts.writable === false) {
    findings.push({
      level: 'error',
      title: '没有串口的读写权限',
      evidence: [
        `当前用户对 ${path}：${facts.readable ? '可读' : '不可读'}、${facts.writable ? '可写' : '不可写'}`
      ],
      suggestion: '把用户加入 dialout 组后重新登录'
    })
  }
  if (facts.holders?.length && !input.readerActive) {
    findings.push({
      level: 'warning',
      title: '串口被其他进程占用',
      evidence: [`占用进程：${facts.holders.join('、')}`],
      suggestion: '停掉占用它的程序后再读取'
    })
  }
  const blocked = findings.some((finding) => finding.level === 'error')
  if (!blocked && !sampleFresh) {
    const evidence = [
      `${path} 存在、权限正常、没有其他进程占用`,
      `配置波特率 ${input.baudrate}`
    ]
    for (const warning of driverWarnings) evidence.push(`驱动告警：${warning}`)
    findings.push({
      level: 'error',
      title: '串口能打开，但读不到完整的 IMU 帧',
      evidence,
      suggestion: '确认波特率与 IMU 一致，并检查 TX / RX 线序'
    })
  } else if (!blocked && sampleFresh) {
    findings.push({ level: 'info', title: '数据正常', evidence: ['串口正在返回新数据'] })
  }
  return findings
}

function canFindings(input: DiagnosisInput): ImuFinding[] {
  const { facts, driverWarnings, sampleFresh } = input
  const findings: ImuFinding[] = []
  const iface = input.interfaceName
  const frames = facts.frames ?? []
  const total = frames.reduce((sum, frame) => sum + frame.count, 0)
  const seconds = facts.window ?? 1
  const rate = [formatRate(facts.bitrate ?? 0), formatRate(facts.dbitrate ?? 0)]
    .filter(Boolean)
    .join(' / ')
  const counters = `接口计数：rx_packets ${facts.rxPacketsBefore ?? 0} → ${
    facts.rxPacketsAfter ?? 0
  }，错误帧 ${facts.errorFrames ?? 0}，bus-errors ${facts.busErrors ?? 0}，re-started ${
    facts.restarted ?? 0
  }`
  const expected = expectedFrames(input.imuType, input.interfaceType, input.imuId)

  if (facts.interfaceFound === false) {
    findings.push({
      level: 'error',
      title: `CAN 接口 ${iface} 不存在`,
      evidence: [
        `机器人上没有 /sys/class/net/${iface}`,
        `机器人上的 CAN 接口：${(facts.allInterfaces ?? []).join('、') || '无'}`
      ],
      suggestion: '核对 robot.yaml 里的 imu_interface'
    })
    return findings
  }
  if (facts.listenError) {
    findings.push({
      level: 'error',
      title: `无法在 ${iface} 上监听`,
      evidence: [facts.listenError],
      suggestion: '确认接口已启动（ip link set up）'
    })
    return findings
  }
  if (facts.operstate && facts.operstate !== 'up') {
    findings.push({
      level: 'error',
      title: `接口 ${iface} 没有启动`,
      evidence: [`operstate = ${facts.operstate}`],
      suggestion: `先执行 ip link set ${iface} up`
    })
    return findings
  }
  if (input.interfaceType === 'canfd' && facts.fd === false) {
    findings.push({
      level: 'error',
      title: `接口 ${iface} 不是 CAN FD`,
      evidence: ['ip -d link 没有显示 FD 标志'],
      suggestion: '以 CAN FD 方式重新配置接口，或把配置改成经典 CAN'
    })
  }
  if (input.baudrate && facts.bitrate && input.baudrate !== facts.bitrate) {
    findings.push({
      level: 'warning',
      title: '配置的波特率和接口实际速率不一致',
      evidence: [`robot.yaml baudrate = ${input.baudrate}`, `接口实际 bitrate = ${facts.bitrate}`]
    })
  }

  if (total === 0 && (facts.errorFrames ?? 0) === 0) {
    findings.push({
      level: 'error',
      title: `${iface} 上没有收到任何帧`,
      evidence: [
        `${seconds} 秒被动抓包：0 帧`,
        counters,
        `接口状态：${facts.state || '未知'}，速率 ${rate || '未知'}`
      ],
      suggestion: `检查 IMU 的供电和接线；确认 ${iface} 的速率与 IMU 一致（当前 ${rate || '未知'}）`
    })
    const busy = (facts.others ?? []).filter((other) =>
      other.frames.some((frame) => frame.count > 0)
    )
    if (busy.length) {
      findings.push({
        level: 'error',
        title: '其他 CAN 接口上有帧',
        evidence: busy.map((other) => `${other.name}：${describeFrames(other.frames)}`),
        suggestion: '确认 IMU 接在哪个接口上，并修改 robot.yaml 的 imu_interface'
      })
    } else {
      findings.push({
        level: 'info',
        title: '其他 CAN 接口同样没有帧',
        evidence: [
          (facts.others ?? [])
            .map((other) => `${other.name} rx_packets ${other.rxPacketsBefore} → ${other.rxPacketsAfter}`)
            .join('；') || '没有其他 CAN 接口'
        ]
      })
    }
    findings.push({
      level: 'info',
      title: `节点 ID ${input.imuId} 无法核对`,
      evidence: ['总线上没有帧，无法判断 IMU 实际使用的节点 ID']
    })
    return findings
  }

  if ((facts.errorFrames ?? 0) > 0) {
    findings.push({
      level: 'error',
      title: `${iface} 在报总线错误`,
      evidence: [
        `${seconds} 秒内错误帧 ${facts.errorFrames}（${(facts.errorClasses ?? []).join('、') || '类型未知'}）`,
        counters,
        `接口速率 ${rate || '未知'}`
      ],
      suggestion: '常见原因是速率与 IMU 不一致、接线松动或缺少终端电阻'
    })
  }

  const byId = frames.filter((frame) => idMatches(frame, expected, input.imuType))
  const matched = frames.filter((frame) => frameMatches(frame, expected, input.imuType))
  const configLine = `配置 ${input.imuType} · ${input.interfaceType} · ${iface} · imu_id ${input.imuId}`

  if (total > 0 && byId.length === 0) {
    const node = suggestNodeId(input, frames)
    findings.push({
      level: 'error',
      title: '收到了帧，但节点 ID 不匹配',
      evidence: [
        `${seconds} 秒抓包：${describeFrames(frames)}`,
        configLine,
        `驱动只收：${expected.text}`
      ],
      suggestion:
        node !== null
          ? `把 robot.yaml 的 imu_id 改成 ${node}（或 0）`
          : '核对 robot.yaml 的 imu_id'
    })
  } else if (byId.length > 0 && matched.length === 0) {
    findings.push({
      level: 'error',
      title: '帧长度不对',
      evidence: [`抓包：${describeFrames(byId)}`, configLine, `驱动只收：${expected.text}`],
      suggestion: '确认 IMU 发的是对应接口类型的帧（经典 CAN 不超过 8 字节，CAN FD 是 64 字节）'
    })
  } else if (matched.length > 0 && !sampleFresh) {
    const evidence = [`匹配的帧：${describeFrames(matched)}`, configLine]
    for (const warning of driverWarnings) evidence.push(`驱动告警：${warning}`)
    if (!driverWarnings.length) evidence.push('驱动没有打印告警')
    if (driverWarnings.some((warning) => /crc/i.test(warning))) {
      findings.push({
        level: 'error',
        title: '帧被驱动丢弃：CRC 校验不通过',
        evidence,
        suggestion: '帧内容与协议不符，确认固件和驱动版本匹配'
      })
    } else {
      findings.push({
        level: 'error',
        title: '帧符合接收条件，但驱动没有给出新数据',
        evidence,
        suggestion: '查看机器人端的驱动日志'
      })
    }
  } else if (matched.length > 0 && sampleFresh) {
    findings.push({
      level: 'info',
      title: '数据正常',
      evidence: [`${seconds} 秒抓包：${describeFrames(matched)}`]
    })
  }

  if (expected.j1939 && input.imuId) {
    const sources = [...new Set(frames.filter((frame) => frame.extended).map((frame) => frame.id & 0xff))]
    const wrong = sources.filter((source) => source !== (input.imuId & 0xff))
    if (wrong.length) {
      findings.push({
        level: 'warning',
        title: '帧的源地址与 imu_id 不一致',
        evidence: [`总线上帧的源地址：${wrong.join('、')}`, `imu_id = ${input.imuId}`],
        suggestion: '驱动会丢弃带节点 ID 且不匹配的帧'
      })
    }
  }
  return findings
}

/**
 * Turns the facts read from the robot into findings. Every finding lists the
 * facts it rests on; nothing is reported that the facts do not show.
 */
export function buildFindings(input: DiagnosisInput): ImuFinding[] {
  return input.interfaceType === 'serial' ? serialFindings(input) : canFindings(input)
}
