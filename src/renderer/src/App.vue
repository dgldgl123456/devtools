<template>
  <div v-if="booting" class="boot-screen">
    <div class="boot-screen__glow"></div>
    <div class="boot-card">
      <div class="boot-card__logo">
        <img :src="logo" alt="ROBOPARTY" />
      </div>
      <div class="boot-card__eyebrow">TOOLCHAIN ASSISTANT</div>
      <div class="boot-card__title">正在准备本机工具链</div>
      <div class="boot-card__track"><span></span></div>
      <div class="boot-card__hint">读取配置 · 准备运行环境</div>
    </div>
  </div>

  <div v-else class="app-shell">
    <aside class="sidebar">
      <div class="brand">
        <div class="brand__card">
          <img class="brand__logo" :src="logo" alt="ROBOPARTY" />
          <div class="brand__caption">TOOLCHAIN ASSISTANT</div>
        </div>
      </div>

      <nav class="nav" aria-label="功能导航">
        <div v-for="group in navGroups" :key="group.label" class="nav-group">
          <div class="nav-group__label">{{ group.label }}</div>
          <button
            v-for="item in group.items"
            :key="item.id"
            class="nav-item"
            :class="{ 'is-active': item.id === activePage }"
            :title="item.caption"
            :aria-current="item.id === activePage ? 'page' : undefined"
            @click="handleNavigate(item.id)"
          >
            <span class="nav-item__icon">
              <AppIcon :name="item.icon" :size="17" :stroke-width="1.7" />
            </span>
            <span class="nav-item__label">{{ item.label }}</span>
            <span
              v-if="item.id === 'env' && envNeedsAttention"
              class="nav-item__dot nav-item__dot--warn"
              title="有必装工具需要处理"
            ></span>
            <span
              v-else-if="item.id === 'env' && envData"
              class="nav-item__dot nav-item__dot--ok"
              title="必装工具已就绪"
            ></span>
          </button>
        </div>
      </nav>

      <div class="sidebar__footer">
        <button class="side-status" type="button" @click="handleNavigate('env')">
          <div class="side-status__top">
            <span
              class="side-status__dot"
              :class="{
                'is-loading': envLoading,
                'is-warning': envNeedsAttention,
                'is-ready': envData && !envNeedsAttention
              }"
            ></span>
            <span class="side-status__title">本机工具链</span>
            <span class="side-status__value">{{ envSummary }}</span>
          </div>
          <div class="side-status__track">
            <span :style="{ width: `${envPercent}%` }"></span>
          </div>
          <div class="side-status__hint">{{ envHint }}</div>
        </button>
      </div>
    </aside>

    <div class="workspace">
      <main ref="workspaceScroll" class="workspace__scroll">
        <keep-alive include="Model3DPage">
          <component :is="currentComponent" :key="activePage" @navigate="handleNavigate" />
        </keep-alive>
      </main>
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import type { PageId } from '@shared/types'
import AppIcon from './components/AppIcon.vue'
import logo from './assets/roboparty.png'
import { navGroups } from './navigation'
import AboutPage from './pages/AboutPage.vue'
import BoardConnectPage from './pages/BoardConnectPage.vue'
import BoardPage from './pages/BoardPage.vue'
import CanMonitorPage from './pages/CanMonitorPage.vue'
import DashboardPage from './pages/DashboardPage.vue'
import DevicePage from './pages/DevicePage.vue'
import EnvironmentPage from './pages/EnvironmentPage.vue'
import FirmwarePage from './pages/FirmwarePage.vue'
import LogsPage from './pages/LogsPage.vue'
import Model3DPage from './pages/Model3DPage.vue'
import NetworkPage from './pages/NetworkPage.vue'
import ReportsPage from './pages/ReportsPage.vue'
import SerialConsolePage from './pages/SerialConsolePage.vue'
import SettingsPage from './pages/SettingsPage.vue'
import ToolboxPage from './pages/ToolboxPage.vue'
import { goTo, loadInitialData, store } from './store'

const PAGE_COMPONENTS: Record<PageId, string> = {
  dashboard: 'DashboardPage',
  env: 'EnvironmentPage',
  toolbox: 'ToolboxPage',
  devices: 'DevicePage',
  'board-connect': 'BoardConnectPage',
  network: 'NetworkPage',
  firmware: 'FirmwarePage',
  serial: 'SerialConsolePage',
  can: 'CanMonitorPage',
  board: 'BoardPage',
  model3d: 'Model3DPage',
  reports: 'ReportsPage',
  logs: 'LogsPage',
  settings: 'SettingsPage',
  about: 'AboutPage'
}

export default defineComponent({
  name: 'App',
  components: {
    AppIcon,
    DashboardPage,
    EnvironmentPage,
    ToolboxPage,
    DevicePage,
    BoardConnectPage,
    NetworkPage,
    FirmwarePage,
    SerialConsolePage,
    CanMonitorPage,
    BoardPage,
    Model3DPage,
    ReportsPage,
    LogsPage,
    SettingsPage,
    AboutPage
  },
  data() {
    return {
      logo,
      navGroups
    }
  },
  computed: {
    booting(): boolean {
      return store.booting
    },
    activePage(): PageId {
      return store.activePage
    },
    currentComponent(): string {
      return PAGE_COMPONENTS[this.activePage]
    },
    envData() {
      return store.env.data
    },
    envLoading(): boolean {
      return store.env.loading
    },
    envError(): string | null {
      return store.env.error
    },
    envNeedsAttention(): boolean {
      return !!this.envData && this.envData.requiredReady < this.envData.requiredTotal
    },
    envSummary(): string {
      if (this.envLoading) return '检测中…'
      if (this.envError && !this.envData) return '检测失败'
      if (!this.envData) return '待诊断'
      return `必装 ${this.envData.requiredReady}/${this.envData.requiredTotal}`
    },
    envPercent(): number {
      if (!this.envData) return this.envLoading ? 38 : 0
      return this.envData.score
    },
    envHint(): string {
      if (this.envLoading) return '正在扫描 PATH 与工具版本'
      if (this.envError && !this.envData) return '点击进入环境诊断重试'
      if (!this.envData) return '点击查看环境诊断'
      if (this.envNeedsAttention) return '有必装工具需要处理'
      return '核心工具链已就绪'
    }
  },
  watch: {
    activePage(): void {
      this.$nextTick(() => {
        const scroller = this.$refs.workspaceScroll as HTMLElement | undefined
        if (scroller) scroller.scrollTop = 0
      })
    }
  },
  mounted() {
    void loadInitialData()
  },
  methods: {
    handleNavigate(page: PageId): void {
      goTo(page)
    }
  }
})
</script>

<style scoped>
.boot-screen {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  overflow: hidden;
  color: #dce8fa;
  background: radial-gradient(circle at 22% 14%, rgba(255, 255, 255, 0.16), transparent 38%),
    radial-gradient(circle at 82% 78%, rgba(143, 176, 232, 0.18), transparent 35%),
    linear-gradient(135deg, #03122d 0%, #061d4a 48%, #0a3c96 100%);
}

.boot-screen::before {
  position: absolute;
  inset: 0;
  content: '';
  background-image: linear-gradient(rgba(255, 255, 255, 0.028) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255, 255, 255, 0.028) 1px, transparent 1px);
  background-size: 44px 44px;
  mask-image: radial-gradient(circle at center, #000 0%, transparent 78%);
}

.boot-screen__glow {
  position: absolute;
  width: 520px;
  height: 520px;
  background: rgba(143, 176, 232, 0.18);
  filter: blur(100px);
  border-radius: 50%;
}

.boot-card {
  position: relative;
  z-index: 1;
  width: 360px;
  padding: 28px 32px 26px;
  text-align: center;
}

.boot-card__logo {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 88px;
  margin-bottom: 22px;
  padding: 14px 20px;
  background: #fff;
  border-radius: 20px;
  box-shadow: 0 26px 70px rgba(0, 0, 0, 0.26);
}

.boot-card__logo img {
  display: block;
  width: 172px;
  height: auto;
}

.boot-card__eyebrow {
  color: var(--rp-brand-200);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.24em;
}

.boot-card__title {
  margin-top: 9px;
  color: #fff;
  font-size: 19px;
  font-weight: 650;
  letter-spacing: 0.01em;
}

.boot-card__track {
  height: 3px;
  margin: 24px 18px 14px;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.14);
  border-radius: 99px;
}

.boot-card__track span {
  display: block;
  width: 46%;
  height: 100%;
  background: linear-gradient(90deg, var(--rp-brand-300), #fff);
  border-radius: 99px;
  animation: boot-progress 1.25s ease-in-out infinite;
}

.boot-card__hint {
  color: #a9bedf;
  font-size: 11.5px;
  letter-spacing: 0.04em;
}

.app-shell {
  display: flex;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: var(--rp-bg);
}

.sidebar {
  position: relative;
  z-index: 4;
  display: flex;
  flex: 0 0 var(--rp-sidebar-width);
  flex-direction: column;
  width: var(--rp-sidebar-width);
  height: 100%;
  overflow: hidden;
  background: radial-gradient(circle at 18% 0%, rgba(255, 255, 255, 0.16), transparent 34%),
    linear-gradient(180deg, #0a3c96 0%, #082f75 56%, #061f52 100%);
  box-shadow: 12px 0 40px rgba(4, 22, 64, 0.18);
}

.sidebar::before {
  position: absolute;
  inset: 0;
  pointer-events: none;
  content: '';
  background-image: linear-gradient(rgba(255, 255, 255, 0.028) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255, 255, 255, 0.028) 1px, transparent 1px);
  background-size: 36px 36px;
  mask-image: linear-gradient(to bottom, #000, transparent 46%);
}

.brand {
  position: relative;
  z-index: 1;
  padding: 18px 16px 0;
}

.brand__card {
  padding: 15px 14px 11px;
  text-align: center;
  background: #fff;
  border: 1px solid rgba(255, 255, 255, 0.6);
  border-radius: 18px;
  box-shadow: 0 18px 42px rgba(1, 14, 24, 0.24);
}

.brand__logo {
  display: block;
  width: 168px;
  height: auto;
  margin: 0 auto 8px;
}

.brand__caption {
  color: var(--rp-brand-700);
  font-size: 8.5px;
  font-weight: 700;
  letter-spacing: 0.19em;
}

.nav {
  position: relative;
  z-index: 1;
  flex: 1;
  min-height: 0;
  padding: 4px 0 10px;
  overflow-x: hidden;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: rgba(255, 255, 255, 0.13) transparent;
}

.nav::-webkit-scrollbar {
  width: 4px;
}

.nav::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.14);
  border: 0;
}

.nav-group {
  margin-top: 8px;
}

.nav-group__label {
  padding: 0 28px 5px;
  color: rgba(255, 255, 255, 0.65);
  font-size: 9.5px;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: 0.17em;
}

.nav-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 11px;
  width: calc(100% - 28px);
  min-height: 36px;
  margin: 1px 14px;
  padding: 7px 13px;
  color: rgba(255, 255, 255, 0.76);
  font-size: 12.5px;
  font-weight: 600;
  text-align: left;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 11px;
  outline: none;
  transition: color 0.18s ease, background-color 0.18s ease, border-color 0.18s ease,
    box-shadow 0.18s ease, transform 0.18s ease;
}

.nav-item:hover {
  color: #fff;
  background: rgba(255, 255, 255, 0.09);
}

.nav-item:focus-visible {
  border-color: rgba(255, 255, 255, 0.55);
}

.nav-item.is-active {
  color: var(--rp-brand-700);
  background: #fff;
  border-color: rgba(255, 255, 255, 0.95);
  box-shadow: 0 10px 24px rgba(2, 15, 45, 0.26);
}

.nav-item.is-active:hover {
  color: var(--rp-brand-700);
  background: #f2f6ff;
}

.nav-item__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  color: rgba(255, 255, 255, 0.68);
  transition: color 0.18s ease;
}

.nav-item:hover .nav-item__icon {
  color: #fff;
}

.nav-item.is-active .nav-item__icon {
  color: var(--rp-brand-700);
}

.nav-item__label {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
}

.nav-item__dot {
  width: 6px;
  height: 6px;
  flex: none;
  border-radius: 50%;
}

.nav-item__dot--warn {
  background: #fbbf24;
  box-shadow: 0 0 0 3px rgba(251, 191, 36, 0.14);
}

.nav-item__dot--ok {
  background: #a9c4f5;
  box-shadow: 0 0 0 3px rgba(169, 196, 245, 0.16);
}

.nav-item.is-active .nav-item__dot--ok {
  background: var(--rp-brand-700);
  box-shadow: 0 0 0 3px rgba(10, 60, 150, 0.12);
}

.sidebar__footer {
  position: relative;
  z-index: 1;
  padding: 0 14px 16px;
}

.side-status {
  display: block;
  width: 100%;
  padding: 11px 12px;
  color: inherit;
  text-align: left;
  background: rgba(255, 255, 255, 0.075);
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 13px;
  outline: none;
  transition: background-color 0.18s ease, border-color 0.18s ease;
}

.side-status:hover {
  background: rgba(255, 255, 255, 0.11);
  border-color: rgba(255, 255, 255, 0.26);
}

.side-status__top {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.side-status__dot {
  width: 6px;
  height: 6px;
  flex: none;
  background: #91a9cf;
  border-radius: 50%;
}

.side-status__dot.is-loading {
  background: #a9c4f5;
  animation: rp-dot-pulse 1.4s ease-in-out infinite;
}

.side-status__dot.is-warning {
  background: #fbbf24;
}

.side-status__dot.is-ready {
  background: #a9c4f5;
}

.side-status__title {
  color: #fff;
  font-size: 11.5px;
  font-weight: 600;
}

.side-status__value {
  margin-left: auto;
  color: #c2d3f1;
  font-size: 10px;
  font-weight: 600;
  white-space: nowrap;
}

.side-status__track {
  height: 3px;
  margin: 9px 0 8px;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.14);
  border-radius: 99px;
}

.side-status__track span {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #8fb0e8, #fff);
  border-radius: inherit;
  transition: width 0.5s ease;
}

.side-status__hint {
  color: #a8bde0;
  font-size: 10px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.workspace {
  position: relative;
  flex: 1;
  min-width: 0;
  height: 100%;
  background: radial-gradient(circle at 94% -8%, rgba(10, 60, 150, 0.06), transparent 25%),
    var(--rp-bg);
}

.workspace__scroll {
  width: 100%;
  height: 100%;
  overflow-x: hidden;
  overflow-y: auto;
  scroll-behavior: smooth;
}

@keyframes boot-progress {
  0% {
    transform: translateX(-110%);
  }
  100% {
    transform: translateX(260%);
  }
}

@media (max-width: 1180px) {
  .sidebar {
    flex-basis: 226px;
    width: 226px;
  }

  .brand__logo {
    width: 158px;
  }
}
</style>
