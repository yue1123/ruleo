/**
 * 第三方插件：legacy / compression / analyze / fileRoutes。选项直接沿用插件自己的类型，不另起一套；
 * 只在 build 时生效由各插件自己的 `apply` 决定，这里不改写。
 *
 * fileRoutes（vue-router 的约定式路由插件）和其他几个不同：vue-router 是可选的 peer 依赖，不放 dependencies。
 * 生成路由的插件和运行时的路由库必须是同一份 vue-router，pnpm 会把 peer 解析到使用方项目装的那个版本。
 */

import type VueRouter from 'vue-router/vite'
import type { Plugin, PluginOption } from 'vite'
import type { Options } from '@vitejs/plugin-legacy'
import type { compression } from 'vite-plugin-compression2'
import type { PluginVisualizerOptions } from 'rollup-plugin-visualizer'

import type { OwnedPlugins } from './load.ts'

import { loadThirdParty } from './load.ts'
import { ConventionsError } from '../../shared/errors.ts'

export type { OwnedPlugins } from './load.ts'

export type LegacyOptions = Options
export type CompressionOptions = NonNullable<Parameters<typeof compression>[0]>
export type AnalyzeOptions = PluginVisualizerOptions
export type FileRoutesOptions = NonNullable<Parameters<typeof VueRouter>[0]>

const ANALYZE_DEFAULTS: AnalyzeOptions = {
  filename: 'node_modules/.cache/analyze/stats.html',
  gzipSize: true,
  brotliSize: true,
  open: false,
}

export function legacyPlugin(options: LegacyOptions, owned: OwnedPlugins): Promise<Plugin[]> {
  return loadThirdParty('legacy', owned, async () => {
    const { default: legacy } = await import('@vitejs/plugin-legacy')
    return legacy(options)
  })
}

export function compressionPlugin(
  options: CompressionOptions,
  owned: OwnedPlugins,
): Promise<Plugin[]> {
  return loadThirdParty('compression', owned, async () => {
    const { compression: compressionPlugin } = await import('vite-plugin-compression2')
    return compressionPlugin(options)
  })
}

/** 默认写到 `node_modules/.cache/analyze/stats.html`、不自动打开浏览器；用户的选项浅合并在默认值上 */
export function analyzePlugin(options: AnalyzeOptions, owned: OwnedPlugins): Promise<Plugin[]> {
  return loadThirdParty('analyze', owned, async () => {
    const { visualizer } = await import('rollup-plugin-visualizer')
    return visualizer({ ...ANALYZE_DEFAULTS, ...options }) as PluginOption
  })
}

/**
 * 约定式路由的默认值，和 @ruleo/depcruise-config、@ruleo/eslint-config 的页面约定一致：
 * 页面在 src/pages/（插件自己的默认值），页面旁边的 components/ 不生成路由
 */
export const FILE_ROUTES_DEFAULTS = {
  exclude: ['**/components/**'],
  // 官方迁移指南推荐的位置：在 src/ 里，tsconfig 不用另外 include
  dts: 'src/route-map.d.ts',
  // 只影响实验中的新路由解析器；不写时每次构建和测试都警告「下个大版本默认改成 true」
  caseSensitive: true,
} as const satisfies FileRoutesOptions

/**
 * 没装 vue-router，或者装的是 4.x（没有 vue-router/vite 这个入口）。
 * 只认 vue-router 本身：它自己的依赖缺失时，报错路径里也有 vue-router，那种错误原样抛出
 */
function isMissingVueRouter(error: unknown): boolean {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown }
  if (typeof message !== 'string') return false
  if (code === 'ERR_MODULE_NOT_FOUND') return message.includes("Cannot find package 'vue-router'")
  return (
    code === 'ERR_PACKAGE_PATH_NOT_EXPORTED' &&
    message.includes("'./vite'") &&
    /vue-router[/\\]package\.json/.test(message)
  )
}

/** 用户的选项浅合并在默认值上（写了 exclude 就整个替换默认的 exclude） */
export function fileRoutesPlugin(
  options: FileRoutesOptions,
  owned: OwnedPlugins,
): Promise<Plugin[]> {
  return loadThirdParty('fileRoutes', owned, async () => {
    let vueRouter: typeof VueRouter
    try {
      ;({ default: vueRouter } = await import('vue-router/vite'))
    } catch (error) {
      if (!isMissingVueRouter(error)) throw error
      throw new ConventionsError(
        'conventions({ fileRoutes }) 需要 vue-router 5：运行 pnpm add vue-router@^5，或去掉 fileRoutes 选项',
        [String(error)],
      )
    }
    return vueRouter({ ...FILE_ROUTES_DEFAULTS, ...options })
  })
}
