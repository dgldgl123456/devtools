import type { PageId } from '@shared/types'

export interface NavItem {
  id: PageId
  label: string
  caption: string
  icon: string
  status?: 'live'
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
        id: 'env',
        label: '环境诊断',
        caption: '检查本机工具链',
        icon: 'env',
        status: 'live'
      }
    ]
  },
  {
    label: '功能',
    items: [
      {
        id: 'network',
        label: '一键配网',
        caption: 'USB ADB / 串口配置网络',
        icon: 'wifi',
        status: 'live'
      },
      {
        id: 'model3d',
        label: '真机调试',
        caption: 'USB / SSH 连接与 3D 模型调试',
        icon: 'box',
        status: 'live'
      },
      {
        id: 'imu',
        label: 'IMU 调试',
        caption: '姿态角、角速度与加速度',
        icon: 'activity',
        status: 'live'
      },
      {
        id: 'kb',
        label: '知识库',
        caption: '电机协议与 IMU 协议文档',
        icon: 'book',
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
