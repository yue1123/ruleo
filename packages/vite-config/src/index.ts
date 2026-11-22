/**
 * conventions()：把本仓库的约定应用到 Vite 项目上。只补缺省值，不覆盖用户写的配置；
 * 违反约定时直接报错，报错第一行写明怎么改。
 */

import type { PluginOption } from 'vite'

import type { OwnedPlugins } from './features/third-party.ts'
import type { AnalyzeOptions, ConventionsOptions } from './types.ts'

import { checksPlugin } from './checks.ts'
import { pathsPlugin } from './features/paths.ts'
import { metadataPlugin } from './features/metadata.ts'
import { loadThirdParty } from './features/third-party.ts'
import { i18nImagesPlugin } from './features/i18n-images.ts'
import { environmentPlugin } from './features/environment.ts'
import { resolveFeature, validateOptions } from './options.ts'

export type { AppMetadata } from './features/metadata.ts'
export type {
  Feature,
  LegacyOptions,
  AnalyzeOptions,
  ConventionName,
  I18nImagesOptions,
  CompressionOptions,
  ConventionsOptions,
  EnvironmentOptions,
} from './types.ts'
export { ConventionsError } from './errors.ts'

const ANALYZE_DEFAULTS: AnalyzeOptions = {
  filename: 'node_modules/.cache/analyze/stats.html',
  gzipSize: true,
  brotliSize: true,
  open: false,
}

export function conventions(options: ConventionsOptions = {}): PluginOption[] {
  validateOptions(options)
  const owned: OwnedPlugins = new Map()
  const plugins: PluginOption[] = []

  if (resolveFeature('paths', options.paths)) plugins.push(pathsPlugin())
  if (resolveFeature('metadata', options.metadata)) plugins.push(metadataPlugin())

  const environment = resolveFeature('env', options.env)
  if (environment) plugins.push(environmentPlugin(environment))

  const i18nImages = resolveFeature('i18nImages', options.i18nImages)
  if (i18nImages) plugins.push(i18nImagesPlugin(i18nImages))

  // 第三方插件按需动态 import；只在 build 时生效由各插件自己的 apply 决定
  const legacy = resolveFeature('legacy', options.legacy)
  if (legacy) {
    plugins.push(
      loadThirdParty('legacy', owned, async () => {
        const { default: legacyPlugin } = await import('@vitejs/plugin-legacy')
        return legacyPlugin(legacy)
      }),
    )
  }
  const compression = resolveFeature('compression', options.compression)
  if (compression) {
    plugins.push(
      loadThirdParty('compression', owned, async () => {
        const { compression: compressionPlugin } = await import('vite-plugin-compression2')
        return compressionPlugin(compression)
      }),
    )
  }
  const analyze = resolveFeature('analyze', options.analyze, ANALYZE_DEFAULTS)
  if (analyze) {
    plugins.push(
      loadThirdParty('analyze', owned, async () => {
        const { visualizer } = await import('rollup-plugin-visualizer')
        return visualizer(analyze) as PluginOption
      }),
    )
  }

  plugins.push(checksPlugin(owned))
  return plugins
}
