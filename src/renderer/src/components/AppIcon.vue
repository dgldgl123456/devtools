<template>
  <svg
    class="app-icon"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    :stroke-width="strokeWidth"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path v-for="(path, index) in paths" :key="index" :d="path" />
  </svg>
</template>

<script lang="ts">
import { defineComponent } from 'vue'

const ICONS: Record<string, string[]> = {
  activity: ['M22 12h-4l-3 9L9 3l-3 9H2'],
  env: [
    'M22 12h-4l-3 9L9 3l-3 9H2',
    'M4 4h4v4H4z',
    'M16 16h4v4h-4z'
  ],
  toolbox: [
    'M3 7h18v13a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z',
    'M8 7V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v3',
    'M3 12h18',
    'M10 12v2h4v-2'
  ],
  plug: [
    'M12 22v-5',
    'M9 8V2',
    'M15 8V2',
    'M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8z'
  ],
  usb: [
    'M12 21V7',
    'M9 10l3-3 3 3',
    'M7 14a3 3 0 1 0 6 0 3 3 0 0 0-6 0',
    'M17 16a2 2 0 1 0 4 0 2 2 0 0 0-4 0',
    'M12 3V1'
  ],
  upload: [
    'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4',
    'M17 8l-5-5-5 5',
    'M12 3v12'
  ],
  download: [
    'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4',
    'M7 10l5 5 5-5',
    'M12 15V3'
  ],
  terminal: ['M4 17l6-6-6-6', 'M12 19h8'],
  can: [
    'M2 12h4l2-5 4 10 2-5h3',
    'M18 12h4',
    'M7 19h1',
    'M16 7h1'
  ],
  chip: [
    'M7 7h10v10H7z',
    'M9 9h6v6H9z',
    'M9 1v3',
    'M15 1v3',
    'M9 20v3',
    'M15 20v3',
    'M1 9h3',
    'M1 15h3',
    'M20 9h3',
    'M20 15h3'
  ],
  box: [
    'M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z',
    'M3.3 7l8.7 5 8.7-5',
    'M12 22V12'
  ],
  package: [
    'M16.5 9.4 7.5 4.2',
    'M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z',
    'M3.3 7l8.7 5 8.7-5',
    'M12 22V12'
  ],
  file: [
    'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z',
    'M14 2v6h6',
    'M16 13H8',
    'M16 17H8',
    'M10 9H8'
  ],
  book: [
    'M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z',
    'M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z'
  ],
  logs: [
    'M8 6h13',
    'M8 12h13',
    'M8 18h13',
    'M3 6h.01',
    'M3 12h.01',
    'M3 18h.01'
  ],
  sliders: [
    'M4 21v-7',
    'M4 10V3',
    'M12 21v-9',
    'M12 8V3',
    'M20 21v-5',
    'M20 12V3',
    'M1 14h6',
    'M9 8h6',
    'M17 16h6'
  ],
  info: [
    'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z',
    'M12 16v-4',
    'M12 8h.01'
  ],
  search: ['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'M21 21l-4.35-4.35'],
  refresh: [
    'M21 12a9 9 0 0 1-15.5 6.2L3 16',
    'M3 21v-5h5',
    'M3 12a9 9 0 0 1 15.5-6.2L21 8',
    'M21 3v5h-5'
  ],
  bell: [
    'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9',
    'M10 21h4'
  ],
  folder: [
    'M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'
  ],
  copy: [
    'M9 9h11v11H9z',
    'M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1'
  ],
  check: ['M20 6 9 17l-5-5'],
  close: ['M18 6 6 18', 'M6 6l12 12'],
  'chevron-right': ['M9 18l6-6-6-6'],
  'chevron-down': ['M6 9l6 6 6-6'],
  'arrow-up-right': ['M7 17 17 7', 'M7 7h10v10'],
  'arrow-right': ['M5 12h14', 'M13 6l6 6-6 6'],
  play: ['M6 4l14 8-14 8z'],
  trash: [
    'M3 6h18',
    'M8 6V4h8v2',
    'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6',
    'M10 11v6',
    'M14 11v6'
  ],
  save: [
    'M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z',
    'M17 21v-8H7v8',
    'M7 3v5h8'
  ],
  shield: [
    'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
    'M9 12l2 2 4-4'
  ],
  wifi: [
    'M5 12.5a10 10 0 0 1 14 0',
    'M8.5 16a5 5 0 0 1 7 0',
    'M12 19.5h.01'
  ],
  lock: [
    'M7 10V7a5 5 0 0 1 10 0v3',
    'M5 10h14v10H5z',
    'M12 14v2'
  ],
  clock: [
    'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z',
    'M12 6v6l4 2'
  ],
  alert: [
    'M10.3 3.9 1.8 18.5A2 2 0 0 0 3.5 21.5h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
    'M12 9v4',
    'M12 17h.01'
  ],
  sparkles: [
    'm12 3 1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8z',
    'm19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z',
    'm5 14 .7 1.6L7 16.3l-1.3.7L5 18.6l-.7-1.6L3 16.3l1.3-.7z'
  ],
  external: [
    'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6',
    'M15 3h6v6',
    'M10 14 21 3'
  ],
  fileSearch: [
    'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z',
    'M14 2v6h6',
    'M13 14a4 4 0 1 1-8 0 4 4 0 0 1 8 0z',
    'M13 16l4 4'
  ],
  plus: ['M12 5v14', 'M5 12h14'],
  filter: ['M22 3H2l8 9.5V19l4 2v-8.5z'],
  monitor: [
    'M3 4h18v12H3z',
    'M8 21h8',
    'M12 16v5'
  ],
  link: [
    'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1.5 1.5',
    'M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1.5-1.5'
  ],
  layer: [
    'M12 2 2 7l10 5 10-5z',
    'm2 12 10 5 10-5',
    'm2 17 10 5 10-5'
  ],
  circle: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z']
}

export default defineComponent({
  name: 'AppIcon',
  props: {
    name: {
      type: String,
      default: 'circle'
    },
    size: {
      type: [Number, String],
      default: 18
    },
    strokeWidth: {
      type: [Number, String],
      default: 1.8
    }
  },
  computed: {
    paths(): string[] {
      return ICONS[this.name] || ICONS.circle
    }
  }
})
</script>

<style scoped>
.app-icon {
  display: inline-block;
  flex: none;
  vertical-align: -0.16em;
}
</style>
