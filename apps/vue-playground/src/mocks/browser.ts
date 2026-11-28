import { setupWorker } from 'msw/browser'

import { handlers } from './handlers'

/** 开发环境用的 mock：由 main.ts 在 VITE_ENABLE_MOCK 为 true 时启动，worker 脚本由 msw/vite 插件提供 */
export const worker = setupWorker(...handlers)
