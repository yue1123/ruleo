/**
 * self-update：更新 ruleo 自己，看更新日志。
 *
 *   ruleo self-update                  pnpm 全局安装的更新到最新版本，再给出更新日志；
 *                                     别的包管理器装的、装在项目里的只给出命令
 *   ruleo self-update --check          只查有没有新版本。内核每天在后台运行一次的也是它
 *   ruleo changelog [--since <版本>]   当前版本的更新日志，或从某个版本以来的
 *
 * 有新版本时的提示不在这里：它跟在每条命令的结果后面，由内核给出（src/core/updates/notice.ts）。
 */

import { definePlugin, defineArguments } from '../../index.ts'

export const selfUpdateArguments = defineArguments({
  options: { check: { type: 'boolean', description: '只查有没有新版本，不更新' } },
})

export const changelogArguments = defineArguments({
  options: {
    since: { type: 'string', description: '从哪个版本以来的（不含它），默认只看当前版本' },
  },
})

export const selfUpdate = definePlugin({
  name: 'self-update',
  apiVersion: 1,
  commands: {
    'self-update': {
      aliases: ['up'],
      description: '更新 ruleo 自己',
      // 项目配置用了新版 ruleo 的写法、这个 ruleo 读不懂时，正要靠它升级
      standalone: true,
      args: selfUpdateArguments,
      run: () => import('./self-update.ts'),
    },
    changelog: {
      description: '看 ruleo 的更新日志',
      standalone: true,
      args: changelogArguments,
      run: () => import('./changelog.ts'),
    },
  },
})
