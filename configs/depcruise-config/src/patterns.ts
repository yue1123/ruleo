/** 各处共用的路径正则 */

/**
 * 测试相关的文件：测试文件（与 @ruleo/eslint-config 的 GLOB_TESTS 对应），加上测试初始化文件、
 * Testing Library 惯例的 test-utils、Bulletproof React 惯例的 testing/ 目录。
 * `testing/` 只认源码目录下的第一层（`src/testing/`）：业务目录也可能叫 testing（如页面 `src/pages/testing/`），
 * 被当成测试文件后它的依赖不再跟进，分层和循环依赖都查不到。`root` 是转义过的源码目录（`RuleContext['root']`）
 */
export function testFiles(root: string): string {
  return String.raw`(\.(test|spec)\.[cm]?[jt]sx?$|/__tests__/|(^|/)(test-setup|setup-tests|setupTests|vitest\.setup)\.[cm]?[jt]s$|(^|/)test-utils(\.[cm]?[jt]sx?$|/)|^${root}/testing/)`
}

/** 接口 mock（MSW 的 handlers、worker 和测试用的 server）所在的目录 */
export function mocksDirectory(root: string): string {
  return `^${root}/mocks/`
}

/** 入口文件：Vue 的 main.ts、React 的 main.tsx */
export function entryFile(root: string): string {
  return String.raw`^${root}/main\.[cm]?[jt]sx?$`
}

/** 不匹配任何文件：路径不会是空的 */
export const NO_FILE = '^$'

/** 类型声明文件 */
export const DECLARATION_FILES = String.raw`\.d\.[cm]?ts$`

/** 构建插件提供的虚拟模块，在磁盘上解析不到：Vite 的 `virtual:*`、unplugin-icons 的 `~icons/*`、vue-router 约定式路由的 `vue-router/auto-routes` */
export const VIRTUAL_MODULES = '^(virtual:|~icons/|vue-router/auto-routes$)'

/** 源码目录拼进正则时的写法（`RuleContext['root']`）：`./src/` → `src`，并转义 */
export function sourceRoot(sourceDirectory: string): string {
  return escapeRegExp(trimDirectory(sourceDirectory))
}

/** `./src/` → `src` */
export function trimDirectory(directory: string): string {
  return directory.replace(/^\.\//, '').replace(/\/+$/, '')
}

export function escapeRegExp(text: string): string {
  return text.replaceAll(/[$()*+.?[\\\]^{|}]/g, String.raw`\$&`)
}
