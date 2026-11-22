/**
 * 路径别名只在 tsconfig 的 `paths` 里写：打开 Vite 原生的 `resolve.tsconfigPaths`，
 * 再检查 `resolve.alias` 里有没有和 `paths` 重复的别名（`alias.ts`）。
 * Vue 项目还要检查 include 有没有覆盖 `.vue`（`sfc-include.ts`）。
 */

import type { Plugin } from 'vite'

import type { AliasFind } from './alias.ts'
import type { ResolveImport } from './sfc-include.ts'

import { checkSfcInclude } from './sfc-include.ts'
import { missingDefaults } from '../../shared/defaults.ts'
import { userAliasFinds, checkAliasConflicts } from './alias.ts'

export function pathsPlugin(): Plugin {
  let finds: AliasFind[] = []
  let isEnabled = false
  let isBuild = false
  let root = ''
  let pluginNames: string[] = []
  const check = (resolve: ResolveImport): Promise<void> =>
    isEnabled ? checkSfcInclude(root, pluginNames, resolve) : Promise.resolve()
  return {
    name: 'ruleo:paths',
    config(config) {
      finds = userAliasFinds(config.resolve?.alias)
      return missingDefaults(config, { resolve: { tsconfigPaths: true } })
    },
    configResolved(config) {
      isEnabled = config.resolve.tsconfigPaths
      isBuild = config.command === 'build'
      root = config.root
      pluginNames = config.plugins.map((plugin) => plugin.name)
      if (isEnabled) checkAliasConflicts(config.root, finds)
    },
    // 开发服务器和 Vitest 启动时检查（Vitest 不调用 buildStart）
    async configureServer(server) {
      const { pluginContainer } = server.environments.client
      await check((source, importer) => pluginContainer.resolveId(source, importer))
    },
    async buildStart() {
      if (!isBuild) return
      // eslint-disable-next-line unicorn/no-this-outside-of-class -- 插件钩子只能经 this 拿到解析函数
      await check((source, importer) => this.resolve(source, importer))
    },
  }
}
