import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['test/*.test.ts'],
    testTimeout: 60_000,
    // 只在 `vitest run --coverage` 时生效；子进程里跑的 Vite / Vitest（testing.test.ts、package.test.ts）不计入
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      reporter: ['text', 'html'],
      reportsDirectory: 'node_modules/.cache/coverage',
    },
  },
})
