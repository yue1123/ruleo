import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // 内核的用例在 test/ 下，内置插件的在 test/<插件>/ 下
    include: ['test/**/*.test.ts'],
    testTimeout: 60_000,
  },
})
