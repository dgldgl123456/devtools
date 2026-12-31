import type { Client as SshClient, ClientChannel } from 'ssh2'
import type {
  ImuConfigInfo,
  ImuDebugSnapshot,
  ImuDiagnosis,
  ImuDiagnosisFacts,
  ImuInterfaceType,
  ImuRobotInfo,
  ImuSample,
  RobotAttitude,
  RobotJointState,
  RobotPoseSnapshot,
  SshModelFetchRequest
} from '../shared/types'
import { normalizeSshAddress } from '../shared/wireless'
import { buildFindings } from './imuDiagnosis'
import { appendLog } from './logger'
import { openSshConnection } from './robotModel'

/** Interface types each board-side driver accepts (see roboparty_imu). */
const MODEL_INTERFACE_TYPES: Record<string, ImuInterfaceType[]> = {
  MCT7123: ['serial', 'canfd'],
  FSS: ['serial', 'can', 'canfd'],
  HIPNUC: ['serial', 'can', 'canfd']
}
const SUPPORTED_IMU_TYPES = Object.keys(MODEL_INTERFACE_TYPES)
const INTERFACE_TYPES = ['serial', 'can', 'canfd']
const INTERFACE_LABELS: Record<ImuInterfaceType, string> = {
  serial: '串口',
  can: 'CAN',
  canfd: 'CAN FD'
}
const ROBOT_INTERFACE = /^(\/[A-Za-z0-9_./-]+|[A-Za-z0-9][A-Za-z0-9_.-]*)$/
const PROBE_TIMEOUT_MS = 10_000
const READY_TIMEOUT_MS = 20_000
const DIAGNOSTIC_WINDOW_S = 1
const DIAGNOSTIC_TIMEOUT_MS = 15_000
const SAMPLE_POLL_MS = 50
const STALE_AFTER_MS = 1000
const PYTHON_COMMAND = 'PATH=/usr/sbin:/usr/bin:/sbin:/bin:$PATH python3 -u -'
const IMU_PY_PROBE = "PATH=/usr/sbin:/usr/bin:/sbin:/bin:$PATH python3 -c 'import imu_py'"
const PACKAGE_PROBE = "dpkg-query -W -f='${Version}' roboparty-imu 2>/dev/null"
const JOINT_STATES_FIRST_MESSAGE_MS = 8000
const READ_JOINTS_POLL_MS = 2000
/** Passive subscription to the robot's `/joint_states` topic; nothing is sent to the robot. */
const JOINT_STATES_STREAM_COMMAND =
  "bash -c 'source /opt/ros/*/setup.bash >/dev/null 2>&1; source /opt/roboparty/setup.bash >/dev/null 2>&1; exec ros2 topic echo /joint_states --full-length --qos-reliability best_effort'"
/**
 * Asks the inference node for one read-only joint snapshot. It only reads the
 * motors' cached position, speed and current; it does not enable or command them.
 */
const READ_JOINTS_COMMAND =
  "bash -c 'source /opt/ros/*/setup.bash >/dev/null 2>&1; source /opt/roboparty/setup.bash >/dev/null 2>&1; exec timeout 6 ros2 service call /read_joints std_srvs/srv/Trigger \"{}\"'"

/**
 * Runs on the robot. It prints the IMU settings from the robot config that
 * rp-server uses, plus the IMU mounting rotation, as one JSON line. Only reads;
 * nothing on the robot is changed.
 */
const CONFIG_SCRIPT = String.raw`
import json
import re
import subprocess

path = None
for name in ('/etc/default/rp-server', '/etc/rp-server/rp-server.env'):
    try:
        with open(name) as handle:
            for line in handle:
                line = line.strip()
                if line.startswith('RP_ROBOT_CONFIG='):
                    path = line.split('=', 1)[1].strip().strip('"').strip("'")
    except OSError:
        pass
path = path or '/opt/roboparty/share/roboparty_inference/robots/rpo/robot.yaml'

try:
    with open(path) as handle:
        text = handle.read()
except OSError as error:
    print(json.dumps({'error': '无法读取机器人配置 %s：%s' % (path, error)}))
else:
    section = None
    values = {}
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith('#'):
            continue
        if len(raw) - len(raw.lstrip()) == 0:
            section = line.split(':', 1)[0] if ':' in line else None
            continue
        if section == 'imu' and ':' in line:
            key, value = line.split(':', 1)
            values[key.strip()] = value.strip().strip('"').strip("'")

    # extrinsic_R is a 3x3 rotation written as a flow list that may span lines.
    extrinsic = []
    match = re.search(r'extrinsic_R\s*:\s*\[([^\]]*)\]', text, re.S)
    if match:
        try:
            extrinsic = [float(item) for item in re.split(r'[,\s]+', match.group(1).strip()) if item]
        except ValueError:
            extrinsic = []

    # CAN / CAN FD: read the bit rates the interface is actually running at.
    bitrate = 0
    data_bitrate = 0
    interface_type = values.get('imu_interface_type') or values.get('interface_type') or ''
    interface = values.get('imu_interface') or values.get('interface') or ''
    if interface_type in ('can', 'canfd') and re.match(r'^[A-Za-z0-9_.-]+$', interface):
        try:
            link = subprocess.run(
                ['ip', '-d', 'link', 'show', interface],
                capture_output=True, text=True, timeout=3,
            ).stdout
        except Exception:
            link = ''
        found = re.search(r'\bbitrate\s+(\d+)', link)
        if found:
            bitrate = int(found.group(1))
        found = re.search(r'\bdbitrate\s+(\d+)', link)
        if found:
            data_bitrate = int(found.group(1))
    print(json.dumps({
        'configPath': path,
        'imu': values,
        'extrinsicR': extrinsic,
        'bitrate': bitrate,
        'dataBitrate': data_bitrate,
    }))
`

/**
 * Runs on the robot. It opens the IMU through the board-side `imu_py` module
 * with the settings taken from the robot config and prints one JSON line per
 * poll. Only reads; nothing on the robot is changed.
 */
const READER_SCRIPT = String.raw`
import json
import os
import sys
import time

PARAMS = json.loads(__PARAMS__)

SITE_DIRS = (
    '/opt/roboparty/lib/python3.12/site-packages',
    '/opt/roboparty/lib/python3/dist-packages',
    '/opt/roboparty/lib/python3/vendor-packages',
)


def emit(payload):
    sys.stdout.write(json.dumps(payload) + '\n')
    sys.stdout.flush()


def main():
    for directory in SITE_DIRS:
        if os.path.isdir(directory) and directory not in sys.path:
            sys.path.insert(0, directory)
    import imu_py

    imu = imu_py.IMUDriver.create_imu(
        imu_id=PARAMS['imuId'],
        interface_type=PARAMS['interfaceType'],
        interface=PARAMS['interface'],
        imu_type=PARAMS['imuType'],
        baudrate=PARAMS['baudrate'],
    )
    emit({'event': 'ready'})

    previous = None
    while True:
        current = (list(imu.get_quat()), list(imu.get_ang_vel()), list(imu.get_lin_acc()))
        emit({
            'event': 'sample',
            'quat': current[0],
            'angVel': current[1],
            'linAcc': current[2],
            'fresh': previous is not None and current != previous,
        })
        previous = current
        time.sleep(PARAMS['interval'])


try:
    sys.exit(main())
except Exception as error:
    emit({'event': 'error', 'message': str(error) or type(error).__name__})
    sys.exit(1)
`

/**
 * Runs on the robot. Prints one JSON line of facts about the configured
 * interface: state and counters from sysfs / `ip`, and a short passive listen
 * (receive-only CAN sockets, nothing is sent) that counts frames per ID and
 * length. Nothing here is inferred.
 */
const DIAGNOSTIC_SCRIPT = String.raw`
import json
import os
import re
import select
import socket
import stat
import struct
import subprocess
import sys
import time

params = json.loads(__PARAMS__)
itype = params.get('interfaceType', '')
iface = params.get('interfaceName', '')
window = float(params.get('window', 1.0))
out = {'interfaceType': itype, 'interfaceName': iface, 'window': window}


def read_text(path):
    try:
        with open(path) as handle:
            return handle.read().strip()
    except Exception:
        return ''


def stat_int(base, name):
    try:
        return int(read_text(base + '/statistics/' + name) or 0)
    except Exception:
        return 0


if itype == 'serial':
    out['deviceFound'] = os.path.exists(iface)
    out['isCharDevice'] = out['deviceFound'] and stat.S_ISCHR(os.stat(iface).st_mode)
    out['readable'] = os.access(iface, os.R_OK)
    out['writable'] = os.access(iface, os.W_OK)
    holders = []
    try:
        result = subprocess.run(['fuser', iface], capture_output=True, text=True, timeout=3)
        holders = [item for item in re.split(r'\s+', (result.stdout + ' ' + result.stderr).strip()) if item]
    except Exception:
        pass
    out['holders'] = holders
    print(json.dumps(out))
    sys.exit(0)


def can_interfaces():
    try:
        return sorted(name for name in os.listdir('/sys/class/net') if name.startswith('can'))
    except Exception:
        return []


base = '/sys/class/net/' + iface
out['allInterfaces'] = can_interfaces()
out['interfaceFound'] = os.path.isdir(base)
if not out['interfaceFound']:
    print(json.dumps(out))
    sys.exit(0)

out['operstate'] = read_text(base + '/operstate')
link = ''
try:
    link = subprocess.run(
        ['ip', '-d', '-s', 'link', 'show', iface],
        capture_output=True, text=True, timeout=3,
    ).stdout
except Exception:
    pass
header = re.search(r'can\s+(<[^>]*>)?\s*state\s+(\S+)', link)
out['fd'] = bool(header and header.group(1) and 'FD' in header.group(1))
out['state'] = header.group(2) if header else ''


def number(pattern):
    found = re.search(pattern, link)
    return int(found.group(1)) if found else 0


out['bitrate'] = number(r'\bbitrate\s+(\d+)')
out['dbitrate'] = number(r'\bdbitrate\s+(\d+)')
counters = re.search(
    r're-started bus-errors arbit-lost error-warn error-pass bus-off\s*\n\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)',
    link,
)
if counters:
    values = [int(item) for item in counters.groups()]
    out['restarted'] = values[0]
    out['busErrors'] = values[1]
out['rxErrors'] = stat_int(base, 'rx_errors')
out['rxDropped'] = stat_int(base, 'rx_dropped')

names = [iface] + [name for name in out['allInterfaces'] if name != iface][:7]
before = {name: stat_int('/sys/class/net/' + name, 'rx_packets') for name in names}
socks = {}
listen_error = {}
for name in names:
    if read_text('/sys/class/net/%s/operstate' % name) != 'up':
        continue
    try:
        sock = socket.socket(socket.AF_CAN, socket.SOCK_RAW, socket.CAN_RAW)
        try:
            sock.setsockopt(101, 4, 1)  # SOL_CAN_RAW, CAN_RAW_RECV_ONLY
        except Exception:
            pass
        sock.bind((name,))
        sock.setblocking(False)
        socks[sock] = name
    except Exception as error:
        listen_error[name] = str(error)

frames = {name: {} for name in names}
errors = {name: 0 for name in names}
classes = {name: set() for name in names}
ERROR_BITS = (
    (0x0001, '发送超时'), (0x0002, '仲裁丢失'), (0x0004, '控制器'), (0x0008, '协议'),
    (0x0010, '收发器'), (0x0020, '无应答'), (0x0040, '总线关闭'), (0x0080, '错误计数'),
    (0x0100, '重启'),
)
deadline = time.time() + window
while socks and time.time() < deadline:
    ready, _, _ = select.select(list(socks.keys()), [], [], max(0.02, min(0.2, deadline - time.time())))
    for sock in ready:
        name = socks[sock]
        while True:
            try:
                data = sock.recv(72)
            except BlockingIOError:
                break
            except Exception:
                break
            if len(data) < 8:
                continue
            can_id, length = struct.unpack('=IB', data[:5])
            if can_id & 0x20000000:
                errors[name] += 1
                if len(data) >= 10:
                    bits = data[8] | (data[9] << 8)
                    for bit, label in ERROR_BITS:
                        if bits & bit:
                            classes[name].add(label)
                continue
            if can_id & 0x40000000:
                continue
            key = (can_id & 0x1FFFFFFF, bool(can_id & 0x80000000), length)
            frames[name][key] = frames[name].get(key, 0) + 1
for sock in socks:
    try:
        sock.close()
    except Exception:
        pass
after = {name: stat_int('/sys/class/net/' + name, 'rx_packets') for name in names}


def frame_list(name):
    items = sorted(frames[name].items(), key=lambda item: -item[1])[:12]
    return [{'id': key[0], 'extended': key[1], 'len': key[2], 'count': count} for key, count in items]


out['rxPacketsBefore'] = before.get(iface, 0)
out['rxPacketsAfter'] = after.get(iface, 0)
out['frames'] = frame_list(iface)
out['errorFrames'] = errors.get(iface, 0)
out['errorClasses'] = sorted(classes.get(iface, []))
out['listenError'] = listen_error.get(iface)
out['others'] = [
    {
        'name': name,
        'operstate': read_text('/sys/class/net/%s/operstate' % name),
        'rxPacketsBefore': before[name],
        'rxPacketsAfter': after[name],
        'frames': frame_list(name),
        'errorFrames': errors[name],
        'listenError': listen_error.get(name),
    }
    for name in names if name != iface
]
print(json.dumps(out))
`

interface ImuConnection {
  client: SshClient
  serial: string
  info: ImuRobotInfo
}

interface ImuSession {
  client: SshClient
  stream: ClientChannel
  serial: string
  sample: ImuSample | null
  updatedAt: number
  /** Driver lines printed to stderr, newest last. */
  warnings: string[]
}

interface ReaderParams {
  imuType: string
  interfaceType: ImuInterfaceType
  interfaceName: string
  baudrate: number
  imuId: number
}

interface PoseSession {
  client: SshClient
  serial: string
  streams: ClientChannel[]
  joints: RobotJointState[]
  jointsUpdatedAt: number
  jointError: string | null
  attitude: RobotAttitude | null
  imuError: string | null
  firstMessageTimer: NodeJS.Timeout | null
  pollTimer: NodeJS.Timeout | null
  reading: boolean
  pollFailures: number
}

let robot: ImuConnection | null = null
let session: ImuSession | null = null
let config: ImuConfigInfo | null = null
let poseSession: PoseSession | null = null

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error ?? '未知错误')
}

function positiveNumber(value: unknown): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
}

/** Turn the board-side driver's English errors into something the page can show. */
function robotErrorMessage(raw: string, params: ReaderParams): string {
  const { imuType, interfaceName } = params
  if (/IMU type not supported/i.test(raw)) {
    const note = imuType === 'FSS' ? '（FSS 从 1.4.3 开始提供）' : ''
    return `机器人上的 imu_py 不支持 ${imuType}，需要安装包含该型号驱动的 roboparty-imu${note}`
  }
  if (/Failed to (open serial port|get serial attributes|set serial attributes)/i.test(raw)) {
    return `无法打开串口 ${interfaceName}，请确认设备存在且未被其他程序占用`
  }
  if (/Unable to detect CAN interface|Failed to bind socket to network interface/i.test(raw)) {
    return `无法打开 CAN 接口 ${interfaceName}，请确认接口存在且已启动`
  }
  if (/CAN FD interface not found|Failed to bind CAN FD interface/i.test(raw)) {
    return `无法打开 CAN FD 接口 ${interfaceName}，请确认接口存在且已启动`
  }
  return raw
}

/** Check the settings the board-side driver will be opened with. */
function validateReaderParams(input: {
  imuType: unknown
  interfaceType: unknown
  interfaceName: unknown
  baudrate: unknown
  imuId: unknown
}): ReaderParams {
  const imuType = String(input.imuType ?? '')
    .trim()
    .toUpperCase()
  const allowed = MODEL_INTERFACE_TYPES[imuType]
  if (!allowed) {
    throw new Error(
      imuType
        ? `不支持的 IMU 型号 ${imuType}（支持 ${SUPPORTED_IMU_TYPES.join(' / ')}）`
        : '没有 imu_type'
    )
  }
  const interfaceType = String(input.interfaceType ?? '').trim()
  if (!INTERFACE_TYPES.includes(interfaceType)) throw new Error('IMU 接口类型无效')
  if (!allowed.includes(interfaceType as ImuInterfaceType)) {
    const supported = allowed.map((item) => INTERFACE_LABELS[item]).join(' / ')
    throw new Error(
      `${imuType} 驱动只支持 ${supported}，当前是 ${INTERFACE_LABELS[interfaceType as ImuInterfaceType]}`
    )
  }
  const interfaceName = String(input.interfaceName ?? '').trim()
  if (!ROBOT_INTERFACE.test(interfaceName)) throw new Error('IMU 接口无效')
  const baudrate = Number(input.baudrate ?? 0)
  if (!Number.isInteger(baudrate) || baudrate < 0) throw new Error('波特率不是非负整数')
  // FSS falls back to its default baud rate when none is configured.
  if (interfaceType === 'serial' && baudrate === 0 && imuType !== 'FSS') {
    throw new Error('串口方式需要波特率')
  }
  const imuId = Number(input.imuId ?? 0)
  if (!Number.isInteger(imuId) || imuId < 0 || imuId > 255) {
    throw new Error('imu_id 不是 0~255 的整数')
  }
  return { imuType, interfaceType: interfaceType as ImuInterfaceType, interfaceName, baudrate, imuId }
}

function parseSample(data: Record<string, unknown>): ImuSample | null {
  const vector = (value: unknown, size: number): number[] | null => {
    if (!Array.isArray(value) || value.length !== size) return null
    const numbers = value.map((item) => Number(item))
    return numbers.every((item) => Number.isFinite(item)) ? numbers : null
  }
  const quat = vector(data.quat, 4)
  const angVel = vector(data.angVel, 3)
  const linAcc = vector(data.linAcc, 3)
  if (!quat || !angVel || !linAcc) return null
  return {
    quat: quat as ImuSample['quat'],
    angVel: angVel as ImuSample['angVel'],
    linAcc: linAcc as ImuSample['linAcc']
  }
}

/** Incrementally parses `ros2 topic echo` YAML and calls back once per message (`---`). */
function createEchoParser(
  onMessage: (lists: Record<string, string[]>) => void
): (chunk: string) => void {
  const clean = (item: string): string => item.trim().replace(/^['"]|['"]$/g, '')
  let buffer = ''
  let lists: Record<string, string[]> = {}
  let key: string | null = null
  let flow = false
  const push = (name: string, text: string): void => {
    lists[name] = (lists[name] ?? []).concat(text.split(',').map(clean).filter(Boolean))
  }
  return (chunk: string): void => {
    buffer += chunk
    let index = buffer.indexOf('\n')
    while (index >= 0) {
      const line = buffer.slice(0, index).replace(/\r$/, '').trim()
      buffer = buffer.slice(index + 1)
      index = buffer.indexOf('\n')
      if (line === '---') {
        onMessage(lists)
        lists = {}
        key = null
        flow = false
        continue
      }
      const match = /^(name|position|velocity|effort):\s*(.*)$/.exec(line)
      if (match) {
        const [, name, rest] = match
        lists[name] = []
        key = name
        flow = false
        if (rest.startsWith('[')) {
          const closed = rest.indexOf(']')
          if (closed >= 0) {
            push(name, rest.slice(1, closed))
            key = null
          } else {
            push(name, rest.slice(1))
            flow = true
          }
        }
        continue
      }
      if (!key) continue
      if (flow) {
        const closed = line.indexOf(']')
        if (closed >= 0) {
          push(key, line.slice(0, closed))
          key = null
          flow = false
        } else {
          push(key, line)
        }
        continue
      }
      if (line.startsWith('- ')) push(key, line.slice(2))
      else key = null
    }
  }
}

function toJoints(lists: Record<string, string[]>): RobotJointState[] {
  const names = lists.name ?? []
  const positions = lists.position ?? []
  if (!names.length || !positions.length) return []
  const number = (value: string | undefined): number => {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : 0
  }
  return names.map((name, index) => ({
    name,
    position: number(positions[index]),
    velocity: number(lists.velocity?.[index]),
    effort: number(lists.effort?.[index])
  }))
}

/** Unit quaternion as w, x, y, z from a row-major 3x3 rotation matrix. */
function quatFromMatrix(m: number[]): [number, number, number, number] {
  const [m00, m01, m02, m10, m11, m12, m20, m21, m22] = m
  const trace = m00 + m11 + m22
  let w: number
  let x: number
  let y: number
  let z: number
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1)
    w = 0.25 / s
    x = (m21 - m12) * s
    y = (m02 - m20) * s
    z = (m10 - m01) * s
  } else if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22)
    w = (m21 - m12) / s
    x = 0.25 * s
    y = (m01 + m10) / s
    z = (m02 + m20) / s
  } else if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22)
    w = (m02 - m20) / s
    x = (m01 + m10) / s
    y = 0.25 * s
    z = (m12 + m21) / s
  } else {
    const s = 2 * Math.sqrt(1 + m22 - m00 - m11)
    w = (m10 - m01) / s
    x = (m02 + m20) / s
    y = (m12 + m21) / s
    z = 0.25 * s
  }
  const norm = Math.hypot(w, x, y, z) || 1
  return [w / norm, x / norm, y / norm, z / norm]
}

/**
 * Rotate a reading from the IMU axes into the robot body frame with the
 * mounting matrix (IMU → body), the same way the robot software does:
 * v_body = R · v_imu and q_body = q_imu · conj(q_R).
 */
function toBodyFrame(sample: ImuSample, mounting: number[]): ImuSample {
  if (mounting.length !== 9) return sample
  const [r00, r01, r02, r10, r11, r12, r20, r21, r22] = mounting
  const rotate = (v: number[]): [number, number, number] => [
    r00 * v[0] + r01 * v[1] + r02 * v[2],
    r10 * v[0] + r11 * v[1] + r12 * v[2],
    r20 * v[0] + r21 * v[1] + r22 * v[2]
  ]
  const [w, x, y, z] = sample.quat
  const [qw, qx, qy, qz] = quatFromMatrix(mounting)
  const rw = qw
  const rx = -qx
  const ry = -qy
  const rz = -qz
  return {
    quat: [
      w * rw - x * rx - y * ry - z * rz,
      w * rx + x * rw + y * rz - z * ry,
      w * ry - x * rz + y * rw + z * rx,
      w * rz + x * ry - y * rx + z * rw
    ],
    angVel: rotate(sample.angVel),
    linAcc: rotate(sample.linAcc)
  }
}

/** Roll, pitch, yaw in degrees from a quaternion (w, x, y, z). */
function eulerFromQuat(quat: number[]): [number, number, number] {
  const [w, x, y, z] = quat
  const roll = Math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y))
  const pitch = Math.asin(Math.max(-1, Math.min(1, 2 * (w * y - z * x))))
  const yaw = Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z))
  const toDegrees = 180 / Math.PI
  return [roll * toDegrees, pitch * toDegrees, yaw * toDegrees]
}

function execOnce(
  client: SshClient,
  command: string,
  timeoutMs: number,
  input?: string
): Promise<{ code: number | null; stdout: string }> {
  return new Promise((resolve, reject) => {
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      reject(new Error('SSH 命令执行超时'))
    }, timeoutMs)
    client.exec(command, (error, stream) => {
      if (error) {
        clearTimeout(timer)
        if (!settled) {
          settled = true
          reject(error)
        }
        return
      }
      let stdout = ''
      stream.on('data', (chunk: Buffer) => {
        stdout = (stdout + chunk.toString('utf8')).slice(-16384)
      })
      stream.stderr.on('data', () => undefined)
      stream.on('close', (code: number | null) => {
        clearTimeout(timer)
        if (settled) return
        settled = true
        resolve({ code, stdout })
      })
      stream.end(input)
    })
  })
}

function dropConnection(connection: ImuConnection): void {
  if (robot !== connection) return
  robot = null
  config = null
  if (session?.client === connection.client) session = null
}

function requireConnection(): ImuConnection {
  if (!robot) throw new Error('请先连接机器人')
  return robot
}

/**
 * Open the SSH connection to the robot and keep it for later reads. Also checks
 * whether the board-side `imu_py` module is importable. Only reads.
 */
export async function connectImuRobot(input: SshModelFetchRequest): Promise<ImuRobotInfo> {
  if (!input || typeof input !== 'object') throw new Error('SSH 连接参数无效')
  const username = String(input.username ?? '').trim()
  const password = String(input.password ?? '')
  if (!username) throw new Error('请输入 SSH 用户名')
  if (!password) throw new Error('请输入 SSH 密码')
  const address = normalizeSshAddress(input.address)
  if (!address) {
    throw new Error('IP 地址格式无效，请输入 IP 或“IP:端口”，例如 192.168.1.20 或 192.168.1.20:22。')
  }
  const split = address.lastIndexOf(':')
  const host = address.slice(0, split)
  const port = Number(address.slice(split + 1))
  const serial = `${username}@${address}`

  await disconnectImuRobot()
  const client = await openSshConnection(host, port, username, password)
  const connection: ImuConnection = {
    client,
    serial,
    info: { serial, imuPy: false, packageVersion: '' }
  }
  robot = connection
  client.on('close', () => dropConnection(connection))
  client.on('error', () => dropConnection(connection))

  let imuPy = false
  let packageVersion = ''
  try {
    const probe = await execOnce(client, IMU_PY_PROBE, PROBE_TIMEOUT_MS)
    imuPy = probe.code === 0
    const version = await execOnce(client, PACKAGE_PROBE, PROBE_TIMEOUT_MS)
    packageVersion = version.code === 0 ? version.stdout.trim() : ''
  } catch (error) {
    await disconnectImuRobot()
    throw error
  }

  await appendLog({
    level: 'info',
    scope: 'imu',
    message: 'IMU 调试已连接机器人',
    detail: `${serial} · imu_py ${imuPy ? '可用' : '不可用'}${
      packageVersion ? ` · roboparty-imu ${packageVersion}` : ''
    }`
  })
  connection.info = { serial, imuPy, packageVersion }
  return connection.info
}

/** Read the IMU settings from the robot config over the given connection. */
async function readImuConfig(client: SshClient): Promise<ImuConfigInfo> {
  const result = await execOnce(client, PYTHON_COMMAND, PROBE_TIMEOUT_MS, CONFIG_SCRIPT)
  const line = result.stdout
    .split('\n')
    .map((item) => item.trim())
    .filter(Boolean)
    .pop()
  if (!line) throw new Error('机器人没有返回 IMU 配置，请确认机器人上有 python3')
  const data = JSON.parse(line) as {
    configPath?: string
    imu?: Record<string, string>
    extrinsicR?: unknown
    bitrate?: unknown
    dataBitrate?: unknown
    error?: string
  }
  if (data.error) throw new Error(data.error)

  const configPath = String(data.configPath ?? '')
  const imu = data.imu ?? {}
  const interfaceType = String(imu.imu_interface_type ?? imu.interface_type ?? '').trim()
  const interfaceName = String(imu.imu_interface ?? imu.interface ?? '').trim()
  if (!interfaceType || !interfaceName) {
    throw new Error(`机器人配置 ${configPath} 的 imu 段没有接口信息（imu_interface_type / imu_interface）`)
  }
  let params: ReaderParams
  try {
    params = validateReaderParams({
      imuType: imu.imu_type,
      interfaceType,
      interfaceName,
      baudrate: imu.baudrate,
      imuId: imu.imu_id
    })
  } catch (error) {
    throw new Error(`机器人配置 ${configPath}：${errorMessage(error)}`)
  }
  const { imuType, imuId } = params
  const extrinsicR = (Array.isArray(data.extrinsicR) ? data.extrinsicR : [])
    .map((item) => Number(item))
    .filter((item) => Number.isFinite(item))
  const bitrate = positiveNumber(data.bitrate)
  const dataBitrate = positiveNumber(data.dataBitrate)
  const info: ImuConfigInfo = {
    configPath,
    ...params,
    extrinsicR: extrinsicR.length === 9 ? extrinsicR : [],
    bitrate,
    dataBitrate
  }

  await appendLog({
    level: 'info',
    scope: 'imu',
    message: `已获取机器人 IMU 配置：${imuType}`,
    detail: `${configPath} · ${interfaceType} ${interfaceName} · imu_id ${imuId} · extrinsic_R ${
      info.extrinsicR.length === 9 ? '已读取' : '未配置'
    }${bitrate ? ` · 波特率 ${bitrate}${dataBitrate ? `/${dataBitrate}` : ''}` : ''}`
  })
  return info
}

/** Read the IMU settings from the robot config over the open connection. */
export async function fetchImuConfig(): Promise<ImuConfigInfo> {
  config = await readImuConfig(requireConnection().client)
  return config
}

/**
 * Start reading the IMU over the open connection with the settings taken from
 * the robot config. Resolves once the reader is running; samples are then
 * collected in the background and served by readImuSample().
 */
export async function startImuDebug(input: ImuConfigInfo): Promise<void> {
  if (!input || typeof input !== 'object') throw new Error('IMU 读取参数无效')
  const params = validateReaderParams(input)
  const { imuType, interfaceType, interfaceName, baudrate, imuId } = params

  const { client, serial } = requireConnection()
  await stopImuDebug()

  const extrinsicR = (Array.isArray(input.extrinsicR) ? input.extrinsicR : [])
    .map((item) => Number(item))
    .filter((item) => Number.isFinite(item))
  const info: ImuConfigInfo = {
    configPath: String(input.configPath ?? ''),
    ...params,
    extrinsicR: extrinsicR.length === 9 ? extrinsicR : [],
    bitrate: positiveNumber(input.bitrate),
    dataBitrate: positiveNumber(input.dataBitrate)
  }
  config = info
  const mounting = info.extrinsicR

  try {
    await new Promise<void>((resolve, reject) => {
      client.exec(PYTHON_COMMAND, (error, stream) => {
        if (error) {
          reject(error)
          return
        }
        const current: ImuSession = {
          client,
          stream,
          serial,
          sample: null,
          updatedAt: 0,
          warnings: []
        }
        session = current
        let settled = false
        let stderr = ''
        let buffer = ''
        let timer: NodeJS.Timeout | null = null

        const finish = (): void => {
          settled = true
          if (timer) clearTimeout(timer)
        }
        const fail = (reason: unknown): void => {
          if (settled) return
          finish()
          reject(new Error(errorMessage(reason)))
        }
        const end = (): void => {
          if (session === current) session = null
        }

        timer = setTimeout(() => {
          fail(new Error('机器人端 20 秒内没有响应，请确认 IMU 接口可用'))
        }, READY_TIMEOUT_MS)

        stream.stderr.on('data', (chunk: Buffer) => {
          const text = chunk.toString('utf8')
          stderr = (stderr + text).slice(-4000)
          for (const raw of text.split('\n')) {
            // The driver colours its log lines; drop the escape codes.
            const line = raw.replace(/\u001b\[[0-9;]*m/g, '').trim()
            if (!line || current.warnings.includes(line)) continue
            current.warnings.push(line)
            if (current.warnings.length > 12) current.warnings.shift()
          }
        })
        stream.on('data', (chunk: Buffer) => {
          buffer += chunk.toString('utf8')
          let index = buffer.indexOf('\n')
          while (index >= 0) {
            const line = buffer.slice(0, index).trim()
            buffer = buffer.slice(index + 1)
            index = buffer.indexOf('\n')
            if (!line) continue
            let data: Record<string, unknown>
            try {
              data = JSON.parse(line) as Record<string, unknown>
            } catch {
              continue
            }
            if (data.event === 'ready') {
              if (settled) return
              finish()
              resolve()
            } else if (data.event === 'error') {
              fail(new Error(robotErrorMessage(String(data.message ?? '机器人端读取失败'), params)))
            } else if (data.event === 'sample') {
              const sample = parseSample(data)
              if (sample && data.fresh === true) {
                current.sample = toBodyFrame(sample, mounting)
                current.updatedAt = Date.now()
              }
            }
          }
        })
        stream.on('close', (code: number | null) => {
          end()
          const detail = `退出码 ${code ?? '未知'}${stderr.trim() ? `：${stderr.trim().slice(-300)}` : ''}`
          if (settled) {
            void appendLog({ level: 'warn', scope: 'imu', message: 'IMU 读取连接已断开', detail })
            return
          }
          fail(new Error(`机器人端读取进程已退出（${detail}）`))
        })
        stream.on('error', (streamError: Error) => {
          end()
          fail(streamError)
        })

        const scriptParams = JSON.stringify({
          imuType,
          interfaceType,
          interface: interfaceName,
          baudrate,
          imuId,
          interval: SAMPLE_POLL_MS / 1000
        })
        stream.end(READER_SCRIPT.replace('__PARAMS__', JSON.stringify(scriptParams)))
      })
    })
    await appendLog({
      level: 'success',
      scope: 'imu',
      message: `IMU 读取已启动：${imuType}`,
      detail: `${serial} · ${interfaceType} ${interfaceName}${
        interfaceType === 'serial' ? ` @ ${baudrate}` : ''
      } · 节点 ID ${imuId} · ${mounting.length === 9 ? '已换算到机体前左上' : '未换算（没有 extrinsic_R）'}`
    })
  } catch (error) {
    if (session?.client === client) await stopImuDebug()
    throw error
  }
}

/** Latest sample while the reader is running; null when no frame is arriving. */
export function readImuSample(): ImuDebugSnapshot {
  const connected = robot !== null
  const base = { connected, robot: robot?.info ?? null, config }
  if (!session) return { ...base, running: false, sample: null, warnings: [] }
  const fresh = session.sample !== null && Date.now() - session.updatedAt <= STALE_AFTER_MS
  return {
    ...base,
    running: true,
    sample: fresh ? session.sample : null,
    warnings: session.warnings
  }
}

/**
 * Collects facts about the configured IMU interface on the robot and turns them
 * into findings, each with the evidence it rests on. Read-only: sysfs, `ip`,
 * `fuser` and a passive listen; no frame is sent and no robot state changes.
 */
export async function runImuDiagnostics(): Promise<ImuDiagnosis> {
  const { client, serial } = requireConnection()
  const info = config ?? (await readImuConfig(client))
  const params = {
    interfaceType: info.interfaceType,
    interfaceName: info.interfaceName,
    window: DIAGNOSTIC_WINDOW_S
  }
  const result = await execOnce(
    client,
    PYTHON_COMMAND,
    DIAGNOSTIC_TIMEOUT_MS,
    DIAGNOSTIC_SCRIPT.replace('__PARAMS__', JSON.stringify(JSON.stringify(params)))
  )
  const line = result.stdout
    .split('\n')
    .map((item) => item.trim())
    .filter(Boolean)
    .pop()
  if (!line) throw new Error('机器人没有返回诊断结果')
  let facts: ImuDiagnosisFacts
  try {
    facts = JSON.parse(line) as ImuDiagnosisFacts
  } catch {
    throw new Error('机器人返回的诊断结果无法解析')
  }
  const driverWarnings = session?.warnings ?? []
  const findings = buildFindings({
    facts,
    imuType: info.imuType,
    interfaceType: info.interfaceType,
    interfaceName: info.interfaceName,
    imuId: info.imuId,
    baudrate: info.baudrate,
    driverWarnings,
    readerActive: session !== null,
    sampleFresh: readImuSample().sample !== null
  })
  const errors = findings.filter((finding) => finding.level === 'error')
  await appendLog({
    level: errors.length ? 'warn' : 'info',
    scope: 'imu',
    message: `IMU 诊断：${errors.length ? errors.map((finding) => finding.title).join('；') : '未发现错误'}`,
    detail: serial
  })
  return { checkedAt: Date.now(), findings, driverWarnings, facts }
}

/** Stop the reader; the SSH connection stays open. */
export async function stopImuDebug(): Promise<void> {
  const current = session
  if (!current) return
  session = null
  try {
    current.stream.close()
  } catch {
    // 通道可能已经关闭
  }
  await appendLog({ level: 'info', scope: 'imu', message: 'IMU 读取已停止', detail: current.serial })
}

/** Stop the reader and close the SSH connection. */
export async function disconnectImuRobot(): Promise<void> {
  await stopImuDebug()
  const current = robot
  if (!current) return
  robot = null
  config = null
  current.client.end()
  await appendLog({ level: 'info', scope: 'imu', message: 'IMU 调试已断开机器人', detail: current.serial })
}

function dropPoseSession(current: PoseSession): void {
  if (poseSession !== current) return
  poseSession = null
  if (current.firstMessageTimer) clearTimeout(current.firstMessageTimer)
  if (current.pollTimer) clearInterval(current.pollTimer)
}

/**
 * The topic is silent while inference is idle. Then ask the node for one
 * snapshot through `/read_joints`, which makes it publish a single message.
 */
async function pollReadJoints(current: PoseSession): Promise<void> {
  if (poseSession !== current || current.reading || current.pollFailures >= 2) return
  if (current.jointsUpdatedAt && Date.now() - current.jointsUpdatedAt < READ_JOINTS_POLL_MS) return
  current.reading = true
  try {
    const result = await execOnce(current.client, READ_JOINTS_COMMAND, 8000)
    const text = result.stdout
    if (/success:\s*true/i.test(text)) {
      current.pollFailures = 0
      return
    }
    current.pollFailures += 1
    if (current.pollFailures < 2 || current.jointsUpdatedAt) return
    let reason = `退出码 ${result.code ?? '未知'}`
    if (/not initialized/i.test(text)) reason = '电机还没初始化'
    else if (/waiting for service|not available/i.test(text) || result.code === 124) {
      reason = '机器人上没有 /read_joints 服务：推理节点没在运行'
    } else if (text.trim()) reason = text.trim().slice(-120)
    current.jointError = `读不到关节角：${reason}`
  } catch {
    // 下一次轮询再试
  } finally {
    current.reading = false
  }
}

/**
 * Start following the robot's pose over a dedicated SSH connection: joint angles
 * from the `/joint_states` topic the inference node publishes while it runs, and
 * body attitude from the IMU. Passive only: no service is called and no command
 * reaches the motors.
 */
export async function startPoseStream(input: SshModelFetchRequest): Promise<void> {
  if (!input || typeof input !== 'object') throw new Error('SSH 连接参数无效')
  const username = String(input.username ?? '').trim()
  const password = String(input.password ?? '')
  if (!username) throw new Error('请输入 SSH 用户名')
  if (!password) throw new Error('请输入 SSH 密码')
  const address = normalizeSshAddress(input.address)
  if (!address) {
    throw new Error('IP 地址格式无效，请输入 IP 或“IP:端口”，例如 192.168.1.20 或 192.168.1.20:22。')
  }
  const split = address.lastIndexOf(':')
  const serial = `${username}@${address}`

  await stopPoseStream()
  const client = await openSshConnection(
    address.slice(0, split),
    Number(address.slice(split + 1)),
    username,
    password
  )
  const current: PoseSession = {
    client,
    serial,
    streams: [],
    joints: [],
    jointsUpdatedAt: 0,
    jointError: null,
    attitude: null,
    imuError: null,
    firstMessageTimer: null,
    pollTimer: null,
    reading: false,
    pollFailures: 0
  }
  poseSession = current
  client.on('close', () => dropPoseSession(current))
  client.on('error', () => dropPoseSession(current))

  try {
    await new Promise<void>((resolve, reject) => {
      client.exec(JOINT_STATES_STREAM_COMMAND, (error, stream) => {
        if (error) {
          reject(error)
          return
        }
        current.streams.push(stream)
        let stderr = ''
        const parse = createEchoParser((lists) => {
          const joints = toJoints(lists)
          if (!joints.length) return
          current.joints = joints
          current.jointsUpdatedAt = Date.now()
          current.jointError = null
          if (current.firstMessageTimer) {
            clearTimeout(current.firstMessageTimer)
            current.firstMessageTimer = null
          }
        })
        current.firstMessageTimer = setTimeout(() => {
          current.firstMessageTimer = null
          if (!current.jointsUpdatedAt && current.pollFailures < 2) {
            current.jointError =
              '8 秒内没有读到关节角：推理节点要在运行，并且已经初始化过电机'
          }
        }, JOINT_STATES_FIRST_MESSAGE_MS)
        stream.stderr.on('data', (chunk: Buffer) => {
          stderr = (stderr + chunk.toString('utf8')).slice(-2000)
        })
        stream.on('data', (chunk: Buffer) => parse(chunk.toString('utf8')))
        stream.on('close', (code: number | null) => {
          if (poseSession !== current || current.jointsUpdatedAt) return
          current.jointError =
            code === 127
              ? '机器人上没有找到 ros2'
              : `读取 /joint_states 的进程已退出（退出码 ${code ?? '未知'}）${
                  stderr.trim() ? `：${stderr.trim().slice(-200)}` : ''
                }`
        })
        stream.on('error', () => undefined)
        resolve()
      })
    })
  } catch (error) {
    await stopPoseStream()
    throw error
  }
  current.pollTimer = setInterval(() => void pollReadJoints(current), READ_JOINTS_POLL_MS)

  // Body attitude from the IMU; a failure here does not stop the joint stream.
  try {
    const info = await readImuConfig(client)
    const params: ReaderParams = {
      imuType: info.imuType,
      interfaceType: info.interfaceType,
      interfaceName: info.interfaceName,
      baudrate: info.baudrate,
      imuId: info.imuId
    }
    await new Promise<void>((resolve, reject) => {
      client.exec(PYTHON_COMMAND, (error, stream) => {
        if (error) {
          reject(error)
          return
        }
        current.streams.push(stream)
        let buffer = ''
        let stderr = ''
        stream.stderr.on('data', (chunk: Buffer) => {
          stderr = (stderr + chunk.toString('utf8')).slice(-2000)
        })
        stream.on('data', (chunk: Buffer) => {
          buffer += chunk.toString('utf8')
          let index = buffer.indexOf('\n')
          while (index >= 0) {
            const line = buffer.slice(0, index).trim()
            buffer = buffer.slice(index + 1)
            index = buffer.indexOf('\n')
            if (!line) continue
            let data: Record<string, unknown>
            try {
              data = JSON.parse(line) as Record<string, unknown>
            } catch {
              continue
            }
            if (data.event === 'error') {
              current.imuError = robotErrorMessage(String(data.message ?? '机器人端读取失败'), params)
              continue
            }
            const sample = data.event === 'sample' ? parseSample(data) : null
            if (!sample || data.fresh !== true) continue
            const [roll, pitch, yaw] = eulerFromQuat(toBodyFrame(sample, info.extrinsicR).quat)
            current.attitude = { roll, pitch, yaw }
            current.imuError = null
          }
        })
        stream.on('close', (code: number | null) => {
          if (poseSession !== current || current.attitude) return
          current.imuError = `IMU 读取进程已退出（退出码 ${code ?? '未知'}）${
            stderr.trim() ? `：${stderr.trim().slice(-200)}` : ''
          }`
        })
        stream.on('error', () => undefined)
        const scriptParams = JSON.stringify({
          imuType: params.imuType,
          interfaceType: params.interfaceType,
          interface: params.interfaceName,
          baudrate: params.baudrate,
          imuId: params.imuId,
          interval: SAMPLE_POLL_MS / 1000
        })
        stream.end(READER_SCRIPT.replace('__PARAMS__', JSON.stringify(scriptParams)))
        resolve()
      })
    })
  } catch (error) {
    current.imuError = errorMessage(error)
  }

  await appendLog({ level: 'info', scope: 'imu', message: '已开始实时跟随姿态', detail: serial })
}

/** Latest pose while the stream is running. */
export function readRobotPose(): RobotPoseSnapshot {
  const current = poseSession
  if (!current) {
    return { running: false, joints: [], attitude: null, jointError: null, imuError: null }
  }
  return {
    running: true,
    joints: current.joints,
    attitude: current.attitude,
    jointError: current.jointError,
    imuError: current.imuError
  }
}

export async function stopPoseStream(): Promise<void> {
  const current = poseSession
  if (!current) return
  poseSession = null
  if (current.firstMessageTimer) clearTimeout(current.firstMessageTimer)
  if (current.pollTimer) clearInterval(current.pollTimer)
  for (const stream of current.streams) {
    try {
      stream.close()
    } catch {
      // 通道可能已经关闭
    }
  }
  current.client.end()
  await appendLog({ level: 'info', scope: 'imu', message: '已停止实时跟随姿态', detail: current.serial })
}
