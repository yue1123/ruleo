/**
 * 第三方插件的加载（third-party、file-routes 共用）：按需动态 import（没开启的功能不加载 babel、压缩库等重依赖），
 * 并记录每个插件名来自哪个选项，供重复插件检查使用。
 */

import type { Plugin, PluginOption } from 'vite'

/** 插件名 → 提供它的选项 */
export type OwnedPlugins = Map<string, string>

function flatten(option: PluginOption): Plugin[] {
  if (!option) return []
  if (Array.isArray(option)) return option.flatMap((item) => flatten(item as PluginOption))
  // 这里传入的都是已经 await 过的插件，不会再是 Promise
  return [option as Plugin]
}

export async function loadThirdParty(
  option: string,
  owned: OwnedPlugins,
  create: () => Promise<PluginOption>,
): Promise<Plugin[]> {
  const plugins = flatten(await create())
  for (const plugin of plugins) owned.set(plugin.name, option)
  return plugins
}
