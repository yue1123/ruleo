import { defineConfig } from 'vitest/config'

import { CaseReporter } from './test/case-reporter.ts'

export default defineConfig({
  test: {
    globalSetup: ['test/global-setup.ts'],
    include: ['test/*.test.ts'],
    // 每个测试用独立的临时仓库，互不影响；端到端测试一次提交要跑好几个 Node 进程（约 3 秒），并发执行
    maxConcurrency: 12,
    // case-reporter 在测试结束后逐个打印用例的数据、执行过程和结果（见该文件），排在 default 之前，汇总仍在最后
    reporters: [new CaseReporter(), 'default'],
    sequence: { concurrent: true },
    testTimeout: 60_000,
  },
})
