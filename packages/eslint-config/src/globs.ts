// 注意：只用花括号写法，不要用 extglob（如 `?([cm])ts`）。
// ESLint 两种都支持，但 oxlint 不认 extglob，生成到 .oxlintrc.json 的 overrides 会静默不生效。
export const GLOB_JS = '**/*.{js,mjs,cjs}'
export const GLOB_JSX = '**/*.{jsx,mjsx,cjsx}'
export const GLOB_TS = '**/*.{ts,mts,cts}'
export const GLOB_TSX = '**/*.{tsx,mtsx,ctsx}'
export const GLOB_VUE = '**/*.vue'
export const GLOB_DTS = '**/*.d.{ts,mts,cts}'
export const GLOB_CJS = '**/*.cjs'
export const GLOB_TESTS = ['**/*.{test,spec}.{js,mjs,cjs,jsx,ts,mts,cts,tsx}', '**/__tests__/**']
/** 运行在 Node 环境的文件：构建配置（含 VitePress 的 .vitepress/config.ts 和数据加载器）、脚本、CJS */
export const GLOB_NODE = [
  '**/*.config.{js,mjs,cjs,ts,mts,cts}',
  '**/.vitepress/config.{js,mjs,cjs,ts,mts,cts}',
  '**/.vitepress/**/*.data.{js,mjs,cjs,ts,mts,cts}',
  '**/scripts/**',
  GLOB_CJS,
]
export const GLOB_IGNORES = [
  '**/node_modules',
  '**/dist',
  '**/coverage',
  '**/.turbo',
  '**/.nuxt',
  '**/.vitepress/{cache,dist}',
  '**/pnpm-lock.yaml',
]
