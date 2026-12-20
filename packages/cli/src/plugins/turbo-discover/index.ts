/**
 * turbo-discover：扫描所有包的脚本，按脚本实际做的事对照 turbo 生效的配置，报告哪些值得放进 turbo、哪些配错了。
 * 只给建议，不改 turbo.json；`--patch` 把确定的改法输出成 git diff。
 *
 * 入口只放声明：发现程序（discover.ts 和它引用的模块）执行到时才加载。
 * 同一套判断也作为子命令 `check turbo` 加进 check。
 */

import { definePlugin, defineArguments } from '../../index.ts'

export const discoverArguments = defineArguments({
  options: {
    check: { type: 'boolean', description: '有「配置可疑」时以 1 退出' },
    verbose: { type: 'boolean', description: '列出每个脚本的判断依据' },
  },
})

export const turboDiscover = definePlugin({
  name: 'turbo-discover',
  apiVersion: 1,
  commands: {
    'turbo-discover': {
      aliases: ['td'],
      description: '扫描所有包的脚本，报告哪些该放进 turbo、哪些配错了',
      args: discoverArguments,
      run: () => import('./run.ts'),
    },
  },
  subcommands: {
    check: {
      turbo: {
        description: 'turbo 里声明的任务，配置和脚本实际做的事对得上',
        run: () => import('./check.ts'),
      },
    },
  },
})
