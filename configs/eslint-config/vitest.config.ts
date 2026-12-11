import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // fixtures/ 里的 *.test.ts 是 lint 样例，不是测试
    include: ['test/*.test.ts'],
    testTimeout: 30_000,
  },
})
