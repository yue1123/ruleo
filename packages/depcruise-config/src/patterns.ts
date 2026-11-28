/** 各处共用的路径正则 */

/**
 * 测试相关的文件：测试文件（与 @ruleo/eslint-config 的 GLOB_TESTS 对应），加上测试初始化文件、
 * Testing Library 惯例的 test-utils、Bulletproof React 惯例的 testing/ 目录
 */
export const TEST_FILES = String.raw`(\.(test|spec)\.[cm]?[jt]sx?$|/__tests__/|(^|/)(test-setup|setup-tests|setupTests|vitest\.setup)\.[cm]?[jt]s$|(^|/)test-utils(\.[cm]?[jt]sx?$|/)|(^|/)testing/)`

/** 接口 mock（MSW 的 handlers、worker 和测试用的 server）所在的目录，相对源码目录 */
export const MOCKS_DIRECTORY = 'mocks'

/** 入口文件：Vue 的 main.ts、React 的 main.tsx，相对源码目录 */
export const ENTRY_FILE = String.raw`main\.[cm]?[jt]sx?$`

/** 类型声明文件 */
export const DECLARATION_FILES = String.raw`\.d\.[cm]?ts$`

/** 构建插件提供的虚拟模块，在磁盘上解析不到：Vite 的 `virtual:*`、unplugin-icons 的 `~icons/*`、unplugin-vue-router 的 `vue-router/auto-routes` */
export const VIRTUAL_MODULES = '^(virtual:|~icons/|vue-router/auto-routes$)'

export function escapeRegExp(text: string): string {
  return text.replaceAll(/[$()*+.?[\\\]^{|}]/g, String.raw`\$&`)
}
