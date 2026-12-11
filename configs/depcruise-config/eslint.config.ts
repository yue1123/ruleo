import { defineConfig } from '@ruleo/eslint-config'

export default defineConfig({
  tsconfigRootDir: import.meta.dirname,
  // src/ 在仓库里由 Node 类型擦除直接运行，相对导入要写明后缀
  requireImportExtensions: ['src/**'],
})
