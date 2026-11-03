import { defineConfig } from './src/index.ts'

// test/fixtures 是故意违规的 lint 样例
export default defineConfig({
  tsconfigRootDir: import.meta.dirname,
  ignores: ['test/fixtures/**'],
})
