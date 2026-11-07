import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globalSetup: ['test/global-setup.ts'],
    include: ['test/*.test.ts'],
    // 每个测试用独立的临时仓库，互不影响；端到端测试一次提交要跑好几个 Node 进程（约 3 秒），并发执行
    maxConcurrency: 12,
    sequence: { concurrent: true },
    testTimeout: 60_000,
  },
})
