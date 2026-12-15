/**
 * info：一次给出项目的结构（仓库和各包的类型、分层表、目录约定），让 agent 不用自己翻配置；也可以只看其中几块。
 * 内置两条子命令：`info project` 只读 package.json，`info layers` 读各包的依赖检查配置（怎么读见 depcruise.ts）。
 * 其他插件用 `subcommands.info` 往里加自己的内容，输出里标出来自哪个插件。
 *
 * 只描述、不检查：结果总是通过，读不出来时报错（第一行是改法）。
 */

import { definePlugin } from '../../index.ts'

export const info = definePlugin({
  name: 'info',
  apiVersion: 1,
  commands: {
    info: {
      description: '项目结构：仓库和各包的类型、分层表、目录约定',
      multiple: true,
      subcommands: {
        project: {
          description: '仓库形态，每个包的目录、框架和脚本',
          run: () => import('./project.ts'),
        },
        layers: {
          description: '分层表和目录约定：每层的目录、放什么、可以引用哪些层',
          run: () => import('./layers.ts'),
        },
      },
    },
  },
})
