<template>
  <div class="page-view toolbox-page">
    <PageHeader
      eyebrow="TOOLBOX"
      title="工具箱"
      description="把 RoboParty 工具链的常用能力汇总到一处。已接入的页面可以直接操作，占位和规划中的模块会保留入口与能力说明。"
    >
      <template #actions>
        <el-button @click="navigate('env')">环境诊断</el-button>
        <el-button type="primary" @click="navigate('reports')">
          报告中心
        </el-button>
      </template>
    </PageHeader>

    <section class="toolbox-bar rp-card">
      <div class="toolbox-bar__summary">
        <p class="rp-section-label">CAPABILITY MAP</p>
        <div class="toolbox-bar__title-line">
          <h2>找到需要的工具</h2>
          <span>共 {{ tools.length }} 个能力入口</span>
        </div>
        <div class="toolbox-bar__counts">
          <span class="count-pill count-pill--live">
            <i></i>
            可使用 {{ counts.live }}
          </span>
          <span class="count-pill count-pill--placeholder">
            <i></i>
            界面占位 {{ counts.placeholder }}
          </span>
          <span class="count-pill count-pill--planned">
            <i></i>
            规划中 {{ counts.planned }}
          </span>
        </div>
      </div>
      <div class="toolbox-bar__controls">
        <el-input
          v-model="query"
          class="toolbox-search"
          placeholder="搜索工具名称、用途或标签"
          clearable
        >
          <template #prefix>
            <AppIcon name="search" :size="14" />
          </template>
        </el-input>
        <el-radio-group v-model="category" class="category-switch">
          <el-radio-button
            v-for="item in categories"
            :key="item.value"
            :value="item.value"
          >
            {{ item.label }}
          </el-radio-button>
        </el-radio-group>
      </div>
    </section>

    <div v-if="filteredTools.length" class="tool-grid">
      <article
        v-for="tool in filteredTools"
        :key="tool.id"
        class="tool-card rp-card"
        :class="[`is-${tool.status}`, { 'is-clickable': !!tool.page }]"
        @click="openTool(tool)"
      >
        <div class="tool-card__top">
          <span class="tool-card__icon" :class="`tone-${tool.tone}`">
            <AppIcon :name="tool.icon" :size="21" />
          </span>
          <span class="rp-pill" :class="statusPillClass(tool.status)">
            <i class="status-dot"></i>
            {{ statusLabel(tool.status) }}
          </span>
        </div>
        <div class="tool-card__content">
          <div class="tool-card__category">{{ tool.categoryLabel }}</div>
          <h3>{{ tool.title }}</h3>
          <p>{{ tool.description }}</p>
        </div>
        <div class="tool-card__tags">
          <span v-for="tag in tool.tags" :key="tag">{{ tag }}</span>
        </div>
        <button class="tool-card__footer" type="button" @click.stop="openTool(tool)">
          <span>{{ actionLabel(tool) }}</span>
          <AppIcon :name="tool.status === 'planned' ? 'info' : 'arrow-right'" :size="14" />
        </button>
      </article>
    </div>

    <div v-else class="rp-card empty-card">
      <div class="rp-empty">
        <div class="rp-empty__icon"><AppIcon name="search" :size="27" /></div>
        <h3 class="rp-empty__title">没有找到匹配的工具</h3>
        <p class="rp-empty__text">
          换一个关键词，或切换到“全部”分类查看完整的能力目录。
        </p>
        <el-button @click="resetFilters">重置筛选</el-button>
      </div>
    </div>

    <el-dialog
      title="功能规划"
      v-model="dialogVisible"
      width="520px"
      append-to-body
    >
      <div v-if="selectedTool" class="plan-dialog">
        <div class="plan-dialog__head">
          <span class="tool-card__icon" :class="`tone-${selectedTool.tone}`">
            <AppIcon :name="selectedTool.icon" :size="22" />
          </span>
          <div>
            <h3>{{ selectedTool.title }}</h3>
            <span>规划中 · {{ selectedTool.categoryLabel }}</span>
          </div>
        </div>
        <p class="plan-dialog__description">{{ selectedTool.description }}</p>
        <div class="plan-dialog__roadmap">
          <span class="rp-section-label">PLANNED CAPABILITIES</span>
          <ul>
            <li v-for="item in selectedTool.roadmap || []" :key="item">
              <span><AppIcon name="check" :size="13" /></span>
              {{ item }}
            </li>
          </ul>
        </div>
        <div class="rp-notice rp-notice--info">
          <AppIcon class="rp-notice__icon" name="info" :size="16" />
          <span>
            当前版本只保留入口与交互预览，不会执行真实设备操作。硬件执行器接入后会在本页开放。
          </span>
        </div>
      </div>
      <template #footer>
        <el-button type="primary" @click="dialogVisible = false">我知道了</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import type { PageId } from '@shared/types'
import AppIcon from '../components/AppIcon.vue'
import PageHeader from '../components/PageHeader.vue'

type ToolStatus = 'live' | 'placeholder' | 'planned'

interface ToolEntry {
  id: string
  title: string
  description: string
  icon: string
  tone: string
  category: string
  categoryLabel: string
  status: ToolStatus
  tags: string[]
  page?: PageId
  roadmap?: string[]
}

interface Category {
  value: string
  label: string
}

const TOOLS: ToolEntry[] = [
  {
    id: 'env',
    title: '环境诊断',
    description: '扫描本机 PATH 与版本，确认 Node.js、npm、Git、ADB 等工具的实际可用状态。',
    icon: 'env',
    tone: 'primary',
    category: 'diagnose',
    categoryLabel: '诊断',
    status: 'live',
    tags: ['本机', 'PATH', '版本'],
    page: 'env'
  },
  {
    id: 'devices',
    title: '设备连接',
    description: '扫描 ADB 设备、连接无线调试地址，并在同一处查看 USB 与网络设备状态。',
    icon: 'plug',
    tone: 'primary',
    category: 'device',
    categoryLabel: '设备',
    status: 'live',
    tags: ['ADB', 'USB', '无线调试'],
    page: 'devices'
  },
  {
    id: 'network-setup',
    title: '一键配网',
    description: '通过 USB ADB 或调试串口为刚烧录的板卡配置有线 DHCP 或 Wi-Fi，Wi-Fi 密码无需写入本机日志。',
    icon: 'wifi',
    tone: 'primary',
    category: 'device',
    categoryLabel: '设备',
    status: 'live',
    tags: ['USB ADB', 'Wi-Fi', 'DHCP'],
    page: 'network'
  },
  {
    id: 'firmware',
    title: '固件烧录',
    description: '按目标通道选择镜像、校验文件并生成烧录计划，烧录执行器将在后续接入。',
    icon: 'upload',
    tone: 'neutral',
    category: 'firmware',
    categoryLabel: '固件',
    status: 'placeholder',
    tags: ['烧录计划', 'SHA-256', 'ADB / CAN'],
    page: 'firmware'
  },
  {
    id: 'board',
    title: '板卡检测',
    description: '对齐 Studio 的板卡快照、USB 3.0、BMS、软件升级与四路 CAN 检查项。',
    icon: 'chip',
    tone: 'neutral',
    category: 'firmware',
    categoryLabel: '固件',
    status: 'placeholder',
    tags: ['快照', 'BMS', 'CAN'],
    page: 'board'
  },
  {
    id: 'serial',
    title: '串口终端',
    description: '预览串口连接配置与终端交互布局，驱动程序接入后用于实时收发日志。',
    icon: 'terminal',
    tone: 'neutral',
    category: 'debug',
    categoryLabel: '调试',
    status: 'placeholder',
    tags: ['串口', '115200', '终端'],
    page: 'serial'
  },
  {
    id: 'can',
    title: 'CAN 监视',
    description: '查看 ZLG CAN FD 连接参数、电机 ID 遥测表与零力矩通信安全提示。',
    icon: 'can',
    tone: 'neutral',
    category: 'debug',
    categoryLabel: '调试',
    status: 'placeholder',
    tags: ['CAN FD', 'ZLG', '电机遥测'],
    page: 'can'
  },
  {
    id: 'model3d',
    title: '3D 模型',
    description: '离线加载本地 URDF 与 STL / DAE / OBJ 网格，支持关节调节、视角切换与辅助显示。',
    icon: 'box',
    tone: 'primary',
    category: 'debug',
    categoryLabel: '调试',
    status: 'live',
    tags: ['URDF', 'STL / DAE / OBJ', '关节调节'],
    page: 'model3d'
  },
  {
    id: 'reports',
    title: '报告中心',
    description: '集中保存环境诊断报告与烧录计划，支持查看、定位文件与预览 JSON 内容。',
    icon: 'file',
    tone: 'primary',
    category: 'data',
    categoryLabel: '数据',
    status: 'live',
    tags: ['归档', 'JSON', '导出'],
    page: 'reports'
  },
  {
    id: 'logs',
    title: '操作日志',
    description: '查看本机 IPC 触发的诊断、扫描、报告和设置操作记录，并按级别与关键词筛选。',
    icon: 'logs',
    tone: 'primary',
    category: 'data',
    categoryLabel: '数据',
    status: 'live',
    tags: ['本机', '审计', '筛选'],
    page: 'logs'
  },
  {
    id: 'settings',
    title: '设置',
    description: '配置工作区目录、默认传输通道、启动页面与日志保留天数。',
    icon: 'sliders',
    tone: 'blue',
    category: 'system',
    categoryLabel: '系统',
    status: 'live',
    tags: ['工作区', '启动项', '日志'],
    page: 'settings'
  },
  {
    id: 'about',
    title: '关于',
    description: '查看应用版本、Electron / Chromium 运行时、数据目录与品牌来源说明。',
    icon: 'info',
    tone: 'blue',
    category: 'system',
    categoryLabel: '系统',
    status: 'live',
    tags: ['版本', '运行时', '来源'],
    page: 'about'
  },
  {
    id: 'package-upgrade',
    title: '软件包升级',
    description: '按软件包通道检查板端版本，并在确认后执行升级与复检。',
    icon: 'package',
    tone: 'blue',
    category: 'firmware',
    categoryLabel: '固件',
    status: 'planned',
    tags: ['版本比对', '升级', '复检'],
    roadmap: [
      '读取板端软件包快照与当前通道',
      '联网比对版本并展示差异',
      '执行升级并保留原始任务证据',
      '升级后自动复检 USB、BMS 与 CAN'
    ]
  },
  {
    id: 'network-diagnostics',
    title: '网络诊断',
    description: '检查本机网络连通性、代理设置与设备网络通道，定位升级和联网比对失败的原因。',
    icon: 'wifi',
    tone: 'blue',
    category: 'diagnose',
    categoryLabel: '诊断',
    status: 'planned',
    tags: ['连通性', '代理', 'DNS'],
    roadmap: [
      '检测本机与设备侧的网络连通性',
      '识别系统代理与环境变量代理',
      '展示 DNS 与目标服务可达性结果',
      '生成可保存的网络诊断报告'
    ]
  },
  {
    id: 'batch',
    title: '批量任务',
    description: '把诊断、检测、导出等操作编排成可复用的任务序列，适合产线与多台设备场景。',
    icon: 'layer',
    tone: 'blue',
    category: 'data',
    categoryLabel: '数据',
    status: 'planned',
    tags: ['任务编排', '产线', '复用'],
    roadmap: [
      '创建与保存任务模板',
      '按顺序执行并显示每个步骤的结果',
      '失败时保留现场并允许人工确认',
      '支持批量导出结构化报告'
    ]
  },
  {
    id: 'plugins',
    title: '插件市场',
    description: '为工具链增加第三方工具与站点配置，保持核心应用轻量、能力可扩展。',
    icon: 'sparkles',
    tone: 'blue',
    category: 'system',
    categoryLabel: '系统',
    status: 'planned',
    tags: ['扩展', '站点配置', '插件'],
    roadmap: [
      '浏览并安装经过签名的工具插件',
      '按站点配置设备与测试参数',
      '在工具箱中动态添加入口',
      '升级与回滚插件版本'
    ]
  }
]

export default defineComponent({
  name: 'ToolboxPage',
  components: { PageHeader, AppIcon },
  data() {
    return {
      tools: TOOLS,
      categories: [
        { value: 'all', label: '全部' },
        { value: 'diagnose', label: '诊断' },
        { value: 'device', label: '设备' },
        { value: 'firmware', label: '固件' },
        { value: 'debug', label: '调试' },
        { value: 'data', label: '数据' },
        { value: 'system', label: '系统' }
      ] as Category[],
      query: '',
      category: 'all',
      dialogVisible: false,
      selectedTool: null as ToolEntry | null
    }
  },
  computed: {
    filteredTools(): ToolEntry[] {
      const query = this.query.trim().toLowerCase()
      return this.tools.filter((tool) => {
        const matchesCategory = this.category === 'all' || tool.category === this.category
        if (!matchesCategory) return false
        if (!query) return true
        const haystack = [
          tool.title,
          tool.description,
          tool.categoryLabel,
          ...tool.tags,
          ...(tool.roadmap || [])
        ]
          .join(' ')
          .toLowerCase()
        return haystack.includes(query)
      })
    },
    counts(): Record<ToolStatus, number> {
      return this.tools.reduce(
        (result, tool) => {
          result[tool.status] += 1
          return result
        },
        { live: 0, placeholder: 0, planned: 0 } as Record<ToolStatus, number>
      )
    }
  },
  methods: {
    navigate(page: PageId): void {
      this.$emit('navigate', page)
    },
    openTool(tool: ToolEntry): void {
      if (tool.status === 'planned' || !tool.page) {
        this.selectedTool = tool
        this.dialogVisible = true
        return
      }
      this.navigate(tool.page)
    },
    actionLabel(tool: ToolEntry): string {
      if (tool.status === 'planned') return '查看规划'
      if (tool.status === 'placeholder') return '查看界面占位'
      return '打开工具'
    },
    statusLabel(status: ToolStatus): string {
      if (status === 'live') return '可使用'
      if (status === 'placeholder') return '界面占位'
      return '规划中'
    },
    statusPillClass(status: ToolStatus): string {
      if (status === 'live') return 'rp-pill--success'
      if (status === 'placeholder') return ''
      return 'rp-pill--info'
    },
    resetFilters(): void {
      this.query = ''
      this.category = 'all'
    }
  }
})
</script>

<style scoped>
.toolbox-bar {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 28px;
  padding: 22px 24px;
  margin-bottom: 16px;
  background: radial-gradient(circle at 95% -20%, rgba(10, 60, 150, 0.09), transparent 33%), #fff;
}

.toolbox-bar__summary {
  min-width: 0;
}

.toolbox-bar__title-line {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 5px;
}

.toolbox-bar__title-line h2 {
  margin: 0;
  color: var(--rp-ink);
  font-size: 19px;
  font-weight: 750;
  letter-spacing: -0.01em;
}

.toolbox-bar__title-line span {
  color: var(--rp-muted);
  font-size: 11.5px;
}

.toolbox-bar__counts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 12px;
}

.count-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 9px;
  color: var(--rp-muted);
  font-size: 10.5px;
  font-weight: 600;
  background: #f7fafb;
  border: 1px solid #e8eff3;
  border-radius: 7px;
}

.count-pill i {
  width: 5px;
  height: 5px;
  background: #8da3b3;
  border-radius: 50%;
}

.count-pill--live i {
  background: var(--rp-brand-500);
}

.count-pill--placeholder i {
  background: var(--rp-muted);
}

.count-pill--planned i {
  background: var(--rp-brand-400);
}

.toolbox-bar__controls {
  display: flex;
  flex: 0 0 450px;
  flex-direction: column;
  align-items: flex-end;
  gap: 12px;
}

.toolbox-search {
  width: 100%;
}

.category-switch {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 4px;
}

.category-switch :deep(.el-radio-button__inner) {
  height: 28px;
  padding: 5px 11px;
  line-height: 16px;
  border-radius: 8px !important;
  border-left: 1px solid #d7e2ea;
  box-shadow: none !important;
}

.category-switch :deep(.el-radio-button__original-radio:checked + .el-radio-button__inner) {
  border-color: var(--rp-brand-700);
}

.tool-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.tool-card {
  display: flex;
  flex-direction: column;
  padding: 18px 18px 0;
  overflow: hidden;
  transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease;
}

.tool-card.is-clickable {
  cursor: pointer;
}

.tool-card.is-clickable:hover {
  transform: translateY(-3px);
  border-color: #c6d7f3;
  box-shadow: 0 16px 36px rgba(16, 42, 67, 0.09);
}

.tool-card.is-planned {
  background: linear-gradient(180deg, #fff 0%, #fbfcfe 100%);
}

.tool-card__top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.tool-card__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 44px;
  height: 44px;
  border-radius: 13px;
}

.tool-card__icon.tone-primary {
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
}

.tool-card__icon.tone-neutral {
  color: var(--rp-muted);
  background: #f2f4f8;
}

.tool-card__icon.tone-blue {
  color: var(--rp-brand-600);
  background: var(--rp-brand-50);
}

.status-dot {
  width: 5px;
  height: 5px;
  background: currentColor;
  border-radius: 50%;
}

.tool-card__content {
  flex: 1;
  padding-top: 14px;
}

.tool-card__category {
  color: var(--rp-brand-700);
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.tool-card.is-placeholder .tool-card__category {
  color: var(--rp-muted);
}

.tool-card.is-planned .tool-card__category {
  color: var(--rp-brand-600);
}

.tool-card h3 {
  margin: 5px 0 6px;
  color: var(--rp-ink);
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.01em;
}

.tool-card p {
  margin: 0;
  color: var(--rp-muted);
  font-size: 11.5px;
  line-height: 1.75;
}

.tool-card__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 14px;
}

.tool-card__tags span {
  padding: 3px 7px;
  color: #6d8293;
  font-size: 9.5px;
  background: #f5f8fa;
  border: 1px solid #eaf1f5;
  border-radius: 6px;
}

.tool-card__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: calc(100% + 36px);
  margin: 15px -18px 0;
  padding: 11px 18px;
  color: var(--rp-brand-700);
  font-size: 11.5px;
  font-weight: 700;
  text-align: left;
  background: #ffffff;
  border: 0;
  border-top: 1px solid #edf3f5;
  transition: color 0.18s ease, background-color 0.18s ease;
}

.tool-card:hover .tool-card__footer {
  color: var(--rp-brand-600);
  background: #f4f7fd;
}

.tool-card.is-placeholder .tool-card__footer {
  color: var(--rp-muted);
  background: #f8f9fc;
}

.tool-card.is-placeholder:hover .tool-card__footer {
  background: #f1f3f8;
}

.tool-card.is-planned .tool-card__footer {
  color: var(--rp-brand-600);
  background: var(--rp-brand-50);
}

.is-planned .tool-card__icon {
  opacity: 0.85;
}

.empty-card {
  padding: 20px;
}

.plan-dialog__head {
  display: flex;
  align-items: center;
  gap: 13px;
}

.plan-dialog__head h3 {
  margin: 0;
  color: var(--rp-ink);
  font-size: 17px;
  font-weight: 700;
}

.plan-dialog__head span {
  color: var(--rp-muted);
  font-size: 11px;
}

.plan-dialog__description {
  margin: 16px 0;
  color: var(--rp-text);
  font-size: 12.5px;
  line-height: 1.8;
}

.plan-dialog__roadmap {
  padding: 14px 16px;
  background: #f8fbfc;
  border: 1px solid #e9f1f5;
  border-radius: 12px;
}

.plan-dialog__roadmap ul {
  display: grid;
  gap: 10px;
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
}

.plan-dialog__roadmap li {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  color: var(--rp-text);
  font-size: 12px;
  line-height: 1.6;
}

.plan-dialog__roadmap li span {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 20px;
  height: 20px;
  margin-top: 1px;
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
  border-radius: 6px;
}

.plan-dialog .rp-notice {
  margin-top: 14px;
}

@media (max-width: 1380px) {
  .tool-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .toolbox-bar {
    align-items: stretch;
    flex-direction: column;
    gap: 18px;
  }

  .toolbox-bar__controls {
    flex: none;
    align-items: flex-start;
    width: 100%;
  }

  .category-switch {
    justify-content: flex-start;
  }

  .toolbox-search {
    max-width: 440px;
  }
}

@media (max-width: 900px) {
  .tool-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
