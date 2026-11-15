import { defineConfig } from '@ruleo/eslint-config'

// fixtures 是故意违规的样式样例（.vue 里的 <script> 只为让文件完整），不做 ESLint 检查
export default defineConfig(
  { tsconfigRootDir: import.meta.dirname },
  { ignores: ['test/fixtures/**'] },
)
