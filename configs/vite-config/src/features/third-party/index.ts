/**
 * 第三方插件：legacy / compression / analyze。选项直接沿用插件自己的类型，不另起一套；
 * 只在 build 时生效由各插件自己的 `apply` 决定，这里不改写。
 * 约定式路由（vue-router 的插件）另有检查，在 `features/file-routes/`。
 */

import type { Plugin, PluginOption } from 'vite'
import type { Options } from '@vitejs/plugin-legacy'
import type { compression } from 'vite-plugin-compression2'
import type { PluginVisualizerOptions } from 'rollup-plugin-visualizer'

import type { OwnedPlugins } from '../../shared/third-party.ts'

import { loadThirdParty } from '../../shared/third-party.ts'

export type LegacyOptions = Options
export type CompressionOptions = NonNullable<Parameters<typeof compression>[0]>
export type AnalyzeOptions = PluginVisualizerOptions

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
