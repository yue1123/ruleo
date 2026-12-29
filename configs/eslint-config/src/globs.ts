// 只用花括号写法，不用 extglob（如 `?([cm])ts`）：
// 根目录 .oxlintrc.json 的 overrides 用的是同一批 glob，而 oxlint 不认 extglob（会静默不生效），两边保持一致。
const GLOB_JS = '**/*.{js,mjs,cjs}'
export const GLOB_JSX = '**/*.{jsx,mjsx,cjsx}'
export const GLOB_TS = '**/*.{ts,mts,cts}'
export const GLOB_TSX = '**/*.{tsx,mtsx,ctsx}'
export const GLOB_VUE = '**/*.vue'
/** JS / TS 源文件（不含 .vue） */
export const GLOB_SOURCES = [GLOB_JS, GLOB_JSX, GLOB_TS, GLOB_TSX]
/** 约定式路由的页面目录里的 .vue（与 @ruleo/depcruise-config 的 Vue 预设一致：src/ 下的 pages/、views/） */
export const GLOB_VUE_PAGES = '**/src/{pages,views}/**/*.vue'
/** 页面拆出来的组件所在的目录，不生成路由 */
export const GLOB_COMPONENTS = '**/components/**'
/** 源码目录下 components/ 里的 .vue：组件，包括页面旁边的 components/ */
export const GLOB_VUE_COMPONENTS = '**/src/**/components/**/*.vue'
export const GLOB_DTS = '**/*.d.{ts,mts,cts}'
export const GLOB_CJS = '**/*.cjs'
export const GLOB_SCRIPTS_DIR = '**/scripts/**'
export const GLOB_TESTS = ['**/*.{test,spec}.{js,mjs,cjs,jsx,ts,mts,cts,tsx}', '**/__tests__/**']
/** 源码目录里的测试文件；包的 test/ 目录不算 */
export const GLOB_SOURCE_TESTS = '**/src/**/*.{test,spec}.{js,mjs,cjs,jsx,ts,mts,cts,tsx}'
/** 接口 mock（与 @ruleo/depcruise-config 的 mocks 规则一致：源码目录下的 mocks/） */
export const GLOB_MOCKS = '**/src/mocks/**'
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
  GLOB_SCRIPTS_DIR,
  GLOB_CJS,
]
/** 默认忽略的，不管项目的 .gitignore 有没有写（.gitignore 忽略的见 gitignore.ts） */
export const GLOB_IGNORES = [
  '**/node_modules',
  '**/dist',
  '**/coverage',
  '**/.turbo',
  '**/.nuxt',
  '**/.vitepress/{cache,dist}',
  '**/pnpm-lock.yaml',
  // 放 worktree 的目录（Claude Code 的、手动建时常用的），每个都是另一个分支的整份代码。
  // .gitignore 里常常没写：Claude Code 建的写在 .git/info/exclude 里，gitignore.ts 不读它。
  // 在 worktree 里运行时不受影响：glob 相对 eslint.config 所在目录。
  // 不写成 `**/worktrees`：会误伤源码里同名的目录
  '**/{.worktrees,.claude/worktrees}',
  // vue-router 约定式路由生成的类型（dts 选项的官方推荐名和默认名），开头的 eslint-disable 过不了注释规则
  '**/route-map.d.ts',
  '**/typed-router.d.ts',
]
