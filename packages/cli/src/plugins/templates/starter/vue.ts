/** 骨架里的 templates/vue-app/：Vite + Vue Router，src/pages/ 下的 index.vue 自动成为页面 */

export const vueFiles = {
  'package.json': `{
  "scripts": {
    "build": "pnpm typecheck && vite build",
    "typecheck": "vue-tsc"
  },
  "dependencies": {
    "vue": "^3.5.44",
    "vue-router": "^5.6.1"
  },
  "devDependencies": {
    "@vitejs/plugin-vue": "^6.0.11",
    "@vue/test-utils": "^2.6.0",
    "vue-tsc": "^3.3.14"
  }
}
`,
  'index.html': `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>App</title>
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
`,
  'vite.config.ts': `/// <reference types="vitest/config" />

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  test: { environment: 'jsdom', globals: true },
})
`,
  'tsconfig.json': `{
  "compilerOptions": {
    "target": "ES2023",
    "lib": ["ES2023", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "preserve",
    "jsxImportSource": "vue",
    "types": ["vite/client", "vitest/globals"],
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "verbatimModuleSyntax": true,
    "isolatedModules": true,
    "skipLibCheck": true,
    "noEmit": true
  },
  "include": ["src/**/*.ts", "src/**/*.vue", "vite.config.ts"]
}
`,
  'src/main.ts': `import { createApp } from 'vue'

import App from './App.vue'
import { router } from './router'

createApp(App).use(router).mount('#app')
`,
  'src/App.vue': `<script setup lang="ts">
import { RouterView } from 'vue-router'
</script>

<template>
  <RouterView />
</template>
`,
  'src/router.ts': String.raw`// 路由按 src/pages/ 的目录生成，新增页面不用改这个文件：
//   pages/index.vue              → /
//   pages/users/index.vue        → /users
//   pages/users/[id]/index.vue   → /users/:id

import type { RouteComponent } from 'vue-router'

import { createRouter, createWebHistory } from 'vue-router'

const pages = import.meta.glob<RouteComponent>('./pages/**/index.vue', { import: 'default' })

const routes = Object.entries(pages).map(([file, component]) => ({
  path: toPath(file),
  component,
}))

function toPath(file: string): string {
  const directory = file.slice('./pages'.length, -'/index.vue'.length)
  return directory.replaceAll(/\[(\w+)\]/g, ':$1') || '/'
}

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
})
`,
  'src/pages/index.vue': `<template>
  <main>
    <h1>首页</h1>
  </main>
</template>
`,
  'src/pages/__tests__/index.test.ts': `import { mount } from '@vue/test-utils'

import HomePage from '../index.vue'

it('显示标题', () => {
  expect(mount(HomePage).get('h1').text()).toBe('首页')
})
`,
}
