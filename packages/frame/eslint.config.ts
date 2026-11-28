import { defineConfig } from '@ruleo/eslint-config'

export default defineConfig(
  { tsconfigRootDir: import.meta.dirname },
  {
    // 帧循环本身就是 requestAnimationFrame 的封装，只有这里直接调用它
    files: ['src/loop.ts'],
    rules: { 'no-restricted-globals': 'off' },
  },
)
