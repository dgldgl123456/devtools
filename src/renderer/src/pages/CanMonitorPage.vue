<template>
  <div class="page-view can-page">
    <PageHeader
      eyebrow="DEBUG"
      title="CAN 监视"
      description="串联电机调试的 CAN FD 入口。这里保留了与 Studio 对齐的连接参数、遥测表和安全提示，适配器通道暂未接入。"
    >
      <template #actions>
        <el-button @click="navigate('board')">板卡检测</el-button>
        <el-button type="primary" @click="navigate('devices')">
          设备连接
        </el-button>
      </template>
    </PageHeader>
    <CanMonitorPanel />
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import type { PageId } from '@shared/types'
import PageHeader from '../components/PageHeader.vue'
import CanMonitorPanel from '../components/CanMonitorPanel.vue'

export default defineComponent({
  name: 'CanMonitorPage',
  components: { PageHeader, CanMonitorPanel },
  methods: {
    navigate(page: PageId): void {
      this.$emit('navigate', page)
    }
  }
})
</script>
