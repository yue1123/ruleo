/**
 * 注册表：收集所有插件的命令和单项，记录每一项来自哪个插件、带着哪份选项。
 * 任何重名都报错，不按加载顺序决定谁生效；插件不能替换、删除别人的命令和单项。
 */

import type { Plugin } from '../../api/plugin.ts'
import type { ArgumentsSpec } from '../../api/arguments.ts'

import { cliError } from '../errors.ts'
import { validatePlugin } from './validate.ts'
import { checkApiVersion } from './api-version.ts'

/** 能执行的一项：普通命令或单项 */
export interface Runnable {
  /** 命令名，或单项的全名 `组命令.单项` */
  name: string
  plugin: string
  description: string
  /** 懒加载：只在 run 阶段调用 */
  run: () => Promise<unknown>
  /** 使用方传给这个插件的选项 */
  options: unknown
}

export interface RegisteredItem extends Runnable {
  /** 命令行上选它时写的名字，不带组命令的前缀 */
  shortName: string
}

export interface RegisteredCommand {
  name: string
  plugin: string
  description: string
  args: ArgumentsSpec
  options: unknown
  /** 组命令没有自己的 run，执行的是 items */
  run: (() => Promise<unknown>) | undefined
  group: boolean
  /** 键是单项的短名；普通命令是空的 */
  items: Map<string, RegisteredItem>
}

export interface Registry {
  commands: Map<string, RegisteredCommand>
  /** 注册了哪些插件，按注册顺序 */
  plugins: string[]
}

export function createRegistry(plugins: Plugin[]): Registry {
  const registry: Registry = { commands: new Map(), plugins: [] }
  for (const plugin of plugins) {
    if (registry.plugins.includes(plugin.name)) {
      throw cliError(
        'PLUGIN_DUPLICATE',
        `ruleo.config.ts 里有两个名为「${plugin.name}」的插件，去掉重复的一个。`,
      )
    }
    registry.plugins.push(plugin.name)
    // 先看版本：旧版 API 写的插件，声明的形状本来就对不上
    checkApiVersion(plugin)
    validatePlugin(plugin)
    addCommands(registry, plugin)
  }
  // 所有命令都注册完再加单项：组命令可能来自排在后面的插件
  for (const plugin of plugins) addItems(registry, plugin)
  return registry
}

function addCommands(registry: Registry, plugin: Plugin): void {
  const commands = Object.entries(plugin.commands ?? {})
  for (const [name, command] of commands) {
    const existing = registry.commands.get(name)
    if (existing !== undefined) {
      throw cliError(
        'COMMAND_CONFLICT',
        `插件「${plugin.name}」和「${existing.plugin}」都注册了命令 ${name}：给其中一个换个名字。`,
      )
    }
    registry.commands.set(name, {
      name,
      plugin: plugin.name,
      description: command.description,
      args: command.args ?? {},
      options: plugin.options,
      run: command.run,
      group: command.group === true,
      items: new Map(),
    })
  }
}

function addItems(registry: Registry, plugin: Plugin): void {
  const groups = Object.entries(plugin.items ?? {})
  for (const [groupName, items] of groups) {
    const group = registry.commands.get(groupName)
    if (group === undefined) {
      throw cliError(
        'ITEM_WITHOUT_GROUP',
        `插件「${plugin.name}」往 ${groupName} 里加了单项，但没有 ${groupName} 这个命令：检查名字，或把提供 ${groupName} 的插件加进 ruleo.config.ts。`,
      )
    }
    if (!group.group) {
      throw cliError(
        'ITEM_WITHOUT_GROUP',
        `插件「${plugin.name}」往 ${groupName} 里加了单项，但 ${groupName} 不是组命令：只有声明了 group: true 的命令能加单项。`,
      )
    }
    for (const [shortName, item] of Object.entries(items)) {
      const name = `${groupName}.${shortName}`
      const existing = group.items.get(shortName)
      if (existing !== undefined) {
        throw cliError(
          'ITEM_CONFLICT',
          `插件「${plugin.name}」和「${existing.plugin}」都注册了单项 ${name}：给其中一个换个名字。`,
        )
      }
      group.items.set(shortName, {
        name,
        shortName,
        plugin: plugin.name,
        description: item.description,
        run: item.run,
        options: plugin.options,
      })
    }
  }
}
