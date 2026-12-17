<template>
  <div class="page-view about-page">
    <PageHeader
      eyebrow="ABOUT"
      title="关于"
      description="RoboParty 工具链助手是一个独立的 Electron 桌面应用，品牌标识来自 RoboParty Studio，配色遵循 RoboParty VI 2.0 的品牌蓝、黑白与留白原则。"
    >
      <template #actions>
        <el-button @click="openLocation(dataPaths.userData)">
          打开数据目录
        </el-button>
        <el-button type="primary" @click="navigate('env')">
          环境诊断
        </el-button>
      </template>
    </PageHeader>

    <section class="about-hero">
      <div class="about-hero__texture"></div>
      <div class="about-hero__brand">
        <img :src="logo" alt="ROBOPARTY" />
        <span>TOOLCHAIN ASSISTANT</span>
      </div>
      <div class="about-hero__copy">
        <div class="about-hero__eyebrow">
          <span></span>
          ROBOPARTY DESKTOP TOOLCHAIN
        </div>
        <h2>把工具链收进一个<br />桌面工作台。</h2>
        <p>
          一个面向机器人开发流程的本地桌面助手：从环境诊断、设备连接，到固件烧录计划、报告归档与操作日志，
          把分散在终端里的步骤组织成可追溯的界面。
        </p>
        <div class="about-hero__chips">
          <span class="version-chip">v{{ appInfo ? appInfo.version : '0.5.1' }}</span>
          <span>Electron</span>
          <span>TypeScript</span>
          <span>Vue 3</span>
          <span>Element Plus</span>
          <span>three.js</span>
        </div>
      </div>
      <div class="about-hero__badge">
        <span class="badge-ring">
          <span class="badge-dot"></span>
          LOCAL
        </span>
        <small>{{ appInfo && appInfo.isPackaged ? 'PACKAGED' : 'DEVELOPMENT' }} BUILD</small>
      </div>
    </section>

    <div class="about-grid">
      <section class="rp-card runtime-card">
        <div class="rp-card__head">
          <div>
            <p class="rp-section-label">RUNTIME</p>
            <h3 class="rp-card__title">构建与运行时</h3>
            <p class="rp-card__subtitle">当前桌面进程实际使用的 Electron 与 Chromium 版本。</p>
          </div>
          <span class="rp-pill">{{ appInfo ? `${appInfo.platform}-${appInfo.arch}` : '—' }}</span>
        </div>
        <div class="rp-card__body runtime-card__body">
          <div class="rp-kv">
            <div v-for="item in runtimeItems" :key="item.label" class="rp-kv__row">
              <span class="rp-kv__key">{{ item.label }}</span>
              <span class="rp-kv__value mono">{{ item.value }}</span>
            </div>
          </div>
        </div>
      </section>

      <section class="rp-card stack-card">
        <div class="rp-card__head">
          <div>
            <p class="rp-section-label">STACK</p>
            <h3 class="rp-card__title">技术栈</h3>
            <p class="rp-card__subtitle">主进程、预加载脚本与渲染进程按 Electron 安全边界拆分。</p>
          </div>
        </div>
        <div class="rp-card__body stack-card__body">
          <div class="stack-list">
            <div v-for="item in stack" :key="item.name" class="stack-item">
              <span class="stack-item__icon"><AppIcon :name="item.icon" :size="16" /></span>
              <div>
                <strong>{{ item.name }}</strong>
                <span>{{ item.role }}</span>
              </div>
            </div>
          </div>
          <div class="stack-tags">
            <el-tag v-for="tag in tags" :key="tag" size="small" type="info">{{ tag }}</el-tag>
          </div>
        </div>
      </section>

      <section class="rp-card paths-card">
        <div class="rp-card__head">
          <div>
            <p class="rp-section-label">LOCAL DATA</p>
            <h3 class="rp-card__title">本机数据</h3>
            <p class="rp-card__subtitle">报告、日志与设置都位于当前用户的应用数据目录。</p>
          </div>
        </div>
        <div class="rp-card__body paths-card__body">
          <div v-for="item in dataLocations" :key="item.label" class="data-location">
            <div class="data-location__copy">
              <span>{{ item.label }}</span>
              <code :title="item.path">{{ item.path || '尚未初始化' }}</code>
            </div>
            <el-button
              text
              :disabled="!item.path"
              @click="openLocation(item.path)"
            >
              打开
            </el-button>
          </div>
        </div>
      </section>

      <section class="rp-card boundary-card">
        <div class="rp-card__head">
          <div>
            <p class="rp-section-label">SCOPE</p>
            <h3 class="rp-card__title">功能边界</h3>
            <p class="rp-card__subtitle">明确区分已经接入本机能力的功能与界面占位。</p>
          </div>
        </div>
        <div class="rp-card__body boundary-card__body">
          <div class="boundary-column boundary-column--live">
            <div class="boundary-column__title">
              <span><AppIcon name="check" :size="14" /></span>
              已接入本机能力
            </div>
            <ul>
              <li v-for="item in liveFeatures" :key="item">{{ item }}</li>
            </ul>
          </div>
          <div class="boundary-column boundary-column--placeholder">
            <div class="boundary-column__title">
              <span><AppIcon name="info" :size="14" /></span>
              界面占位 / 规划中
            </div>
            <ul>
              <li v-for="item in placeholderFeatures" :key="item">{{ item }}</li>
            </ul>
          </div>
        </div>
      </section>
    </div>

    <section class="about-footer rp-card">
      <div class="about-footer__brand">
        <img :src="logo" alt="ROBOPARTY" />
        <div>
          <strong>RoboParty 工具链助手</strong>
          <span>独立 Electron 实现 · 不调用 Studio 的真实执行器</span>
        </div>
      </div>
      <div class="about-footer__meta">
        <span>品牌标识与视觉来源：RoboParty Studio · 配色依据 RoboParty VI 2.0</span>
        <span>Electron {{ appInfo ? appInfo.versions.electron : '—' }} · Chromium {{ appInfo ? appInfo.versions.chrome : '—' }}</span>
      </div>
    </section>
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import type { PageId } from '@shared/types'
import AppIcon from '../components/AppIcon.vue'
import PageHeader from '../components/PageHeader.vue'
import logo from '../assets/roboparty.png'
import { store, toErrorMessage } from '../store'

interface StackItem {
  name: string
  role: string
  icon: string
}

export default defineComponent({
  name: 'AboutPage',
  components: { PageHeader, AppIcon },
  data() {
    return {
      logo,
      stack: [
        { name: 'Electron', role: '桌面容器、窗口、对话框与系统集成', icon: 'monitor' },
        { name: 'Vue 3 + Element Plus', role: '界面组件、表单、表格、弹窗与消息反馈', icon: 'layer' },
        { name: 'TypeScript', role: '共享类型、主进程逻辑与 Vue 页面脚本', icon: 'file' },
        { name: 'three.js + urdf-loader', role: '本地 URDF 解析、网格加载与 WebGL 渲染', icon: 'box' },
        { name: 'electron-vite', role: '主进程、预加载与渲染端构建', icon: 'package' },
        { name: 'GSAP', role: '板卡网络列表的轻量入场与反馈动效', icon: 'activity' }
      ] as StackItem[],
      tags: [
        'IPC Context Bridge',
        'Sandboxed Preload',
        'Single Instance',
        'Local JSON Store',
        'GSAP Motion',
        'No Remote Assets'
      ],
      liveFeatures: [
        '环境诊断：Node.js、npm、Git、ADB、Python、.NET、pnpm、VS Code',
        'ADB 设备扫描、无线地址连接与断开',
        'USB ADB / 调试串口一键配网：有线 DHCP 与 Wi-Fi 扫描、连接、状态回读',
        '报告归档、预览、定位与删除',
        '操作日志查看、筛选与清空',
        '设置持久化与本机目录打开',
        '固件文件选择与 SHA-256 校验',
        '本地 URDF 渲染（STL / DAE / OBJ + 基础几何体）、关节调节与姿态复制'
      ],
      placeholderFeatures: [
        '固件烧录执行器',
        '串口端口枚举、连接与实时终端',
        'ZLG CAN FD 适配器通道与电机遥测',
        '板卡检测执行器与板端 TUI 调用',
        '软件包升级、网络诊断、批量任务与插件市场'
      ]
    }
  },
  computed: {
    appInfo() {
      return store.appInfo
    },
    runtimeItems(): Array<{ label: string; value: string }> {
      const info = this.appInfo
      if (!info) return []
      return [
        { label: '应用版本', value: info.version },
        { label: 'Electron', value: info.versions.electron },
        { label: 'Chromium', value: info.versions.chrome },
        { label: 'Node.js', value: info.versions.node },
        { label: 'V8', value: info.versions.v8 },
        { label: '平台', value: `${info.platform} · ${info.arch}` }
      ]
    },
    dataPaths(): { userData: string; logs: string; reports: string; settings: string } {
      const paths = store.appInfo?.paths
      return {
        userData: paths?.userData || '',
        logs: paths?.logs || '',
        reports: paths?.reports || '',
        settings: paths?.settings || ''
      }
    },
    dataLocations(): Array<{ label: string; path: string }> {
      return [
        { label: '应用数据目录', path: this.dataPaths.userData },
        { label: '日志目录', path: this.dataPaths.logs },
        { label: '报告目录', path: this.dataPaths.reports },
        { label: '设置文件', path: this.dataPaths.settings }
      ]
    }
  },
  methods: {
    navigate(page: PageId): void {
      this.$emit('navigate', page)
    },
    async openLocation(path: string): Promise<void> {
      if (!path) return
      try {
        const error = await window.toolchain.openPath(path)
        if (error) this.$message.error(error)
      } catch (error) {
        this.$message.error(toErrorMessage(error))
      }
    }
  }
})
</script>

<style scoped>
.about-hero {
  position: relative;
  display: flex;
  align-items: center;
  gap: 30px;
  min-height: 300px;
  padding: 32px 34px;
  overflow: hidden;
  color: #fff;
  background: radial-gradient(circle at 87% 15%, rgba(10, 60, 150, 0.28), transparent 32%),
    radial-gradient(circle at 8% 110%, rgba(10, 60, 150, 0.38), transparent 40%),
    linear-gradient(120deg, #03122d 0%, #061d4a 48%, #0a3c96 100%);
  border: 1px solid rgba(255, 255, 255, 0.07);
  border-radius: var(--rp-radius-xl);
  box-shadow: 0 22px 55px rgba(9, 37, 55, 0.18);
}

.about-hero__texture {
  position: absolute;
  inset: 0;
  background-image: linear-gradient(rgba(255, 255, 255, 0.03) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255, 255, 255, 0.03) 1px, transparent 1px);
  background-size: 38px 38px;
  mask-image: linear-gradient(90deg, #000, transparent 72%);
}

.about-hero::after {
  position: absolute;
  top: -120px;
  right: 90px;
  width: 280px;
  height: 280px;
  content: '';
  border: 1px solid rgba(198, 215, 243, 0.14);
  border-radius: 50%;
  box-shadow: 0 0 0 28px rgba(198, 215, 243, 0.028), 0 0 0 61px rgba(198, 215, 243, 0.017);
}

.about-hero__brand {
  position: relative;
  z-index: 1;
  display: flex;
  flex: 0 0 250px;
  flex-direction: column;
  align-items: center;
  padding: 26px 20px 22px;
  background: #fff;
  border-radius: 20px;
  box-shadow: 0 26px 62px rgba(0, 0, 0, 0.26);
}

.about-hero__brand img {
  display: block;
  width: 204px;
  height: auto;
}

.about-hero__brand span {
  margin-top: 10px;
  color: #6d7d8a;
  font-size: 8.5px;
  font-weight: 700;
  letter-spacing: 0.22em;
}

.about-hero__copy {
  position: relative;
  z-index: 1;
  flex: 1;
  min-width: 0;
}

.about-hero__eyebrow {
  display: flex;
  align-items: center;
  gap: 8px;
  color: #c6d7f3;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.19em;
}

.about-hero__eyebrow span {
  width: 19px;
  height: 2px;
  background: #c6d7f3;
  border-radius: 99px;
}

.about-hero__copy h2 {
  margin: 13px 0 11px;
  color: #fff;
  font-size: 35px;
  font-weight: 750;
  line-height: 1.3;
  letter-spacing: -0.025em;
}

.about-hero__copy p {
  max-width: 610px;
  margin: 0;
  color: #b5ced9;
  font-size: 12px;
  line-height: 1.9;
}

.about-hero__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 18px;
}

.about-hero__chips span {
  padding: 4px 9px;
  color: #c7dde6;
  font-size: 10px;
  font-weight: 600;
  background: rgba(255, 255, 255, 0.055);
  border: 1px solid rgba(255, 255, 255, 0.09);
  border-radius: 7px;
}

.about-hero__chips .version-chip {
  color: #082f75;
  background: #e4ecfa;
  border-color: #e4ecfa;
  font-family: var(--rp-font-mono);
}

.about-hero__badge {
  position: relative;
  z-index: 1;
  display: flex;
  flex: none;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  align-self: flex-start;
}

.badge-ring {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 9px;
  color: #c6d7f3;
  font-family: var(--rp-font-mono);
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.08em;
  background: rgba(10, 60, 150, 0.1);
  border: 1px solid rgba(198, 215, 243, 0.16);
  border-radius: 7px;
}

.badge-dot {
  width: 5px;
  height: 5px;
  background: #c6d7f3;
  border-radius: 50%;
  animation: rp-dot-pulse 1.6s ease-in-out infinite;
}

.about-hero__badge small {
  color: #6f91a5;
  font-family: var(--rp-font-mono);
  font-size: 8px;
  letter-spacing: 0.12em;
}

.about-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 16px;
  margin-top: 16px;
}

.runtime-card__body,
.stack-card__body,
.paths-card__body,
.boundary-card__body {
  padding-top: 15px;
}

.runtime-card__body .rp-kv__row {
  padding: 3px 0;
}

.runtime-card__body .rp-kv__value {
  font-weight: 500;
}

.stack-list {
  display: grid;
  gap: 12px;
}

.stack-item {
  display: flex;
  align-items: flex-start;
  gap: 9px;
}

.stack-item__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 28px;
  height: 28px;
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
  border-radius: 9px;
}

.stack-item strong {
  display: block;
  color: var(--rp-ink);
  font-size: 11.5px;
  font-weight: 700;
}

.stack-item span:not(.stack-item__icon) {
  display: block;
  margin-top: 1px;
  color: var(--rp-muted);
  font-size: 10.5px;
  line-height: 1.55;
}

.stack-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 14px;
}

.stack-tags .el-tag {
  height: 22px;
  padding: 0 8px;
  line-height: 20px;
  font-family: var(--rp-font-mono);
  font-size: 8.5px;
  font-weight: 500;
}

.paths-card__body {
  display: grid;
  gap: 2px;
}

.data-location {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 0;
  border-bottom: 1px solid #eef3f6;
}

.data-location:last-child {
  border-bottom: 0;
}

.data-location__copy {
  min-width: 0;
}

.data-location__copy span {
  display: block;
  color: var(--rp-faint);
  font-size: 9.5px;
  font-weight: 600;
}

.data-location__copy code {
  display: block;
  max-width: 360px;
  margin-top: 2px;
  overflow: hidden;
  padding: 0;
  color: #58788d;
  font-size: 9.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
  background: transparent;
}

.data-location .el-button {
  flex: none;
  padding: 2px 0;
  font-size: 10.5px;
}

.boundary-card {
  grid-column: 1 / -1;
}

.boundary-card__body {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 24px;
}

.boundary-column__title {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 11px;
  color: var(--rp-ink);
  font-size: 12px;
  font-weight: 700;
}

.boundary-column__title > span {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 8px;
}

.boundary-column--live .boundary-column__title > span {
  color: var(--rp-brand-700);
  background: var(--rp-brand-soft);
}

.boundary-column--placeholder .boundary-column__title > span {
  color: var(--rp-muted);
  background: #f2f4f8;
}

.boundary-column ul {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.boundary-column li {
  position: relative;
  padding-left: 13px;
  color: var(--rp-muted);
  font-size: 10.5px;
  line-height: 1.65;
}

.boundary-column li::before {
  position: absolute;
  top: 7px;
  left: 0;
  width: 4px;
  height: 4px;
  content: '';
  background: #8fb0e8;
  border-radius: 50%;
}

.boundary-column--placeholder li::before {
  background: #d0a04b;
}

.about-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 18px 22px;
  margin-top: 16px;
}

.about-footer__brand {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}

.about-footer__brand img {
  display: block;
  width: 102px;
  height: auto;
  padding: 6px 9px;
  background: #fff;
  border: 1px solid #e9f0f4;
  border-radius: 9px;
}

.about-footer__brand strong {
  display: block;
  color: var(--rp-ink);
  font-size: 12px;
  font-weight: 700;
}

.about-footer__brand span {
  display: block;
  margin-top: 2px;
  color: var(--rp-muted);
  font-size: 10px;
}

.about-footer__meta {
  display: grid;
  gap: 3px;
  flex: none;
  color: var(--rp-faint);
  font-size: 9.5px;
  text-align: right;
}

@media (max-width: 1280px) {
  .about-hero {
    align-items: flex-start;
    flex-wrap: wrap;
  }

  .about-hero__brand {
    flex-basis: 210px;
  }

  .about-hero__brand img {
    width: 170px;
  }

  .about-hero__badge {
    display: none;
  }
}

@media (max-width: 1000px) {
  .about-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .boundary-card {
    grid-column: auto;
  }

  .about-footer {
    align-items: flex-start;
    flex-direction: column;
  }

  .about-footer__meta {
    text-align: left;
  }
}

@media (max-width: 680px) {
  .about-hero {
    flex-direction: column;
  }

  .about-hero__copy h2 {
    font-size: 28px;
  }

  .boundary-card__body {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
