// 约定（路径别名读 tsconfig、环境变量类型、构建元数据）和测试默认值来自 @ruleo/vite-config，
// 这里只写本应用自己的配置。要改测试配置直接写原生的 test 字段，只补缺省值，不会被覆盖

import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

import { conventions } from '@ruleo/vite-config'
import { testing } from '@ruleo/vite-config/vitest'

export default defineConfig({
  plugins: [react(), conventions(), testing()],
})
