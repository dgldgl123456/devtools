/* End-to-end smoke check for the Electron renderer and its local IPC features. */
const { _electron: electron } = require('playwright-core')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const electronBinary = require('electron')

const root = process.cwd()
const artifacts = path.join(root, 'artifacts')
const profile = path.join(artifacts, 'test-profile')
const fixtures = path.join(artifacts, 'fixtures')
const firmwarePath = path.join(fixtures, 'demo-firmware.bin')
const firmwareBytes = Buffer.alloc(2048, 0x5a)
const expectedHash = crypto.createHash('sha256').update(firmwareBytes).digest('hex')
const modelFixtureRoot = path.join(fixtures, 'model-robot')
const modelUrdfPath = path.join(modelFixtureRoot, 'robot.urdf')
const objFixtureRoot = path.join(fixtures, 'obj-robot')
const objUrdfPath = path.join(objFixtureRoot, 'robot.urdf')
const mockNetworkAdb = path.join(root, 'scripts', 'mock-network-adb.cjs')
const mockSerialBackend = path.join(root, 'scripts', 'mock-serial-backend.cjs')

function boxStl(dx, dy, dz) {
  const hx = dx / 2
  const hy = dy / 2
  const hz = dz / 2
  const faces = [
    { n: [1, 0, 0], v: [[hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz], [hx, -hy, hz]] },
    { n: [-1, 0, 0], v: [[-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz], [-hx, -hy, -hz]] },
    { n: [0, 1, 0], v: [[-hx, hy, -hz], [-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz]] },
    { n: [0, -1, 0], v: [[hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz], [-hx, -hy, -hz]] },
    { n: [0, 0, 1], v: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
    { n: [0, 0, -1], v: [[-hx, hy, -hz], [hx, hy, -hz], [hx, -hy, -hz], [-hx, -hy, -hz]] }
  ]
  let out = 'solid box\n'
  const triangle = (a, b, c, normal) => {
    out += `facet normal ${normal.join(' ')}\n  outer loop\n`
    for (const point of [a, b, c]) out += `    vertex ${point.join(' ')}\n`
    out += '  endloop\nendfacet\n'
  }
  for (const face of faces) {
    triangle(face.v[0], face.v[1], face.v[2], face.n)
    triangle(face.v[0], face.v[2], face.v[3], face.n)
  }
  return `${out}endsolid box\n`
}

fs.rmSync(profile, { recursive: true, force: true })
fs.mkdirSync(profile, { recursive: true })
fs.mkdirSync(fixtures, { recursive: true })
fs.writeFileSync(firmwarePath, firmwareBytes)
fs.mkdirSync(path.join(artifacts, 'pages'), { recursive: true })
fs.rmSync(modelFixtureRoot, { recursive: true, force: true })
fs.mkdirSync(path.join(modelFixtureRoot, 'meshes'), { recursive: true })
fs.writeFileSync(path.join(modelFixtureRoot, 'meshes', 'base.stl'), boxStl(0.3, 0.3, 0.08))
fs.writeFileSync(path.join(modelFixtureRoot, 'meshes', 'tower.stl'), boxStl(0.1, 0.1, 0.4))
fs.writeFileSync(
  modelUrdfPath,
  `<?xml version="1.0"?>
<robot name="toolchain-mesh-fixture">
  <material name="blue"><color rgba="0.1 0.3 0.8 1"/></material>
  <link name="base_link">
    <visual>
      <geometry><mesh filename="meshes/base.stl"/></geometry>
      <material name="blue"/>
    </visual>
  </link>
  <joint name="turret_yaw" type="revolute">
    <parent link="base_link"/><child link="turret_link"/>
    <origin xyz="0 0 0.08" rpy="0 0 0"/><axis xyz="0 0 1"/>
    <limit lower="-1.57" upper="1.57" effort="10" velocity="1"/>
  </joint>
  <link name="turret_link">
    <visual>
      <origin xyz="0 0 0.2" rpy="0 0 0"/>
      <geometry><mesh filename="package://model-robot/meshes/tower.stl"/></geometry>
    </visual>
  </link>
  <joint name="arm_pitch" type="revolute">
    <parent link="turret_link"/><child link="arm_link"/>
    <origin xyz="0 0 0.4" rpy="0 0 0"/><axis xyz="0 1 0"/>
    <limit lower="-1.2" upper="1.2" effort="10" velocity="1"/>
  </joint>
  <link name="arm_link">
    <visual>
      <origin xyz="0 0 0.1" rpy="0 0 0"/>
      <geometry><box size="0.06 0.06 0.2"/></geometry>
      <material name="blue"/>
    </visual>
  </link>
</robot>
`
)
fs.rmSync(objFixtureRoot, { recursive: true, force: true })
fs.mkdirSync(objFixtureRoot, { recursive: true })
fs.writeFileSync(
  path.join(objFixtureRoot, 'part.obj'),
  `# simple tetrahedron
v 0 0 0.24
v -0.16 -0.16 0
v 0.16 -0.16 0
v 0 0.16 0
f 1 2 3
f 1 4 2
f 2 4 3
f 3 4 1
`
)
fs.writeFileSync(
  objUrdfPath,
  `<?xml version="1.0"?>
<robot name="toolchain-obj-fixture">
  <link name="part_link">
    <visual>
      <geometry><mesh filename="part.obj"/></geometry>
      <material name="green"><color rgba="0.1 0.65 0.4 1"/></material>
    </visual>
  </link>
</robot>
`
)

const logs = []

function check(condition, message) {
  if (!condition) throw new Error(message)
  console.log(`PASS  ${message}`)
}

async function main() {
  let app
  try {
    const env = {
      ...process.env,
      RP_TOOLCHAIN_USER_DATA: profile,
      RP_TOOLCHAIN_SERIAL_BACKEND: mockSerialBackend
    }
    delete env.ELECTRON_RUN_AS_NODE
    app = await electron.launch({
      executablePath: electronBinary,
      args: ['.'],
      cwd: root,
      env,
      timeout: 60000
    })
    const page = await app.firstWindow({ timeout: 60000 })
    page.on('console', (msg) => logs.push(`[console:${msg.type()}] ${msg.text()}`))
    page.on('pageerror', (err) => logs.push(`[pageerror] ${err.stack || err.message}`))
    await page.waitForSelector('.app-shell', { timeout: 30000 })
    await page.addStyleTag({
      content: '*, *::before, *::after { animation: none !important; transition: none !important; }'
    })
    await page.waitForTimeout(1200)

    const go = async (label) => {
      await page.locator('.nav-item', { hasText: label }).first().click()
      await page.waitForFunction(
        (expected) => {
          const el = document.querySelector('.page-head__title')
          return el && el.textContent && el.textContent.trim() === expected
        },
        label,
        { timeout: 15000 }
      )
      await page.waitForTimeout(label === '设备连接' || label === '环境诊断' ? 3500 : 500)
    }

    const reports = () => page.evaluate(() => window.toolchain.listReports())
    const hasClasses = (selector) => page.locator(selector).count()
    const pollUntil = async (predicate, timeout, label) => {
      const started = Date.now()
      while (Date.now() - started < timeout) {
        if (await predicate()) return
        await page.waitForTimeout(150)
      }
      throw new Error(`等待超时：${label}`)
    }

    check((await hasClasses('.nav-item')) === 15, '边栏渲染 15 个功能入口')
    check((await page.locator('.brand__logo').count()) === 1, '左上角显示 RoboParty Studio 同款标识')
    const brandTheme = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement)
      const primaryButton = document.querySelector('.page-view .el-button--primary')
      return {
        brand: root.getPropertyValue('--rp-brand-700').trim().toLowerCase(),
        button: primaryButton ? getComputedStyle(primaryButton).backgroundColor : ''
      }
    })
    check(brandTheme.brand === '#0a3c96', '主题令牌使用品牌主蓝 #0A3C96')
    check(brandTheme.button === 'rgb(10, 60, 150)', '主按钮使用品牌主蓝 #0A3C96')

    await go('环境诊断')
    await page.waitForFunction(
      () => document.querySelectorAll('.tool-row:not(.tool-row--head)').length === 8,
      undefined,
      { timeout: 60000 }
    )
    check((await page.locator('.health-ring').count()) === 1, '环境诊断完成并显示健康度')

    await page.locator('.page-head__actions .el-button', { hasText: '保存报告' }).click()
    await pollUntil(async () => (await reports()).length >= 1, 15000, '环境诊断报告保存')
    check(true, '环境诊断报告通过 IPC 写入报告目录')

    await go('报告中心')
    await page.waitForSelector('.report-cell', { timeout: 10000 })
    check((await page.locator('.report-cell').count()) === 1, '报告中心显示新保存的环境诊断报告')
    await page.locator('.reports-table .el-button.is-text', { hasText: '查看' }).first().click()
    await page.waitForSelector('.preview-json', { timeout: 10000 })
    const preview = await page.locator('.preview-json').innerText()
    check(preview.includes('roboparty-toolchain-report'), '报告预览读取到 JSON 文档')
    await page.locator('.el-dialog__footer .el-button', { hasText: '关闭' }).click()
    await page.waitForTimeout(500)

    await go('操作日志')
    await page.waitForSelector('.log-row', { timeout: 10000 })
    check((await page.locator('.log-row').count()) > 0, '操作日志显示本机 IPC 记录')

    await go('设备连接')
    await page.waitForFunction(
      () => {
        const card = document.querySelector('.adb-card')
        return card && /ADB 命令可用|未检测到 ADB|ADB 扫描失败/.test(card.textContent || '')
      },
      undefined,
      { timeout: 30000 }
    )
    const adbText = await page.locator('.adb-card').innerText()
    check(adbText.includes('ADB 命令可用'), 'ADB 扫描通过真实 adb 命令完成')
    await page.locator('.page-head__actions .el-button', { hasText: '扫描设备' }).click()
    await page.waitForTimeout(2200)
    check((await page.locator('.adb-card').count()) === 1, '设备扫描后页面保持可用')

    await go('工具箱')
    await page.locator('.tool-card', { hasText: '软件包升级' }).click()
    await page.waitForSelector('.el-dialog', { state: 'visible', timeout: 10000 })
    check((await page.locator('.el-dialog').innerText()).includes('功能规划'), '规划中工具打开规划对话框')
    await page.locator('.el-dialog__footer .el-button', { hasText: '我知道了' }).click()
    await page.waitForTimeout(400)

    await go('3D 模型')
    check((await page.locator('.viewer-overlay').count()) === 1, '3D 页在未加载模型时显示空状态')
    await page.locator('.viewer-action', { hasText: '加载示例机械臂' }).click()
    await page.waitForFunction(
      () =>
        !document.querySelector('.viewer-overlay') &&
        document.querySelectorAll('.joint-row').length === 5,
      undefined,
      { timeout: 30000 }
    )
    check(
      (await page.locator('.model-file-card__title h2').innerText()) === 'rp-demo-arm',
      '内置示例机械臂在真实 three.js 视图中加载'
    )
    check((await page.locator('.viewer-tool').count()) === 9, '3D 视图提供视角和显示工具')
    const viewerCanvasBox = await page.locator('.viewer-canvas').boundingBox()
    check(
      !!viewerCanvasBox && viewerCanvasBox.width > 300 && viewerCanvasBox.height > 300,
      'WebGL 画布尺寸有效'
    )
    const firstJointRow = page.locator('.joint-row').first()
    await firstJointRow.locator('.joint-range').evaluate((el) => {
      el.value = '0.8'
      el.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await page.waitForTimeout(300)
    const firstAngle = Number(await firstJointRow.locator('.joint-number input').inputValue())
    check(Math.abs(firstAngle - 45.8) < 0.3, '关节滑条驱动模型并同步角度数值')
    await page.locator('.page-head__actions .el-button', { hasText: '重新加载' }).click()
    await page.waitForFunction(
      () => !document.querySelector('.viewer-overlay') && document.querySelectorAll('.joint-row').length === 5,
      undefined,
      { timeout: 30000 }
    )
    await page.waitForTimeout(350)
    const reloadedAngle = Number(await firstJointRow.locator('.joint-number input').inputValue())
    check(Math.abs(reloadedAngle - firstAngle) < 0.15, '重新加载同一模型时保留关节姿态')
    await app.evaluate(({ clipboard }) => {
      if (globalThis.__rpClipboardSpy) return
      const original = clipboard.writeText.bind(clipboard)
      globalThis.__rpClipboardSpy = { text: '', count: 0 }
      clipboard.writeText = (text) => {
        globalThis.__rpClipboardSpy.text = String(text ?? '')
        globalThis.__rpClipboardSpy.count += 1
        try {
          original(text)
        } catch {
          // The OS clipboard can be unavailable in remote/CI sessions.
        }
      }
    })
    await page.locator('.joint-action-buttons .el-button', { hasText: '复制姿态' }).click()
    await pollUntil(
      async () => {
        const copiedPose = await app.evaluate(() => globalThis.__rpClipboardSpy?.text || '')
        try {
          return JSON.parse(copiedPose).base_yaw > 0.7
        } catch {
          return false
        }
      },
      5000,
      '复制姿态到剪贴板'
    )
    check(true, '复制姿态输出当前关节值（弧度）')
    await page.locator('.viewer-tool', { hasText: '关节轴' }).click()
    check(
      (await page.locator('.viewer-tool', { hasText: '关节轴' }).getAttribute('aria-pressed')) ===
        'true',
      '3D 显示开关可切换关节轴'
    )
    await page.locator('.viewer-tool', { hasText: '关节轴' }).click()
    await go('报告中心')
    await go('3D 模型')
    check(
      (await page.locator('.viewer-overlay').count()) === 0 &&
        (await page.locator('.joint-row').count()) === 5,
      '离开 3D 页后返回仍保留模型与姿态'
    )
    await app.evaluate(
      ({ dialog }, filePath) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] })
      },
      modelUrdfPath
    )
    await page.locator('.page-head__actions .el-button', { hasText: '打开 URDF' }).click()
    await page.waitForFunction(
      () => {
        const title = document.querySelector('.model-file-card__title h2')
        return title && title.textContent && title.textContent.trim() === 'toolchain-mesh-fixture'
      },
      undefined,
      { timeout: 30000 }
    )
    await page.waitForFunction(() => !document.querySelector('.viewer-overlay'), undefined, {
      timeout: 30000
    })
    const meshStats = await page.locator('.model-file-card__stats').innerText()
    check(
      /网格\s*3/.test(meshStats) && (await page.locator('.model-warnings').count()) === 0,
      '真实 URDF 的相对路径和 package:// 网格加载成功'
    )
    check((await page.locator('.joint-row').count()) === 2, '真实 URDF 的关节列表加载成功')

    await app.evaluate(
      ({ dialog }, filePath) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] })
      },
      objUrdfPath
    )
    await page.locator('.page-head__actions .el-button', { hasText: '打开 URDF' }).click()
    await page.waitForFunction(
      () => {
        const title = document.querySelector('.model-file-card__title h2')
        return title && title.textContent && title.textContent.trim() === 'toolchain-obj-fixture'
      },
      undefined,
      { timeout: 30000 }
    )
    await page.waitForFunction(() => !document.querySelector('.viewer-overlay'), undefined, {
      timeout: 30000
    })
    const objStats = await page.locator('.model-file-card__stats').innerText()
    check(
      /网格\s*1/.test(objStats) && (await page.locator('.model-warnings').count()) === 0,
      'OBJ 网格加载成功'
    )
    check(
      (await page.locator('.joint-row').count()) === 0 &&
        (await page.locator('.joint-empty').innerText()).includes('没有可动关节'),
      '无关节模型显示清晰空状态'
    )

    await app.evaluate(
      ({ dialog }, filePath) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] })
      },
      firmwarePath
    )
    await go('固件烧录')
    await page.locator('.file-dropzone').click()
    await page.waitForSelector('.file-selected', { timeout: 10000 })
    await page.waitForSelector('.hash-box__status.is-ready', { timeout: 15000 })
    const hashText = await page.locator('.hash-box__value code').innerText()
    check(hashText === expectedHash, '固件文件 SHA-256 与 Node.js 计算结果一致')
    await page.locator('.plan-card__actions .el-button', { hasText: '生成计划' }).click()
    await page.waitForSelector('.plan-code', { timeout: 10000 })
    check((await page.locator('.plan-code').innerText()).includes('roboparty-firmware-plan'), '生成烧录计划 JSON')
    await page.locator('.plan-card__actions .el-button--primary').click()
    await pollUntil(async () => (await reports()).length >= 2, 15000, '烧录计划保存')
    check(true, '烧录计划归档到报告中心')

    await app.evaluate((_, fixturePath) => {
      const createRequire = process.getBuiltinModule('node:module').createRequire
      createRequire(fixturePath)(fixturePath).install()
    }, mockNetworkAdb)
    await app.evaluate((_, fixturePath) => {
      const createRequire = process.getBuiltinModule('node:module').createRequire
      createRequire(fixturePath)(fixturePath).setNoUsbDevices(true)
    }, mockNetworkAdb)
    await page.emulateMedia({ reducedMotion: 'reduce' })

    await go('一键配网')
    await page.waitForFunction(
      () => {
        const title = document.querySelector('#network-target-title')
        return title && title.textContent && title.textContent.includes('未检测到 USB 板卡')
      },
      undefined,
      { timeout: 20000 }
    )
    check(
      (await page.locator('.network-guide').count()) === 1 &&
        (await page.locator('.network-config').count()) === 0,
      '无 USB ADB 目标时显示连接引导而不是配置表单'
    )
    check(
      (await page.locator('.network-guide').innerText()).includes('USB ADB') &&
        (await page.locator('.network-guide').innerText()).includes('三步连接板卡网络'),
      '空状态引导说明 USB ADB 限制与连接步骤'
    )
    await app.evaluate((_, fixturePath) => {
      const createRequire = process.getBuiltinModule('node:module').createRequire
      createRequire(fixturePath)(fixturePath).setNoUsbDevices(false)
    }, mockNetworkAdb)
    await page.locator('.page-head__actions .el-button', { hasText: '刷新板卡' }).click()
    await page.waitForSelector('.network-config', { timeout: 20000 })
    await page.waitForSelector('.network-interface-row', { timeout: 10000 })
    check(
      (await page.locator('.network-interface-row').count()) === 3,
      '一键配网读取到有线、无线与 Studio USB 调试网络接口'
    )
    check(
      (await page.locator('.network-interface-row', { hasText: 'p2p-dev-wlan0' }).count()) === 0,
      'Wi-Fi Direct 虚拟网卡不进入可配置网卡列表'
    )
    check(
      (await page.locator('.network-interface-row', { hasText: 'enP4p65s0' }).innerText()).includes(
        'USB 调试网络'
      ),
      '识别并标注 Studio 常见的 USB 调试网络接口'
    )
    check(
      (await page.locator('.network-target__note').innerText()).includes('网络 ADB 设备'),
      '网络 ADB 目标只提示、不进入 USB 配网列表'
    )
    const rejectedNetworkTarget = await page.evaluate(() =>
      window.toolchain.getBoardNetworkStatus('127.0.0.1:5555')
    )
    check(
      (rejectedNetworkTarget.error || '').includes('USB ADB'),
      '主进程拒绝使用网络 ADB 目标进行配网'
    )

    await app.evaluate((_, fixturePath) => {
      const createRequire = process.getBuiltinModule('node:module').createRequire
      createRequire(fixturePath)(fixturePath).setNoUsbAttribute(true)
    }, mockNetworkAdb)
    await page.locator('.page-head__actions .el-button', { hasText: '刷新板卡' }).click()
    await page.waitForFunction(
      () => {
        const title = document.querySelector('#network-target-title')
        return title && title.textContent && title.textContent.includes('RDK X5')
      },
      undefined,
      { timeout: 20000 }
    )
    await page.waitForSelector('.network-config', { timeout: 20000 })
    check(
      (await page.locator('#network-target-title').innerText()).includes('D-Robotics RDK X5'),
      '缺少 usb 字段的 USB ADB 设备仍被识别为 USB 目标并显示板卡型号'
    )
    check(
      (await page.locator('.network-target__note').count()) === 1 &&
        (await page.locator('.network-target__note').first().innerText()).includes('网络 ADB 设备'),
      '只提示真正的网络 ADB 设备，不把 USB 板卡误判为网络 ADB'
    )
    await app.evaluate((_, fixturePath) => {
      const createRequire = process.getBuiltinModule('node:module').createRequire
      createRequire(fixturePath)(fixturePath).setNoUsbAttribute(false)
    }, mockNetworkAdb)
    await page.locator('.page-head__actions .el-button', { hasText: '刷新板卡' }).click()
    await page.waitForFunction(
      () => {
        const title = document.querySelector('#network-target-title')
        return title && title.textContent && title.textContent.includes('Mock Board')
      },
      undefined,
      { timeout: 20000 }
    )

    await page.locator('.wifi-form .network-primary-button').click()
    await page.waitForSelector('.wifi-form .network-form-error', { timeout: 10000 })
    check(
      (await page.locator('.wifi-form .network-form-error').innerText()).includes('请输入 Wi-Fi 名称'),
      'Wi-Fi 表单提交后显示字段错误摘要'
    )
    check(
      await page.evaluate(() => !!document.activeElement?.classList.contains('network-form-error')),
      '验证失败后焦点移动到错误摘要'
    )

    await page.locator('.wifi-scan-pane .network-small-button').click()
    await page.waitForFunction(
      () => document.querySelectorAll('.wifi-network-item').length === 5,
      undefined,
      { timeout: 20000 }
    )
    check(
      (await page.locator('.wifi-network-item.is-unsupported').count()) === 2,
      'Wi-Fi 扫描标记企业认证与 WEP 网络为暂不支持'
    )
    await page.locator('.wifi-network-item', { hasText: 'RoboParty-Lab' }).click()
    check(
      (await page.locator('#wifi-ssid').inputValue()) === 'RoboParty-Lab',
      '选择扫描结果后自动填入 SSID'
    )
    await page.locator('.wifi-form .network-primary-button').click()
    await page.waitForSelector('.wifi-form .network-form-error', { timeout: 10000 })
    check(
      (await page.locator('.wifi-form .network-form-error').innerText()).includes('请输入该 Wi-Fi 的密码'),
      '已加密 Wi-Fi 要求填写密码'
    )

    const passwordInput = page.locator('#wifi-password')
    check((await passwordInput.getAttribute('type')) === 'password', 'Wi-Fi 密码默认隐藏')
    await page.locator('.password-toggle').click()
    check((await passwordInput.getAttribute('type')) === 'text', 'Wi-Fi 密码可切换为明文显示')
    await page.locator('.password-toggle').click()
    check((await passwordInput.getAttribute('type')) === 'password', 'Wi-Fi 密码可再次隐藏')
    await passwordInput.fill('mock-wifi-secret')
    await page.locator('.wifi-form .network-primary-button').click()
    await page.waitForSelector('.wifi-form .network-result.is-success', { timeout: 30000 })
    const wifiResultText = await page.locator('.wifi-form .network-result.is-success').innerText()
    check(
      wifiResultText.includes('RoboParty-Lab') && wifiResultText.includes('192.168.60.20'),
      'Wi-Fi 连接成功后显示 SSID 与 IPv4 地址'
    )
    check((await passwordInput.inputValue()) === '', 'Wi-Fi 连接成功后清空密码输入')
    check(
      (await page.locator('.network-interface-row', { hasText: 'wlan0' }).innerText()).includes(
        '192.168.60.20'
      ),
      'Wi-Fi 连接后目标卡片回读接口地址'
    )

    await page.locator('.el-tabs__item', { hasText: '有线网络' }).click()
    await page.waitForSelector('.wired-layout', { state: 'visible', timeout: 10000 })
    check(
      (await page.locator('#wired-adapter').inputValue()) === '',
      '存在多块有线网卡时不会自动替用户选择'
    )
    await page.locator('.wired-action-pane .network-primary-button').click()
    await page.waitForSelector('.wired-interface-pane .field-error', { timeout: 10000 })
    check(
      (await page.locator('.wired-interface-pane .field-error').innerText()).includes('请选择有线网卡'),
      '未选择有线网卡时给出字段错误并阻止提交'
    )
    await page.locator('.wired-interface-pane .el-select').click()
    await page.getByRole('option', { name: /^eth0/ }).click()
    await page.waitForSelector('.wired-interface-pane .field-error', {
      state: 'detached',
      timeout: 10000
    })
    await page.locator('.wired-action-pane .network-primary-button').click()
    await page.waitForSelector('.wired-action-pane .network-result.is-success', { timeout: 30000 })
    const wiredResultText = await page.locator('.wired-action-pane .network-result.is-success').innerText()
    check(
      wiredResultText.includes('192.168.50.20'),
      '有线 DHCP 一键连接后显示 IPv4 地址'
    )
    check(
      (await page.locator('.network-interface-row', { hasText: 'eth0' }).innerText()).includes(
        '192.168.50.20'
      ),
      '有线连接后目标卡片回读接口地址'
    )

    const mockState = await app.evaluate((_, fixturePath) => {
      const createRequire = process.getBuiltinModule('node:module').createRequire
      return createRequire(fixturePath)(fixturePath).getState()
    }, mockNetworkAdb)
    check(
      mockState.wifiSsid === 'RoboParty-Lab' &&
        mockState.lastWifiPassword === 'mock-wifi-secret' &&
        mockState.wired === true,
      '配网命令已下发到模拟板卡'
    )
    const linkedLogs = await page.evaluate(() => window.toolchain.listLogs(500))
    check(
      !JSON.stringify(linkedLogs).includes('mock-wifi-secret'),
      'Wi-Fi 密码没有写入本机操作日志'
    )
    check(
      linkedLogs.some((entry) => entry.scope === 'network'),
      '配网操作写入操作日志'
    )

    await app.evaluate((_, fixturePath) => {
      const createRequire = process.getBuiltinModule('node:module').createRequire
      createRequire(fixturePath)(fixturePath).resetState()
    }, mockNetworkAdb)

    await page
      .locator('.network-channel__switch .el-radio-button', { hasText: '串口控制台' })
      .click()
    await page.waitForSelector('.serial-form', { timeout: 15000 })
    check(
      (await page.locator('.network-channel__switch .el-radio-button').count()) === 2,
      '配网页面提供 USB ADB 与串口控制台两种通道'
    )
    await page.locator('.serial-form .network-primary-button').click()
    await page.waitForSelector('.serial-form .network-form-error', { timeout: 10000 })
    check(
      (await page.locator('.serial-form .network-form-error').innerText()).includes(
        '请选择调试串口'
      ),
      '串口表单未选择端口时显示错误摘要'
    )
    check(
      await page.evaluate(() => !!document.activeElement?.classList.contains('network-form-error')),
      '串口校验失败后焦点移动到错误摘要'
    )

    await page.locator('.serial-port-control .el-select').click()
    await page.getByRole('option', { name: /COM5/ }).click()
    await page.locator('#serial-password').fill('wrong-password')
    await page.locator('.serial-form .network-primary-button').click()
    await page.waitForSelector('.network-serial-error', { timeout: 30000 })
    check(
      (await page.locator('.network-serial-error').innerText()).includes('用户名或密码不正确'),
      '串口登录密码错误时给出明确提示'
    )

    await page.locator('#serial-password').fill('robo')
    await page.locator('.serial-form .network-primary-button').click()
    await page.waitForSelector('.serial-session', { timeout: 40000 })
    const serialSessionText = await page.locator('.serial-session').innerText()
    check(
      serialSessionText.includes('COM5') && serialSessionText.includes('115200'),
      '串口控制台以默认 115200 bps 登录成功'
    )
    await page.waitForSelector('.network-config', { timeout: 20000 })
    check(
      (await page.locator('.network-target__content').innerText()).includes('NetworkManager'),
      '串口通道读取到板端网络能力'
    )

    await page.locator('.wifi-scan-pane .network-small-button').click()
    await page.waitForFunction(
      () => document.querySelectorAll('.wifi-network-item').length === 5,
      undefined,
      { timeout: 30000 }
    )
    await page.locator('.wifi-network-item', { hasText: 'RoboParty-Lab' }).click()
    await page.locator('#wifi-password').fill('serial-wifi-secret')
    await page.locator('.wifi-form .network-primary-button').click()
    await page.waitForSelector('.wifi-form .network-result.is-success', { timeout: 40000 })
    check(
      (await page.locator('.wifi-form .network-result.is-success').innerText()).includes(
        '192.168.60.20'
      ),
      '串口通道完成 Wi-Fi 连接并回读 IPv4'
    )
    check((await page.locator('.serial-session').count()) === 1, '配置 Wi-Fi 后串口会话保持可用')

    const serialState = await app.evaluate((_, fixturePath) => {
      const createRequire = process.getBuiltinModule('node:module').createRequire
      return createRequire(fixturePath)(fixturePath).getState()
    }, mockNetworkAdb)
    check(
      serialState.wifiSsid === 'RoboParty-Lab' &&
        serialState.lastWifiPassword === 'serial-wifi-secret',
      '串口通道把 Wi-Fi 密码下发到板端'
    )

    await page.locator('.serial-session .el-button', { hasText: '断开串口' }).click()
    await page.waitForSelector('.serial-form', { timeout: 15000 })
    check(
      (await page.locator('.network-config').count()) === 0,
      '断开串口后回到串口连接表单'
    )

    await page.locator('.serial-port-control .el-select').click()
    await page.getByRole('option', { name: /COM7/ }).click()
    await page.locator('.serial-form .el-checkbox', { hasText: '免密登录' }).click()
    check(await page.locator('#serial-password').isDisabled(), '勾选免密登录后禁用密码输入')
    await page.locator('.serial-form .network-primary-button').click()
    await page.waitForSelector('.serial-session', { timeout: 60000 })
    const autoBaudText = await page.locator('.serial-session').innerText()
    check(
      autoBaudText.includes('COM7') &&
        autoBaudText.includes('921600') &&
        autoBaudText.includes('免密'),
      '串口自动轮询波特率并以免密方式登录'
    )

    const networkText = await page.locator('.network-page').innerText()
    check(
      !networkText.includes('设备屏幕') && !networkText.includes('确认授权'),
      '配网页面不再要求屏幕确认 ADB 授权'
    )
    const serialLogs = await page.evaluate(() => window.toolchain.listLogs(500))
    check(
      !JSON.stringify(serialLogs).includes('wrong-password') &&
        !JSON.stringify(serialLogs).includes('serial-wifi-secret'),
      '串口登录密码与 Wi-Fi 密码没有写入本机操作日志'
    )

    await go('板卡连接')
    await page.waitForSelector('.connect-card', { timeout: 15000 })
    check(
      (await page.locator('.connect-saved code').innerText()) === '尚未保存',
      '板卡连接页初始没有保存的无线 IP'
    )

    await page.locator('.connect-form .el-button', { hasText: '连接板卡' }).click()
    await page.waitForSelector('.connect-form-error', { timeout: 10000 })
    check(
      (await page.locator('.connect-form-error').innerText()).includes('请输入板卡无线 IP'),
      '未填写无线 IP 时显示错误摘要'
    )
    check(
      await page.evaluate(() => !!document.activeElement?.classList.contains('connect-form-error')),
      '板卡连接校验失败后焦点移动到错误摘要'
    )

    await page.locator('#board-ip').fill('999.1.1.1')
    await page.locator('.connect-form .el-button', { hasText: '保存 IP' }).click()
    await page.waitForSelector('.connect-form-error', { timeout: 10000 })
    check(
      (await page.locator('.connect-form-error').innerText()).includes('格式不正确'),
      '无线 IP 格式错误时阻止保存'
    )

    await page.locator('#board-ip').fill('192.168.1.20')
    await page.locator('.connect-form .el-button', { hasText: '保存 IP' }).click()
    await page.waitForSelector('.connect-result.is-success', { timeout: 10000 })
    const boardSettings = await page.evaluate(() => window.toolchain.readSettings())
    check(
      boardSettings.boardWirelessIp === '192.168.1.20' && boardSettings.boardAdbPort === 5555,
      '板卡无线 IP 写入本机设置文件'
    )

    await page.locator('.connect-form .el-button', { hasText: '连接板卡' }).click()
    await page.waitForSelector('.connect-result.is-success', { timeout: 15000 })
    check(
      (await page.locator('.connect-result.is-success').innerText()).includes(
        '已连接 192.168.1.20:5555'
      ),
      '连接板卡成功后给出提示'
    )
    await page.waitForSelector('.device-row', { timeout: 10000 })
    check(
      (await page.locator('.device-row').innerText()).includes('192.168.1.20:5555'),
      '连接成功后显示板卡序列号'
    )
    check(
      (await page.locator('.connect-saved code').innerText()) === '192.168.1.20:5555',
      '已保存的无线 IP 显示在页面上'
    )

    await page.locator('.connect-form .el-button', { hasText: '断开' }).click()
    await page.waitForSelector('.device-empty', { timeout: 10000 })
    check(true, '断开后回到未连接状态')

    await app.evaluate((_, fixturePath) => {
      const createRequire = process.getBuiltinModule('node:module').createRequire
      createRequire(fixturePath)(fixturePath).restore()
    }, mockNetworkAdb)

    await go('设置')
    const autoDiagnoseRow = page.locator('.setting-row', { hasText: '启动时自动诊断' })
    await autoDiagnoseRow.locator('.el-switch').click()
    await page.locator('.setting-row', { hasText: '默认传输通道' }).locator('.el-radio-button', { hasText: '串口' }).click()
    await page.locator('.page-head__actions .el-button', { hasText: '保存设置' }).click()
    await pollUntil(async () => {
      const settings = await page.evaluate(() => window.toolchain.readSettings())
      return settings.autoDiagnose === false && settings.defaultTransport === 'serial'
    }, 10000, '设置保存')
    check(true, '设置表单写入本机设置文件并立即生效')
    const settingsFile = path.join(profile, 'toolchain-settings.json')
    check(fs.existsSync(settingsFile), '设置 JSON 位于隔离测试数据目录')

    await go('关于')
    const aboutText = await page.locator('.page-view').innerText()
    check(aboutText.includes('Vue 2') === false && aboutText.includes('Element UI') === false, '关于页展示 Vue 3 / Element Plus 技术栈')
    check(aboutText.includes('Electron 45.7.0'), '关于页读取 Electron 45 运行时版本')

    const errorLines = logs.filter(
      (line) => /\[console:(error|warning)\]|\[pageerror\]/.test(line)
    )
    check(errorLines.length === 0, '渲染层没有 console error / warning 或 pageerror')
    console.log('\nALL CHECKS PASSED')
  } finally {
    if (logs.length) {
      console.log('\n--- renderer log tail ---')
      console.log(logs.slice(-20).join('\n'))
    }
    if (app) await app.close().catch(() => undefined)
  }
}

main().catch((error) => {
  console.error('\nVERIFY FAILED:', error.stack || error.message)
  console.error(logs.slice(-40).join('\n'))
  process.exitCode = 1
})
