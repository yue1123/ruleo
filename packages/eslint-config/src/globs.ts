// 只用花括号写法，不用 extglob（如 `?([cm])ts`）：
// 根目录 .oxlintrc.json 的 overrides 用的是同一批 glob，而 oxlint 不认 extglob（会静默不生效），两边保持一致。
export const GLOB_JS = '**/*.{js,mjs,cjs}'
export const GLOB_JSX = '**/*.{jsx,mjsx,cjsx}'
export const GLOB_TS = '**/*.{ts,mts,cts}'
export const GLOB_TSX = '**/*.{tsx,mtsx,ctsx}'
export const GLOB_VUE = '**/*.vue'
export const GLOB_DTS = '**/*.d.{ts,mts,cts}'
export const GLOB_CJS = '**/*.cjs'
export const GLOB_TESTS = ['**/*.{test,spec}.{js,mjs,cjs,jsx,ts,mts,cts,tsx}', '**/__tests__/**']
/**
 * 运行在 Node 环境的文件：构建配置（含 VitePress 的 .vitepress/config.ts、数据加载器和动态路由的 paths 加载器、
 * dependency-cruiser 配置）、脚本、CJS
 */
export const GLOB_NODE = [
  '**/*.config.{js,mjs,cjs,ts,mts,cts}',
  '**/.dependency-cruiser.{js,mjs,cjs,ts,mts,cts}',
  '**/.vitepress/config.{js,mjs,cjs,ts,mts,cts}',
  '**/.vitepress/**/*.data.{js,mjs,cjs,ts,mts,cts}',
  // VitePress 动态路由（如 packages/[slug].md 旁的 [slug].paths.ts）按约定默认导出，和页面放在同一目录
  '**/*.paths.{js,mjs,cjs,ts,mts,cts}',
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
