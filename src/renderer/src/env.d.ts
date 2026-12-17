/// <reference types="vite/client" />

import type { ToolchainApi } from '@shared/types'

declare global {
  interface Window {
    toolchain: ToolchainApi
  }
}

export {}
