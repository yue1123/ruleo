import './style.css'

import { createApp } from 'vue'
import { VueQueryPlugin } from '@tanstack/vue-query'

import App from './App.vue'
import { router } from './router'

/** 开发环境按 .env 的 VITE_ENABLE_MOCK 启动 MSW；生产构建里这段连同 mocks/ 整个被去掉 */
async function enableMocking(): Promise<void> {
  if (!import.meta.env.DEV || !import.meta.env.VITE_ENABLE_MOCK) return
  const { worker } = await import('./mocks/browser')
  // 没有 mock 的请求（页面资源、真实接口）照常发出
  await worker.start({
    serviceWorker: { url: `${import.meta.env.BASE_URL}mockServiceWorker.js` },
    onUnhandledFrame: 'bypass',
  })
}

await enableMocking()
createApp(App).use(router).use(VueQueryPlugin).mount('#app')
