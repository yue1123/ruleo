/**
 * 路径别名只在 tsconfig 的 `paths` 里写：打开 Vite 原生的 `resolve.tsconfigPaths`，
 * 再检查 `resolve.alias` 里有没有和 `paths` 重复的别名。两处都写时，改一处另一处不会跟着变，
 * 类型检查和打包就会解析到不同的文件。Vue 项目还要检查 include 有没有覆盖 `.vue`（`sfc-include.ts`）。
 */

import type { Alias, Plugin, AliasOptions } from 'vite'

import type { ResolveImport } from './sfc-include.ts'

import { ConventionsError } from '../errors.ts'
import { missingDefaults } from '../defaults.ts'
import { checkSfcInclude } from './sfc-include.ts'
import { tsconfigPathsEntries } from './tsconfig.ts'

/** 根目录的 tsconfig（含 references）里所有的 `paths` 键 */
function tsconfigPathKeys(root: string): string[] {
  return [...new Set(tsconfigPathsEntries(root).map((entry) => entry.key))]
}

type AliasFind = Alias['find']

/** 用户（和排在前面的插件）写的别名；Vite、Vitest 自己加的别名不在这里 */
function userAliasFinds(alias: AliasOptions | undefined): AliasFind[] {
  if (!alias) return []
  return Array.isArray(alias)
    ? (alias as readonly Alias[]).map((entry) => entry.find)
    : Object.keys(alias)
}

/** 正则开头的字面量部分（粗略）：`/^@\/components/` → `@/components` */
function literalPrefix(pattern: RegExp): string {
  return pattern.source.replace(/^\^/, '').replaceAll(String.raw`\/`, '/')
}

/**
 * 别名 `find` 是否会接管 `paths` 键 `key` 匹配的部分导入：
 * 别名覆盖整个键（`@` 对 `@/*`），或别名落在键的范围内（`@/components` 对 `@/*`）
 */
function isOverlapping(find: AliasFind, key: string): boolean {
  const star = key.indexOf('*')
  const keyPrefix = star === -1 ? key : key.slice(0, star)
  const sample = star === -1 ? key : `${keyPrefix}__sample__${key.slice(star + 1)}`
  if (typeof find === 'string') {
    if (sample === find || sample.startsWith(`${find}/`)) return true
    // `"*"` 这种兜底的键前缀为空，不按「落在范围内」判断，否则任何别名都算重复
    return star === -1 ? find === key : keyPrefix !== '' && find.startsWith(keyPrefix)
  }
  find.lastIndex = 0
  if (find.test(sample)) return true
  const prefix = literalPrefix(find)
  return star !== -1 && keyPrefix !== '' && prefix.startsWith(keyPrefix)
}

function checkAliasConflicts(root: string, finds: AliasFind[]): void {
  if (finds.length === 0) return
  const keys = tsconfigPathKeys(root)
  for (const find of finds) {
    const key = keys.find((candidate) => isOverlapping(find, candidate))
    if (key === undefined) continue
    throw new ConventionsError(
      `resolve.alias 中的 ${String(find)} 与 tsconfig 的 paths["${key}"] 重复：删掉 vite.config.ts 里的这条 alias，路径别名只在 tsconfig 里写`,
      ['conventions() 已打开 resolve.tsconfigPaths，Vite 会直接读取 tsconfig 的 paths。'],
    )
  }
}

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
