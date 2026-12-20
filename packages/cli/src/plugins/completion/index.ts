/**
 * completion：装上 shell 的命令补全，之后敲 `ruleo` 再按 Tab 补命令、子命令、参数和限定了取值的参数值。
 *
 *   ruleo completion [--shell zsh|bash|fish]   不写 --shell 时按 SHELL 环境变量
 *
 * bash、zsh：脚本写进 ~/.ruleorc，再在 ~/.zshrc（bash 是 ~/.bashrc，macOS 上是 ~/.bash_profile）末尾加一行引用它；
 * fish：写进 fish 的补全目录，fish 自己加载。重复运行只更新脚本，不会重复加引用。
 * 候选不在脚本里：按 Tab 时脚本调用 `ruleo __complete`，由内核按注册表算（src/core/command-line/complete.ts）。
 */

import { definePlugin, defineArguments } from '../../index.ts'

export const SHELLS = ['zsh', 'bash', 'fish'] as const

export const completionArguments = defineArguments({
  options: {
    shell: {
      type: 'string',
      choices: SHELLS,
      description: '给哪个 shell 装；不写时按 SHELL 环境变量认',
    },
  },
})

export const completion = definePlugin({
  name: 'completion',
  apiVersion: 1,
  commands: {
    completion: {
      description: '装上 shell 的命令补全，支持 zsh、bash、fish',
      // 只写家目录里的文件，用不到项目配置；在项目外也要能装
      standalone: true,
      args: completionArguments,
      run: () => import('./install.ts'),
    },
  },
})
