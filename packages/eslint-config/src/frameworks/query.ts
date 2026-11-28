import type { ESLint } from 'eslint'

import type { Config } from '../types.ts'

import { pluginTanstackQuery } from '../modules.ts'
import { GLOB_JS, GLOB_TS, GLOB_JSX, GLOB_TSX, GLOB_VUE } from '../globs.ts'

/**
 * TanStack Query（`@tanstack/vue-query`、`@tanstack/react-query`）的官方规则，用 flat/recommended：
 * - queryKey 漏写 queryFn 里用到的变量（`exhaustive-deps`）：漏写时参数变了不会重新请求，缓存里拿到的是别的参数的数据
 * - QueryClient 每次渲染都新建（`stable-query-client`）、对象属性顺序影响类型推断（`*-property-order`）等
 *
 * 关掉 `no-void-query-fn`：它要类型信息（typescript-eslint 的 projectService），本包没有开类型感知的 lint，
 * 开着也永远不报，留在快照里反而让人以为它在起作用。
 */
export function query(): Config[] {
  const recommended = pluginTanstackQuery.configs['flat/recommended'].flatMap((config) =>
    Object.entries(config.rules ?? {}),
  )
  return [
    {
      name: 'ruleo/query',
      files: [GLOB_JS, GLOB_JSX, GLOB_TS, GLOB_TSX, GLOB_VUE],
      // 插件自带的类型与 ESLint.Plugin 不完全一致（插件自身的类型问题）
      plugins: { '@tanstack/query': pluginTanstackQuery as unknown as ESLint.Plugin },
      rules: {
        ...Object.fromEntries(recommended),
        '@tanstack/query/no-void-query-fn': 'off',
      },
    },
  ]
}
