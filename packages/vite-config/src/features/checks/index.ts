/**
 * 配置确定之后的检查（dev 和 build 都执行）。
 */

import type { Plugin } from 'vite'

import type { OwnedPlugins } from '../../shared/third-party.ts'

import { ConventionsError } from '../../shared/errors.ts'

const CHECKS_PLUGIN = 'ruleo:checks'

/** 同一个插件出现两次：多半是选项已经开启，又在 plugins 里手写了一份 */
export function checksPlugin(owned: OwnedPlugins): Plugin {
  return {
    name: CHECKS_PLUGIN,
    configResolved(config) {
      const counts = new Map<string, number>()
      for (const plugin of config.plugins)
        counts.set(plugin.name, (counts.get(plugin.name) ?? 0) + 1)
      if ((counts.get(CHECKS_PLUGIN) ?? 0) > 1) {
        throw new ConventionsError(
          'conventions() 被添加了不止一次：plugins 里只保留一个 conventions()',
        )
      }
      for (const [name, option] of owned) {
        if ((counts.get(name) ?? 0) <= 1) continue
        throw new ConventionsError(
          `插件 ${name} 已由 conventions({ ${option} }) 提供：删掉 plugins 里手写的这个插件，选项写到 conventions({ ${option}: { ... } })`,
        )
      }
    },
  }
}
