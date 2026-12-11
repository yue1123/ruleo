/**
 * conventions()：把本仓库的约定应用到 Vite 项目上。只补缺省值，不覆盖用户写的配置；
 * 违反约定时直接报错，报错第一行写明怎么改。
 *
 * 这里只按选项决定开哪些插件、把选项传进去；每个插件的实现都在 `features/<插件>/` 里。
 */

import type { PluginOption } from 'vite'

import type { ConventionsOptions } from './types.ts'
import type { OwnedPlugins } from './shared/third-party.ts'

import { pathsPlugin } from './features/paths/index.ts'
import { checksPlugin } from './features/checks/index.ts'
import { testingPlugin } from './features/testing/index.ts'
import { metadataPlugin } from './features/metadata/index.ts'
import { resolveFeature, validateOptions } from './options.ts'
import { i18nImagesPlugin } from './features/i18n-images/index.ts'
import { fileRoutesPlugin } from './features/file-routes/index.ts'
import { environmentPlugin } from './features/environment/index.ts'
import { chunkReloadPlugin } from './features/chunk-reload/index.ts'
import { legacyPlugin, analyzePlugin, compressionPlugin } from './features/third-party/index.ts'

export type { AppMetadata } from './features/metadata/index.ts'
export type {
  Feature,
  LegacyOptions,
  AnalyzeOptions,
  ConventionName,
  I18nImagesOptions,
  FileRoutesOptions,
  CompressionOptions,
  ConventionsOptions,
  EnvironmentOptions,
} from './types.ts'
export { ConventionsError } from './shared/errors.ts'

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

  if (resolveFeature('chunkReload', options.chunkReload)) plugins.push(chunkReloadPlugin())
  if (resolveFeature('testing', options.testing)) plugins.push(testingPlugin())

  // 第三方插件按需动态 import，没开启时不加载
  const legacy = resolveFeature('legacy', options.legacy)
  if (legacy) plugins.push(legacyPlugin(legacy, owned))

  const compression = resolveFeature('compression', options.compression)
  if (compression) plugins.push(compressionPlugin(compression, owned))

  const analyze = resolveFeature('analyze', options.analyze)
  if (analyze) plugins.push(analyzePlugin(analyze, owned))

  // 插件自己声明了 enforce: 'pre'，所以 conventions() 写在 vue() 后面也能先于 Vue 插件执行
  const fileRoutes = resolveFeature('fileRoutes', options.fileRoutes)
  if (fileRoutes) plugins.push(fileRoutesPlugin(fileRoutes, owned))

  plugins.push(checksPlugin(owned))
  return plugins
}
