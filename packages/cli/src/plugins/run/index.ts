/**
 * run：列出根目录和各包 package.json 里的脚本，搜索、选一个运行。从仓库里的任何目录运行，效果都一样。
 *
 *   pnpm ruleo run                         有终端时打开选择列表
 *   pnpm ruleo run <包或查询>              有终端时打开列表，搜索框里预先填好这个词
 *   pnpm ruleo run <包> <脚本> [-- 参数…]  直接运行，不提问
 *   pnpm ruleo run - [-- 参数…]            再运行一次这个仓库上一次运行的脚本（`_` 也行）
 *   pnpm ruleo run --json                  列出全部脚本
 *
 * 入口只放声明：搜索和选择列表执行到时才加载。
 */

import { definePlugin, defineArguments } from '../../index.ts'

export const runArguments = defineArguments({
  positionals: [
    {
      name: 'package',
      description:
        '包名、相对仓库根目录的目录或 .（根目录）；只写这一个时当作搜索词，写 - 或 _ 时再运行一次上一次的脚本',
    },
    { name: 'script', description: '脚本名' },
    { name: 'args', description: '传给脚本的参数，写在 -- 后面', variadic: true },
  ],
})

export const run = definePlugin({
  name: 'run',
  apiVersion: 1,
  commands: {
    run: {
      // 最常敲的命令之一，和 npm run 的别名 r 一样
      aliases: ['r'],
      description: '列出各包的脚本，搜索、选一个运行',
      args: runArguments,
      run: () => import('./run.ts'),
    },
  },
})
