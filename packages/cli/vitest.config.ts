import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // 内核的用例在 test/ 下，内置插件的在 test/<插件>/ 下
    include: ['test/**/*.test.ts'],
    // test/ai/ 的用例读写家目录：先指到临时目录，漏了 useHome() 也写不到真的（test/ai/home.test.ts 守着）
    setupFiles: ['test/ai/setup.ts'],
    testTimeout: 60_000,
  },
})
