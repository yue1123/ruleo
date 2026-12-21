/**
 * bin.ts 在加载内核之前决定交不交给项目里的 ruleo（src/launch.ts），认不了注册表，要用的命令名都是写好的数据：
 * 管全局安装本身的命令（OWN_INSTALL_COMMANDS），和 package.json 的 ruleoCommands（内置命令的名字和别名）。
 * 这里确认它们和注册的内置插件对得上；交不交的行为在 process.test.ts 里起进程测。
 */

import path from 'node:path'
import { it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

import { PACKAGE_ROOT } from './helpers.ts'
import { compareStrings } from '../src/index.ts'
import { OWN_INSTALL_COMMANDS } from '../src/launch.ts'
import { BUILTIN_PLUGINS } from '../src/plugins/index.ts'
import { selfUpdate } from '../src/plugins/self-update/index.ts'

/** 声明里的命令名和别名 */
function namesOf(commands: NonNullable<ReturnType<typeof selfUpdate>['commands']>): string[] {
  return Object.entries(commands).flatMap(([name, command]) => [name, ...(command.aliases ?? [])])
}

it('不交给项目的命令就是 self-update 插件的命令和别名', () => {
  expect(namesOf(selfUpdate().commands ?? {}).toSorted(compareStrings)).toEqual(
    OWN_INSTALL_COMMANDS.toSorted(compareStrings),
  )
})

it('package.json 的 ruleoCommands 就是注册的内置命令和别名，按字母排', () => {
  const { ruleoCommands } = JSON.parse(
    readFileSync(path.join(PACKAGE_ROOT, 'package.json'), 'utf8'),
  ) as { ruleoCommands: string[] }
  const registered = BUILTIN_PLUGINS.flatMap((plugin) => namesOf(plugin.commands ?? {}))
  expect(ruleoCommands).toEqual(registered.toSorted(compareStrings))
})
