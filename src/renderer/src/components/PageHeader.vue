<template>
  <header class="page-head">
    <div class="page-head__main">
      <div class="page-head__eyebrow">
        <span class="page-head__bar"></span>
        <span>{{ eyebrow }}</span>
      </div>
      <h1 class="page-head__title">{{ title }}</h1>
      <p v-if="description" class="page-head__description">{{ description }}</p>
    </div>
    <div v-if="$slots.actions" class="page-head__actions">
      <slot name="actions"></slot>
    </div>
  </header>
</template>

<script lang="ts">
import { defineComponent } from 'vue'

export default defineComponent({
  name: 'PageHeader',
  props: {
    eyebrow: {
      type: String,
      default: 'ROBOPARTY'
    },
    title: {
      type: String,
      required: true
    },
    description: {
      type: String,
      default: ''
    }
  }
})
</script>

<style scoped>
.page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
  margin-bottom: 22px;
}

.page-head__main {
  min-width: 0;
}

.page-head__eyebrow {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 9px;
  color: var(--rp-brand-700);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.16em;
}

.page-head__bar {
  display: block;
  width: 20px;
  height: 2px;
  background: var(--rp-brand-600);
  border-radius: 99px;
}

.page-head__title {
  margin: 0;
  color: var(--rp-ink);
  font-size: 27px;
  font-weight: 750;
  line-height: 1.25;
  letter-spacing: -0.02em;
}

.page-head__description {
  max-width: 780px;
  margin: 8px 0 0;
  color: var(--rp-muted);
  font-size: 13px;
  line-height: 1.75;
}

.page-head__actions {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

.page-head__actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

@media (max-width: 1080px) {
  .page-head {
    align-items: flex-start;
    flex-direction: column;
    gap: 14px;
  }

  .page-head__actions {
    justify-content: flex-start;
  }
}
</style>
