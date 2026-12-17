<template>
  <div class="page-view serial-page">
    <PageHeader
      eyebrow="DEBUG"
      title="串口终端"
      description="为设备日志查看与命令交互预留的串口工作区。连接参数与终端交互已经就位，实际串口驱动将在后续版本接入。"
    >
      <template #actions>
        <el-tooltip content="串口驱动接入后将开放端口枚举" placement="top">
          <span class="disabled-wrap">
            <el-button disabled>刷新端口</el-button>
          </span>
        </el-tooltip>
        <el-button type="primary" @click="navigate('devices')">
          设备连接
        </el-button>
      </template>
    </PageHeader>
    <SerialConsolePanel />
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import type { PageId } from '@shared/types'
import PageHeader from '../components/PageHeader.vue'
import SerialConsolePanel from '../components/SerialConsolePanel.vue'

export default defineComponent({
  name: 'SerialConsolePage',
  components: { PageHeader, SerialConsolePanel },
  methods: {
    navigate(page: PageId): void {
      this.$emit('navigate', page)
    }
  }
})
</script>
