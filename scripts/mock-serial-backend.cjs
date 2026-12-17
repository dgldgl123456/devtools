/*
 * Test-only serial backend. It provides two virtual debug consoles so the
 * one-click network page can exercise auto-baud polling, serial login and the
 * same NetworkManager command handler used by the simulated USB ADB target.
 */
'use strict'

const { EventEmitter } = require('node:events')
const mockAdb = require('./mock-network-adb.cjs')

const BOARDS = {
  COM5: { host: 'rdk-x5', expectedBaud: 115200, requiresPassword: true, password: 'robo' },
  COM7: { host: 'rdk-x5m', expectedBaud: 921600, requiresPassword: true, password: '' }
}

const PORTS = [
  {
    path: 'COM5',
    friendlyName: 'Mock RDK X5 Debug Console',
    manufacturer: 'D-Robotics Mock',
    serialNumber: 'MOCK5',
    pnpId: 'USB\\VID_1A86&PID_7523',
    vendorId: '1a86',
    productId: '7523'
  },
  {
    path: 'COM7',
    friendlyName: 'Mock RDK X5 Module Debug Console',
    manufacturer: 'D-Robotics Mock',
    serialNumber: 'MOCK7',
    pnpId: 'USB\\VID_1A86&PID_7523',
    vendorId: '1a86',
    productId: '7523'
  }
]

class MockPort extends EventEmitter {
  constructor(portPath, baudRate, board) {
    super()
    this.path = portPath
    this.baudRate = baudRate
    this.board = board
    this.isOpen = false
    this.state = 'login'
    this.username = ''
    this.echo = true
  }

  prompt() {
    return `root@${this.board.host}:~# `
  }

  emitData(text) {
    this.emit('data', Buffer.from(text, 'utf8'))
  }

  open(callback) {
    this.isOpen = true
    if (callback) callback(null)
  }

  close(callback) {
    if (this.isOpen) {
      this.isOpen = false
      this.emit('close')
    }
    if (callback) callback(null)
  }

  write(data, callback) {
    if (!this.isOpen) {
      if (callback) callback(new Error('port is not open'))
      return false
    }
    setImmediate(() => {
      try {
        this.handleInput(String(data))
      } catch (error) {
        this.emit('error', error)
      }
    })
    if (callback) setImmediate(() => callback(null))
    return true
  }

  loginPrompt() {
    return `\r\n${this.board.host} login: `
  }

  enterShell() {
    this.state = 'shell'
    this.emitData(`\r\nWelcome to Ubuntu\r\n${this.prompt()}`)
  }

  handleInput(data) {
    if (this.baudRate !== this.board.expectedBaud) {
      // A wrong baud rate only produces unreadable noise.
      this.emitData('\u00ff\u00fe\u00fd??')
      return
    }
    if (this.state === 'login') {
      if (data === '\x03') {
        this.emitData(this.loginPrompt())
        return
      }
      if (/^\r+$/.test(data)) {
        this.emitData(this.loginPrompt())
        return
      }
      this.username = data.replace(/[\r\n]+$/, '')
      if (this.board.requiresPassword) {
        this.state = 'password'
        this.emitData('\r\nPassword: ')
        return
      }
      this.enterShell()
      return
    }
    if (this.state === 'password') {
      if (data === '\x03') {
        this.state = 'login'
        this.emitData(this.loginPrompt())
        return
      }
      const password = data.replace(/[\r\n]+$/, '')
      if (password === this.board.password) {
        this.enterShell()
        return
      }
      this.state = 'login'
      this.emitData(`\r\nLogin incorrect${this.loginPrompt()}`)
      return
    }
    this.handleShell(data)
  }

  parseFrame(command) {
    const begin = command.match(/printf '\\n%s\\n' '(__RPX_BEGIN_[a-f0-9]+__)'/)
    const end = command.match(/printf '\\n%s%s__\\n' '(__RPX_END_[a-f0-9]+__)' "\$__rpx_rc"/)
    const script = command.match(/__rpx_net_exec\(\) \{ ([\s\S]*?); \}; __rpx_net_exec;/)
    if (!begin || !end || !script) return null
    return { begin: begin[1], endPrefix: end[1], script: script[1] }
  }

  handleShell(data) {
    const command = data.replace(/\r$/, '')
    if (this.echo) this.emitData(`${command}\r\n`)

    if (/stty -echo/.test(command)) {
      this.echo = false
      this.emitData(this.prompt())
      return
    }
    if (/stty echo/.test(command)) this.echo = true
    if (/\bexit\b/.test(command)) {
      this.state = 'login'
      this.echo = true
      this.emitData(`\r\nlogout${this.loginPrompt()}`)
      return
    }

    const echo = command.match(/^echo\s+(\S+)$/)
    if (echo) {
      this.emitData(`${echo[1]}\r\n${this.prompt()}`)
      return
    }

    const frame = this.parseFrame(command)
    if (frame) {
      const result = mockAdb.executeShell(frame.script)
      const code = result.ok ? 0 : 1
      let output = result.stdout || ''
      if (result.stderr) output += `${output && !output.endsWith('\n') ? '\n' : ''}${result.stderr}`
      if (output && !output.endsWith('\n')) output += '\n'
      this.emitData(`\r\n${frame.begin}\r\n${output}${frame.endPrefix}${code}__\r\n${this.prompt()}`)
      return
    }
    this.emitData(this.prompt())
  }
}

function createSerialBackend() {
  return {
    async list() {
      return PORTS.map((port) => ({ ...port }))
    },
    async open(portPath, baudRate) {
      const board = BOARDS[portPath]
      if (!board) throw new Error(`cannot open ${portPath}: file not found`)
      const port = new MockPort(portPath, baudRate, board)
      await new Promise((resolve) => port.open(() => resolve()))
      return port
    }
  }
}

module.exports = { createSerialBackend, PORTS, BOARDS }
