/*
 * Test-only network mock. It patches child_process.execFile so the real Electron
 * main process can exercise the real USB-ADB network path without a board.
 */
'use strict'

const childProcess = require('node:child_process')
const path = require('node:path')

const MOCK_ADB_PATH = 'C:\\__roboparty_mock_adb__.exe'
const MARKERS = {
  nmcli: '__RPNET_NMCLI__',
  version: '__RPNET_VERSION__',
  running: '__RPNET_RUNNING__',
  radio: '__RPNET_RADIO__',
  devices: '__RPNET_DEVICES__',
  uid: '__RPNET_UID__',
  sudo: '__RPNET_SUDO__',
  ip: '__RPNET_IP__',
  route: '__RPNET_ROUTE__',
  ipCommand: '__RPNET_IP_COMMAND__',
  os: '__RPNET_OS__',
  host: '__RPNET_HOST__',
  end: '__RPNET_END__'
}

const state = {
  wifiSsid: null,
  lastWifiPassword: null,
  wired: false,
  noUsb: false,
  noUsbAttr: false,
  connected: null,
  commands: []
}

let originalExecFile = null
let installed = false

function fakeDevices() {
  const lines = ['List of devices attached']
  if (!state.noUsb) {
    lines.push(
      state.noUsbAttr
        ? 'MOCKUSB001\tdevice transport_id:1'
        : 'MOCKUSB001\tdevice usb:1-1 product:MockBoard model:Mock_Board transport_id:1'
    )
  }
  lines.push('127.0.0.1:5555\tdevice product:RemoteBoard model:Remote_Board transport_id:2')
  if (state.connected) {
    lines.push(`${state.connected}\tdevice product:MockBoard model:Mock_Board transport_id:3`)
  }
  lines.push('')
  return lines.join('\n')
}

function networkProbe() {
  const deviceLines = [
    `eth0:ethernet:${state.wired ? 'connected' : 'disconnected'}:${
      state.wired ? 'roboparty-ethernet-eth0' : ''
    }`,
    `wlan0:wifi:${state.wifiSsid ? 'connected' : 'disconnected'}:${state.wifiSsid || ''}`,
    'p2p-dev-wlan0:wifi:disconnected:',
    'enP4p65s0:ethernet:connected:USB-Studio'
  ]
  const ipLines = []
  const routeLines = []
  if (state.wired) {
    ipLines.push(
      '2: eth0    inet 192.168.50.20/24 brd 192.168.50.255 scope global dynamic noprefixroute eth0'
    )
    routeLines.push('default via 192.168.50.1 dev eth0 proto dhcp metric 100')
  }
  if (state.wifiSsid) {
    ipLines.push(
      '3: wlan0    inet 192.168.60.20/24 brd 192.168.60.255 scope global dynamic noprefixroute wlan0'
    )
    routeLines.push('default via 192.168.60.1 dev wlan0 proto dhcp metric 600')
  }
  ipLines.push(
    '4: enP4p65s0    inet 192.168.137.250/24 brd 192.168.137.255 scope global enP4p65s0'
  )

  return [
    MARKERS.nmcli,
    '/usr/bin/nmcli',
    MARKERS.version,
    'nmcli tool, version 1.42.4',
    MARKERS.running,
    'running',
    MARKERS.radio,
    'enabled',
    MARKERS.devices,
    ...deviceLines,
    MARKERS.uid,
    '0',
    MARKERS.sudo,
    'root',
    MARKERS.ip,
    ...ipLines,
    MARKERS.route,
    ...routeLines,
    MARKERS.ipCommand,
    '/usr/sbin/ip',
    MARKERS.os,
    'PRETTY_NAME="RoboParty Mock Linux 24.04"',
    MARKERS.host,
    'mock-board',
    MARKERS.end,
    ''
  ].join('\n')
}

function wifiList() {
  const networks = [
    { ssid: 'RoboParty-Lab', signal: 86, security: 'WPA2' },
    { ssid: 'Office-Guest', signal: 64, security: 'WPA2 WPA3' },
    { ssid: 'Open-Lab', signal: 48, security: '' },
    { ssid: 'Corp-5G', signal: 71, security: 'WPA2 802.1X' },
    { ssid: 'Legacy-WEP', signal: 32, security: 'WEP' }
  ]
  return `${networks
    .map(
      (network) =>
        `${state.wifiSsid === network.ssid ? '*' : ''}:${network.ssid}:${network.signal}:${
          network.security
        }`
    )
    .join('\n')}\n`
}

function extractShellVariable(script, name) {
  const match = script.match(new RegExp(`${name}='([^']*)'`))
  return match ? match[1] : null
}

function handleAdb(args) {
  if (args[0] === 'devices') {
    return { ok: true, stdout: fakeDevices(), stderr: '' }
  }

  if (args[0] === 'connect') {
    const address = String(args[1] || '')
    state.connected = address || null
    return { ok: true, stdout: `connected to ${address}\n`, stderr: '' }
  }

  if (args[0] === 'disconnect') {
    const address = String(args[1] || '')
    if (!address || state.connected === address) state.connected = null
    return { ok: true, stdout: `disconnected ${address}\n`, stderr: '' }
  }

  if (args[0] === '-s' && args[2] === 'shell') {
    const script = args[3] || ''
    if (script.includes('getprop ro.product.model')) {
      return {
        ok: true,
        stdout: 'D-Robotics RDK X5 V1.0\nd-robotics-rdk-x5-v1-0\n',
        stderr: ''
      }
    }
    if (script.includes(MARKERS.nmcli)) {
      return { ok: true, stdout: networkProbe(), stderr: '' }
    }
    if (script.includes('device wifi list')) {
      return { ok: true, stdout: wifiList(), stderr: '' }
    }
    if (script.includes('device wifi connect')) {
      const ssid = extractShellVariable(script, 'SSID')
      const password = extractShellVariable(script, 'PW')
      if (!ssid) {
        return {
          ok: false,
          stdout: '',
          stderr: "Error: No network with SSID '' found.\n"
        }
      }
      state.wifiSsid = ssid
      state.lastWifiPassword = password
      return {
        ok: true,
        stdout: "Device 'wlan0' successfully activated with 'mock-uuid'.\n",
        stderr: ''
      }
    }
    if (
      script.includes('roboparty-ethernet-eth0') &&
      (script.includes('connection modify') ||
        script.includes('connection add') ||
        script.includes('connection up'))
    ) {
      state.wired = true
      return {
        ok: true,
        stdout:
          'Connection successfully activated (D-Bus active path: /org/freedesktop/NetworkManager/ActiveConnection/mock)\n',
        stderr: ''
      }
    }
    if (script.includes('ip -4 -o addr show dev')) {
      if (script.includes("'eth0'") && !state.wired) {
        return { ok: true, stdout: '', stderr: '' }
      }
      if (script.includes("'wlan0'") && !state.wifiSsid) {
        return { ok: true, stdout: '', stderr: '' }
      }
      const lines = []
      if (script.includes("'eth0'") && state.wired) {
        lines.push(
          '2: eth0    inet 192.168.50.20/24 scope global dynamic noprefixroute eth0'
        )
      }
      if (script.includes("'wlan0'") && state.wifiSsid) {
        lines.push(
          '3: wlan0    inet 192.168.60.20/24 scope global dynamic noprefixroute wlan0'
        )
      }
      return { ok: true, stdout: `${lines.join('\n')}\n`, stderr: '' }
    }
  }

  return { ok: true, stdout: '', stderr: '' }
}

function install() {
  if (installed) return
  originalExecFile = childProcess.execFile
  state.wifiSsid = null
  state.lastWifiPassword = null
  state.wired = false
  state.noUsb = false
  state.commands = []
  childProcess.execFile = function patchedExecFile(file, args, options, callback) {
    const cb = typeof options === 'function' ? options : callback
    const fileBase = path.basename(String(file)).toLowerCase()
    if (typeof cb !== 'function') {
      return originalExecFile.apply(this, arguments)
    }
    if (
      fileBase === 'where.exe' &&
      Array.isArray(args) &&
      String(args[0]).toLowerCase() === 'adb'
    ) {
      process.nextTick(() => cb(null, `${MOCK_ADB_PATH}\r\n`, ''))
      return
    }
    if (fileBase === path.basename(MOCK_ADB_PATH).toLowerCase()) {
      state.commands.push(args.join(' '))
      const result = handleAdb(args)
      process.nextTick(() => {
        if (result.ok) {
          cb(null, result.stdout, result.stderr)
        } else {
          const error = new Error(result.stderr || 'mock adb command failed')
          error.code = 1
          cb(error, result.stdout, result.stderr)
        }
      })
      return
    }
    return originalExecFile.apply(this, arguments)
  }
  installed = true
}

function restore() {
  if (!installed) return
  childProcess.execFile = originalExecFile
  installed = false
}

function getState() {
  return {
    wifiSsid: state.wifiSsid,
    lastWifiPassword: state.lastWifiPassword,
    wired: state.wired,
    noUsb: state.noUsb,
    commandCount: state.commands.length
  }
}

function setNoUsbDevices(value) {
  state.noUsb = Boolean(value)
}

function setNoUsbAttribute(value) {
  state.noUsbAttr = Boolean(value)
}

function resetState() {
  state.wifiSsid = null
  state.lastWifiPassword = null
  state.wired = false
  state.noUsb = false
  state.noUsbAttr = false
  state.connected = null
  state.commands = []
}

/**
 * Shared by the simulated serial console so both channels run the same
 * NetworkManager command handler and board state.
 */
function executeShell(script) {
  return handleAdb(['-s', 'MOCKUSB001', 'shell', String(script)])
}

module.exports = {
  install,
  restore,
  getState,
  setNoUsbDevices,
  setNoUsbAttribute,
  resetState,
  executeShell
}
