import type { PageId } from '@shared/types'

export interface NavItem {
  id: PageId
  label: string
  caption: string
  icon: string
  placeholder?: boolean
  status?: 'live' | 'placeholder'
}

export interface NavGroup {
  label: string
  items: NavItem[]
}

export const navGroups: NavGroup[] = [
  {
    label: '工作区',
    items: [
      {
        id: 'dashboard',
        label: '工作台',
        caption: '总览与快速开始',
        icon: 'dashboard',
        status: 'live'
      },
      {
        id: 'env',
        label: '环境诊断',
        caption: '检查本机工具链',
        icon: 'env',
        status: 'live'
      },
      {
        id: 'toolbox',
        label: '工具箱',
        caption: '能力入口与模块目录',
        icon: 'toolbox',
        status: 'live'
      }
    ]
  },
  {
    label: '设备与固件',
    items: [
      {
        id: 'devices',
        label: '设备连接',
        caption: 'ADB / 串口 / CAN FD',
        icon: 'plug',
        status: 'live'
      },
      {
        id: 'board-connect',
        label: '板卡连接',
        caption: '保存板卡无线 IP 并连接',
        icon: 'link',
        status: 'live'
      },
      {
        id: 'network',
        label: '一键配网',
        caption: 'USB ADB / 串口配置网络',
        icon: 'wifi',
        status: 'live'
      },
      {
        id: 'firmware',
        label: '固件烧录',
        caption: '烧录向导与计划',
        icon: 'upload',
        placeholder: true,
        status: 'placeholder'
      },
      {
        id: 'serial',
        label: '串口终端',
        caption: '连接配置与输出',
        icon: 'terminal',
        placeholder: true,
        status: 'placeholder'
      },
      {
        id: 'can',
        label: 'CAN 监视',
        caption: '电机遥测与安全',
        icon: 'can',
        placeholder: true,
        status: 'placeholder'
      },
      {
        id: 'board',
        label: '板卡检测',
        caption: 'Studio 检查项',
        icon: 'chip',
        placeholder: true,
        status: 'placeholder'
      }
    ]
  },
  {
    label: '资源',
    items: [
      {
        id: 'model3d',
        label: '3D 模型',
        caption: 'URDF 渲染与关节调节',
        icon: 'box',
        status: 'live'
      },
      {
        id: 'reports',
        label: '报告中心',
        caption: '归档与预览',
        icon: 'file',
        status: 'live'
      }
    ]
  },
  {
    label: '系统',
    items: [
      {
        id: 'logs',
        label: '操作日志',
        caption: '本机操作记录',
        icon: 'logs',
        status: 'live'
      },
      {
        id: 'settings',
        label: '设置',
        caption: '启动与数据选项',
        icon: 'sliders',
        status: 'live'
      },
      {
        id: 'about',
        label: '关于',
        caption: '版本与本机信息',
        icon: 'info',
        status: 'live'
      }
    ]
  }
]

export const allNavItems: NavItem[] = navGroups.reduce<NavItem[]>(
  (items, group) => [...items, ...group.items],
  []
)

export const pageLabels: Record<PageId, string> = allNavItems.reduce(
  (labels, item) => ({ ...labels, [item.id]: item.label }),
  {} as Record<PageId, string>
)
