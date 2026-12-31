<template>
  <div ref="host" class="imu-viewer">
    <canvas ref="canvas" class="imu-viewer__canvas" aria-label="IMU 3D 姿态"></canvas>
    <p v-if="failed" class="imu-viewer__failed">3D 视图不可用</p>
  </div>
</template>

<script lang="ts">
import { defineComponent, markRaw, type PropType } from 'vue'
import { ImuViewer as ImuScene } from '../three/ImuViewer'

export default defineComponent({
  name: 'ImuViewer',
  props: {
    /** Attitude quaternion as w, x, y, z. */
    quat: { type: Array as PropType<number[]>, required: true },
    /** Mounting rotation (IMU → body, row-major 3x3); empty when unknown. */
    mounting: { type: Array as PropType<number[]>, default: () => [] }
  },
  data() {
    return {
      failed: false,
      scene: null as ImuScene | null
    }
  },
  watch: {
    quat: {
      deep: true,
      handler(value: number[]): void {
        this.scene?.setQuaternion(value)
      }
    },
    mounting: {
      deep: true,
      handler(value: number[]): void {
        this.scene?.setMounting(value)
      }
    }
  },
  mounted() {
    const canvas = this.$refs.canvas as HTMLCanvasElement | undefined
    const host = this.$refs.host as HTMLElement | undefined
    if (!canvas || !host) return
    try {
      this.scene = markRaw(
        new ImuScene(canvas, host, {
          onContextLost: () => {
            this.failed = true
          }
        })
      )
      this.scene.setQuaternion(this.quat)
      this.scene.setMounting(this.mounting)
    } catch (error) {
      console.warn('IMU 3D 视图初始化失败', error)
      this.failed = true
    }
  },
  beforeUnmount() {
    this.scene?.dispose()
    this.scene = null
  }
})
</script>

<style scoped>
.imu-viewer {
  position: relative;
  height: 360px;
  overflow: hidden;
  background: radial-gradient(circle at 52% 72%, rgba(143, 176, 232, 0.16), transparent 38%),
    radial-gradient(circle at 87% 12%, rgba(10, 60, 150, 0.34), transparent 31%),
    linear-gradient(160deg, #020a1b 0%, #04132d 54%, #061d4a 100%);
  border: 1px solid #0e2e63;
  border-radius: var(--rp-radius-lg);
}

.imu-viewer__canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  cursor: grab;
}

.imu-viewer__canvas:active {
  cursor: grabbing;
}

.imu-viewer__failed {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0;
  color: #c6d7f3;
  font-size: 13px;
}
</style>
