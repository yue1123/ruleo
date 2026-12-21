/**
 * bin.ts 在加载内核之前决定交不交给项目里的 ruleo（src/launch.ts），认不了注册表，管全局安装本身的命令名是写死的。
 * 这里确认它和 self-update 插件的声明对得上；交不交的行为在 process.test.ts 里起进程测。
 */

import { it, expect } from 'vitest'

import { compareStrings } from '../src/index.ts'
import { OWN_INSTALL_COMMANDS } from '../src/launch.ts'
import { selfUpdate } from '../src/plugins/self-update/index.ts'

it('不交给项目的命令就是 self-update 插件的命令和别名', () => {
  const declared = Object.entries(selfUpdate().commands ?? {}).flatMap(([name, command]) => [
    name,
    ...(command.aliases ?? []),
  ])
  expect(declared.toSorted(compareStrings)).toEqual(OWN_INSTALL_COMMANDS.toSorted(compareStrings))
})
