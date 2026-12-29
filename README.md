# RoboParty 工具链助手

一个基于 **Electron + TypeScript + Vue 3 + Element Plus** 的本地桌面工具链助手，并使用 **GSAP** 处理少量列表动效。左侧是可滚动的深色功能导航，右侧是每个功能对应的操作页面；品牌标识直接复用本机 `studio` 项目中的 `ROBOPARTY.png`。

> 最初的工作要求提到 Element UI。Element UI 只支持 Vue 2，因此在切换到 Vue 3 后，组件库改用了它的 Vue 3 继任者 **Element Plus**。界面语义、组件用法和视觉风格保持同一套工具链工作台思路。

![环境诊断](docs/screenshots/environment.png)

更多界面截图见 [docs/screenshots](docs/screenshots)：环境诊断、设备连接、一键配网、固件烧录、3D 模型、报告中心、操作日志、设置与关于。

## 功能

左侧共 14 个功能入口，按工作区、设备与固件、资源、系统分组：

| 模块 | 状态 | 当前能力 |
| --- | --- | --- |
| 环境诊断 | 可用 | 真实检测 Node.js、npm、Git、ADB、Python、.NET SDK、pnpm、VS Code 的 PATH、版本与可用状态；读取系统信息；保存诊断报告 |
| 无线调试 | 已接入 | 3D 模型页顶部：真实 `adb connect` 与 `adb disconnect`，并记住 IP 与首次记录时间 |
| 板卡连接 | 可用 | 保存板卡无线 IP 与端口（写入本机设置），一键执行网络 ADB 连接 / 断开并显示当前连接；其余板卡能力留空 |
| 一键配网 | 可用 | 通过 USB ADB 或调试串口调用板端 NetworkManager；扫描并连接 Wi-Fi、配置有线 DHCP、回读 IPv4；要求板端 root 或免密 sudo |
| 固件烧录 | 部分接入 | 目标选择、文件选择、SHA-256 校验、计划生成与归档；真实烧录执行器未接入 |
| 报告中心 | 可用 | 查看、预览 JSON、定位文件、删除、按类型筛选；保存当前环境诊断 |
| 操作日志 | 可用 | 读取本机 JSONL 日志、级别/模块/关键词筛选、刷新、清空 |
| 设置 | 可用 | 工作区目录、默认传输通道、启动页面、启动自动诊断、日志保留天数；持久化到本机（板卡无线 IP 由“板卡连接”页写入同一文件） |
| 关于 | 可用 | 版本、Electron/Chromium/Node 运行时、数据目录、技术栈与功能边界说明 |
| 串口终端 | 界面占位 | 串口参数、终端布局、连接前检查与规划能力，不执行真实串口 I/O |
| CAN 监视 | 界面占位 | 对齐 Studio 的 ZLG 参数、遥测表和零力矩安全说明，不连接硬件 |
| 板卡检测 | 界面占位 | 对齐 Studio 的板卡检查项与接入前提，单项按钮保持禁用 |
| 3D 模型 | 可用 | 连接机器人后自动通过 ADB 从 `/opt/roboparty/share` 读取 URDF 与 STL/DAE/OBJ 网格（优先 `rpo_description`）；支持视角切换、关节滑条、复制姿态、关节轴/坐标系/线框/地面显示 |
| 知识库 | 可用 | 导入并保存电机协议与 IMU 协议文档，按分类与文件名筛选，PDF / Word / 文本 / 图片在应用内预览，可删除 |

### 板卡连接

- 页面只做一件事：保存板卡的**无线 IP** 与端口（默认 5555），并用它执行网络 ADB 连接 / 断开。
- 无线 IP 与端口写入本机设置文件，下次打开自动填入；连接成功后也会自动保存。
- 连接使用 `adb connect 无线IP:端口`。板端需要已开启网络 ADB（例如在板端执行 `adb tcpip 5555`），并且电脑与板卡在同一网络；否则页面会显示板端返回的失败原因。
- 表单提交前校验 IPv4 与端口，错误摘要使用 `role="alert"` 并接收焦点。
- 其余板卡能力暂留空位，后续再接入。

### 一键配网

- 控制通道二选一：**USB ADB** 或 **板卡调试串口**。两者都在板端执行同一套 `nmcli` 逻辑，不需要给板卡接屏幕。ADB 通道每次都会重新执行 `adb devices -l`，校验 serial、`state=device` 与 `transport=USB`；网络 ADB 目标会被拒绝，避免修改网络时断开调试通道。ADB 返回 `unauthorized` 时改用串口或由镜像预配置 ADB，应用不会绕过 ADB 的安全机制。
- USB / 网络 ADB 的判定不依赖 `usb:` 字段：部分 Windows 驱动下的板卡（如 RDK X5）`adb devices -l` 只输出序列号、状态与 `transport_id`。TCP 传输的序列号必然是 `主机:端口`，因此按序列号格式判定，网络 ADB 仍然会被拒绝。`devices -l` 缺少 model/product 时会向板端补一次只读 `getprop`，让界面显示板卡型号。
- 串口：枚举本机 COM 口（USB 转串口排在蓝牙串口之前），默认从 **115200 bps** 开始并自动轮询 115200 / 921600 / 460800 / 230400 / 1500000 / 57600 / 38400 / 19200 / 9600，也可以关闭轮询只用固定波特率。登录账号默认 `root`、密码默认 `robo`，可手动修改或勾选“免密登录”。登录成功后关闭终端回显，命令通过带随机标记的帧回传结果；配置 Wi-Fi 导致 ADB 或网络断开时，串口会话仍可继续回读 IPv4。串口登录密码不写入本机日志，登录成功后清空。
- 串口参数参考地瓜官方文档：[RDK X5 硬件简介](https://developer.d-robotics.cc/rdk_x_doc/Quick_start/hardware_introduction/rdk_x5)（RDK X5 调试口 115200 8N1，RDK X5 Module 921600 8N1）与[远程登录](https://developer.d-robotics.cc/rdk_x_doc/Quick_start/remote_login)（手册示例为 `root` / `root`）。不同镜像的默认密码可能不同，界面中可手动修改。
- 依赖板端 NetworkManager（`nmcli`）与 `iproute2`。页面展示 OS、nmcli 版本、当前权限、以太网/无线网卡、IPv4 与网关；缺失 nmcli、服务未运行或权限不足时给出明确说明。
- 有线：针对所选以太网卡创建或更新 `roboparty-ethernet-<ifname>` 连接，IPv4 使用 DHCP，并启用自动连接。
- NetworkManager 的 Wi-Fi Direct 虚拟网卡（`p2p-dev-*`）不会出现在可配置网卡列表里，避免选到无法连接的设备。
- 页面会标记 Studio 常见的 USB 调试网络候选（例如 `enP4p65s0` / `192.168.137.x`）。多块有线网卡时不会自动替用户选择，识别为 USB 调试网络的单独网卡也不会被默认选中，避免误改 Studio 调试链路。
- Wi-Fi：支持扫描附近网络、手动输入隐藏 SSID、切换密码明文、识别企业 802.1X 与 WEP 为暂不支持；成功连接后回读 IPv4/网关。Wi-Fi 密码只用于本次下发，不写入本机操作日志，连接成功或切换网络后清空密码输入；板端 NetworkManager 会保存连接配置以便重启后自动连接。
- 表单提交后校验，错误摘要使用 `role="alert"` 并接收焦点，字段保留内联错误；异步操作期间按钮显示 loading 并禁用。Wi-Fi 扫描与连接结果使用 GSAP 的轻微 stagger 入场，并通过 `gsap.matchMedia` 响应 `prefers-reduced-motion`。
- 当前只把“有线 + DHCP”和“Wi-Fi + 个人密码”作为一键路径；静态 IP、企业 802.1X、WEP 与其它 NetworkManager 连接类型暂不在范围内。

![一键配网](docs/screenshots/network.png)

有线网络页签同样支持一键启用 DHCP，并回读 IPv4：

![有线网络](docs/screenshots/network-wired.png)

切换到“串口控制台”后，页面改为选择 COM 口、起始波特率与登录账号：

![串口控制台](docs/screenshots/network-serial.png)

> 以上截图中的板卡与网络数据由测试用模拟 ADB 与模拟串口提供。

### 3D 模型

- 使用 **three.js 0.187.0 + urdf-loader 0.13.1**，与 Studio 的 3D 模块保持一致的技术路线。
- 无需手动选择 URDF / STL 文件。3D 页顶部带有无线调试卡片；当 USB ADB 或无线 ADB 机器人已连接时，主进程会自动在板端 `/opt/roboparty/share` 下查找 `.urdf`（优先 `rpo_description`），再用 `adb pull` 把所属 ROS 包（含 `meshes/`）复制到本机用户数据目录的 `robot-model/<serial>/` 缓存后交给渲染端加载。若 URDF 引用了其他 `package://` 包，也会一并从 `/opt/roboparty/share/<包名>` 拉取。
- 设备检测是事件驱动的：进入/返回 3D 页时扫描一次 ADB，无线调试点“连接”成功后刷新设备并自动读取，窗口重新获得焦点时再检查一次；页头“从机器人读取”和“重新加载”可手动重新拉取。不会在后台定时轮询 ADB。
- 网格和贴图由主进程的 `rp-model://` 会话协议从本机缓存读取。每次加载都会生成随机的会话地址，并且只允许读取当前 URDF 所在资源树；页面不会访问网络。另保留内置示例机械臂，方便没有连接机器人时预览关节交互。
- 支持 `STL`、`Collada (DAE)`、`OBJ` 网格以及 URDF 的 `box` / `cylinder` / `sphere` 基础几何体；网格引用支持相对路径、`file://` 和 `package://`。
- 交互：左键旋转、右键平移、滚轮缩放；适配视角、正视、侧视、俯视、轴测；地面、关节轴、连杆坐标系和线框显示开关。
- 关节：滑条、数值输入、角度/弧度切换、筛选、全部归零、复制姿态（弧度/米 JSON）。关节值只作用于画面中的模型，不会向任何设备发送。
- 单击模型部件可高亮对应连杆，并在关节列表中定位驱动关节；关节名称按钮也会在模型中高亮对应连杆。
- 通过 `keep-alive` 保留 3D 页状态：切到其他页面再返回时，已加载模型、关节姿态和视角仍然保留。
- 内置示例机械臂改为品牌蓝阶与白色材质，3D 视图使用深蓝黑背景，与品牌界面保持同一视觉体系。

![3D 模型视图与关节面板](docs/screenshots/model3d-view.png)

### 知识库

- 左侧「功能」分组下的「知识库」页面，分 **电机协议** 与 **IMU 协议** 两类存放文档。
- 导入时通过系统文件选择器多选文件，文件复制到本机用户数据目录的 `knowledge-base/files/<分类>/`，索引写入 `knowledge-base/index.json`；原文件改动或移动不影响知识库。
- 内容相同的文件（SHA-256 一致）不会重复入库；不支持的类型、超过 100 MB 的文件会在页面上列出原因并跳过。
- 文档只在应用内预览：PDF 与图片直接显示；Markdown / TXT / CSV / JSON 等文本直接显示（UTF-8 与 GBK/GB18030 自动识别）；Word（`.docx`）提取段落与表格文字；其它格式（如 `.doc`、`.xlsx`、`.pptx`）只保存、不预览。
- 可按分类与文件名筛选，并删除文档（同时删除本机文件）。

### 真实本机能力

- 环境探测使用 `where.exe` / `which` 与真实版本命令，超时和解析失败会明确展示。
- ADB 扫描调用本机 `adb devices -l`；无线调试调用 `adb connect` / `adb disconnect`。
- 一键配网通过 USB ADB 调用板端 `nmcli`：扫描 Wi-Fi、配置有线 DHCP 或 Wi-Fi 连接，并回读 IPv4；密码不会写入本机日志。
- 报告是带格式版本的 JSON 文件，写入本机报告目录，可预览、定位、删除。
- 设置写入本机 JSON，并在后续页面行为中生效。
- 固件文件通过原生文件选择器读取，并在主进程计算 SHA-256；计划只生成并归档，不执行烧录。
- 3D 模型通过真实 Three.js 场景渲染，网格文件经过受控本地协议异步加载；SHA-256、姿态复制和关节数值都来自当前本机模型。
- 知识库文档复制到本机用户数据目录，导入与删除都会同步更新本机索引文件。
- 没有远端依赖，所有页面资源都由应用本地加载。

## 快速开始

环境要求：Windows 10/11 x64，Node.js **≥ 22.12**（Electron 45 与 electron-vite 6 的要求），npm。

```powershell
npm install
npm run dev
```

构建并预览生产包：

```powershell
npm run build
npm start
```

常用脚本：

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 启动 electron-vite 开发模式和 Electron 窗口 |
| `npm run typecheck` | 检查主进程/预加载/共享类型与渲染端 TypeScript |
| `npm run build` | 类型检查并构建 `out/main`、`out/preload`、`out/renderer` |
| `npm start` | 用构建产物启动 Electron |
| `npm run test:ui` | 构建后启动隔离数据目录，自动走一遍主要功能和 IPC |
| `npm run package` | 生成未打包目录 `release/win-unpacked` |
| `npm run dist` | 生成 NSIS 安装包 |

当前版本已生成的 Windows 产物：

- `release/RoboParty-Toolchain-0.6.0-x64.exe`：NSIS 安装包，支持选择安装目录
- `release/SHA256SUMS.txt`：安装包 SHA-256 校验值
- `release/win-unpacked/RoboParty Toolchain.exe`：免安装的解压目录版本

两个产物都未配置代码签名证书，因此 Windows 可能显示“未知发布者”提示。

### Electron 二进制下载排查

部分 npm 配置会拦截依赖的安装脚本，此时 `npm install` 后可能没有 `node_modules/electron/dist`。可以手动执行：

```powershell
$env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
node .\node_modules\electron\install.js
```

也可以运行 `npm install-scripts approve` 后安装。仓库的 `electron-builder` 配置使用 `node_modules/electron/dist` 作为打包用的 Electron 分发目录，因此打包前需要保证该目录存在。

## 架构

```text
src/
  main/                Electron 主进程
    index.ts           窗口、单实例、CSP/导航限制、IPC 注册
    environment.ts     工具链探测与系统信息
    devices.ts         ADB 扫描、连接、断开
    network.ts         USB ADB 配网、NetworkManager 检测、Wi-Fi 扫描与连接
    serial.ts          调试串口枚举、波特率轮询、登录与会话命令执行
    models.ts          URDF 读取、资源解析、rp-model:// 会话协议
    robotModel.ts      从已连接机器人查找并 adb pull URDF 与网格包
    wirelessAddresses.ts 已记住的无线 IP 与首次记录时间
    knowledgeBase.ts   知识库索引、导入、预览读取与删除
    reports.ts         报告目录、筛选、读取、保存、删除
    settings.ts        设置校验与持久化
    logger.ts          JSONL 操作日志
  preload/
    index.ts           contextBridge 暴露 window.toolchain
  shared/
    types.ts           跨进程共享类型与默认设置
  renderer/
    index.html         带 CSP 的渲染入口
    src/
      App.vue          侧边栏 + 工作区壳层
      components/      页面标题、图标、串口/CAN 占位面板
      pages/           14 个功能页面
      store/           响应式共享状态与 IPC 封装
      three/           ModelViewer（three.js、URDF、关节、相机和辅助显示）
      assets/          sample-arm.urdf 内置示例与品牌资源
      styles/          设计变量与 Element Plus 主题覆盖
scripts/
  verify-ui.cjs        Playwright Core 驱动的 Electron 冒烟测试
  mock-network-adb.cjs 无硬件环境下的一键配网 ADB / nmcli 模拟
  mock-serial-backend.cjs 无硬件环境下的调试串口登录 / 波特率轮询模拟
```

安全边界：

- `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`。
- 渲染层只能通过 `window.toolchain` 的固定方法访问主进程。
- 页面通过 CSP 限制脚本/资源来源，外部链接只允许 `http(s)` 并交给系统浏览器。
- 报告操作被限制在应用自己的报告目录内；IPC 载荷不能包含 Vue 响应式 Proxy（`store` 在调用前会转为纯 JSON 数据）。
- 3D 资源协议（`rp-model:`）只响应随机 UUID 会话地址，并在主进程校验目标文件仍处于当前会话的模型根目录内；远程 URL 不会被加载。
- 一键配网的主进程会重新验证 USB ADB 目标的 transport 与授权状态；Wi-Fi 密码与串口登录密码不会进入操作日志。

Windows 下应用默认把日志、报告和设置写到 `%APPDATA%\RoboParty Toolchain`：

- `logs/app.log`：JSON Lines 操作日志
- `reports/*.json`：环境诊断报告与烧录计划
- `toolchain-settings.json`：应用设置

测试脚本通过环境变量 `RP_TOOLCHAIN_USER_DATA` 指向隔离的数据目录，不会污染日常使用中的数据。

## 品牌配色

配色依据 RoboParty VI 2.0 的品牌色与数字媒介建议整理：

| 角色 | 色值 | 应用方式 |
| --- | --- | --- |
| 品牌主蓝 | `#0A3C96` | 侧边栏、主按钮、选中态、链接、焦点描边与关键强调 |
| 品牌黑 | `#000000` | 品牌规范中的文字与深色结构基准；界面正文使用近黑 `#0B1220` 保证屏幕阅读舒适 |
| 品牌白 | `#FFFFFF` | 卡片、留白、标识底与侧边栏选中项 |
| 衍生蓝阶 | `#F4F7FD` ～ `#03122D` | 悬停、焦点、浅底、边框、深色信息面板与 3D 视图背景 |

电脑端页面按手册的数字应用建议采用大面积留白和极浅底色，品牌主蓝集中在导航与操作节点，而不是整页铺满。警告、错误等需要即时识别的状态保留少量琥珀色和红色作为语义反馈；普通信息图标、占位模块和规划中模块使用品牌蓝或中性灰，不再沿用青绿色或装饰性橙色。

主色、衍生蓝阶、界面圆角与阴影集中在 `src/renderer/src/styles/global.css`，便于后续按品牌规范统一维护。

## 设计说明

- 左上角 Logo 直接来自 `studio/src/RoboParty.Studio.App/Assets/ROBOPARTY.png`；窗口图标取自同一 Logo 的图形标记。
- 侧边栏图标是占位性的自定义线性 SVG 图表，后续可以在 `AppIcon.vue` 中整体替换为正式图标集。
- 一键配网页面参考了 UI/UX Pro Max 技能（MIT）中的表单、错误摘要与 reduced-motion 规则；运行时动效由 GSAP 3.15.1 提供，开发辅助 skills 不随应用分发。
- 占位模块是明确标识的界面占位：不会假装调用 Studio 的真实执行器，也不会对真实设备执行烧录、串口或 CAN 操作。3D 页的关节滑条只改变画面中的模型。
- Vue 3 的响应式状态通过 `reactive` 管理；跨 IPC 的结构化克隆要求把 Proxy 先转为普通对象，这一点在报告保存和设置保存路径中已处理。

## 验证

```powershell
npm run test:ui
```

该脚本使用隔离的 `artifacts/test-profile` 启动构建后的 Electron 45 应用，共 83 项检查，覆盖：侧边栏 15 个入口、Studio Logo、品牌主蓝令牌与主按钮、环境诊断、保存报告、报告预览、操作日志、ADB 扫描、规划弹窗、3D 示例模型、关节滑条/姿态复制/显示开关、重新加载保留姿态、页面切换保留模型、真实 URDF（STL + package://）、OBJ 网格、固件文件 SHA-256/计划/归档、一键配网（模拟 USB ADB：无 USB 空状态、USB-only 校验、缺少 `usb:` 字段的设备识别、Wi-Fi Direct 虚拟网卡过滤、Wi-Fi 扫描、密码校验、日志脱敏、有线 DHCP、多网卡确认、USB 调试网络识别；模拟调试串口：表单校验、密码错误提示、默认 115200 登录、串口 Wi-Fi 配网、断开重连、自动轮询到 921600、免密登录）、板卡连接（IP 校验、写入设置文件、连接 / 断开与当前连接显示）、设置持久化、关于页与 console 错误检查。测试结束后可以删除 `artifacts/`。

## 已知范围

- 串口终端、CAN FD、板卡检测和固件烧录执行器是界面占位；调试串口目前只作为一键配网的控制通道，不是通用终端。
- 没有接入 Studio 的真实操作执行器、更新网关或板端 `robopi-tui`。
- 3D 页的模型在上板端已安装 `roboparty-description`（默认位于 `/opt/roboparty/share/rpo_description`）且 ADB 已授权、状态为 `device` 时才能自动读取；拉取后的文件缓存在本机 `robot-model/<serial>/`，不访问远程模型或网络贴图。DAE 内部引用的相对贴图需要位于当前模型资源目录树内。
- 3D 页的关节、相机和姿态都只在渲染端，不会同步给设备或 Studio。
- ADB 扫描依赖本机 `adb`；没有安装 Android Platform Tools 的机器会提示环境缺失。
- 一键配网依赖板端 NetworkManager（`nmcli`）。USB ADB 通道已在真实 RDK X5 上验证设备识别、状态读取与 Wi-Fi 扫描；有线/Wi-Fi 的实际下发以及串口通道仍只在模拟环境验证，未在真实硬件上执行。
- 一键配网暂不支持静态 IP、企业 802.1X 与 WEP；ADB 通道会拒绝网络 ADB 目标。
- 串口通道只在配网页面内使用，不提供交互式终端；自动波特率轮询最多尝试 9 个常用波特率，每个波特率等待约 1.6 秒。
- 知识库只做存储与预览：没有全文检索、在线编辑或同步；Word 文档以纯文本预览，图片与复杂排版不显示。
- 项目面向 Windows x64；品牌资源来自本机 Studio 项目，使用时应遵循对应项目的品牌与素材约定。

第三方组件与许可证文本见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。
