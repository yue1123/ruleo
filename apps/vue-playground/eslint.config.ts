import { defineConfig } from '@ruleo/eslint-config'

// tailwind：按 src/style.css 检查类名（热区 hit-*、Tailwind v3 旧类名、规范写法等）
export default defineConfig({
  tsconfigRootDir: import.meta.dirname,
  vue: true,
  tailwind: { entryPoint: 'src/style.css' },
})
