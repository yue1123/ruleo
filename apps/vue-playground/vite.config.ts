// 调试用的 Vue 应用：试 @ruleo/tailwind-config 的工具类、@ruleo/eslint-config 的 Tailwind 规则，
// 以及模板采用的约定式路由（src/pages/）和 TanStack Query + MSW + es-toolkit（src/pages/users/）

import { msw } from 'msw/vite'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

import { conventions } from '@ruleo/vite-config'
import { testing } from '@ruleo/vite-config/vitest'

export default defineConfig({
  plugins: [
    vue(),
    tailwindcss(),
    // fileRoutes：约定式路由，src/pages/ 下的 .vue 都是页面，旁边的 components/ 不生成路由，类型写到 src/route-map.d.ts
    conventions({ fileRoutes: true }),
    testing(),
    // dev 时提供 MSW 的 worker 脚本。worker-only：只提供脚本，启动用稳定的 setupWorker（见 src/main.ts）；
    // 这个模式在 build 时也会把脚本写进 dist/，生产环境用不到，所以只在 dev（serve）时启用
    { ...msw({ mode: 'worker-only' }), apply: 'serve' },
  ],
})
