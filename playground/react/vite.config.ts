/// <reference types="vitest/config" />
// 约定（路径别名读 tsconfig、环境变量类型、构建元数据、测试默认值）来自 @ruleo/vite-config 的 conventions()，
// 这里只写本应用自己的配置。要改测试配置直接写原生的 test 字段，只补缺省值，不会被覆盖；
// 第一行给 test 字段带上类型（Vitest 官方写法）

import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

import { conventions } from '@ruleo/vite-config'

export default defineConfig({
  plugins: [react(), conventions()],
})
