/**
 * check：组命令，跑所有检查单项、汇总结果。内置的单项对应 `pnpm verify` 的各项，
 * 按脚本名调用项目里各包的同名脚本（怎么调见 script.ts）；`check.turbo` 由 turbo-discover 插件加进来。
 * 其他插件用 `items.check` 往里加自己的单项。
 */

import { definePlugin, defineArguments } from '../../index.ts'

/** 组命令的参数由所有单项共用：单项的 `context.args` 就是它 */
export const checkArguments = defineArguments({
  options: {
    changed: {
      type: 'boolean',
      description:
        '只查这次改动影响到的包：当前分支从主分支分叉后的提交、未提交的改动和未跟踪的文件',
    },
  },
})

export const check = definePlugin({
  name: 'check',
  apiVersion: 1,
  commands: {
    check: { description: '跑所有检查单项，汇总结果', group: true, args: checkArguments },
  },
  items: {
    check: {
      typecheck: {
        description: '类型检查：各包的 typecheck 脚本',
        run: () => import('./typecheck.ts'),
      },
      lint: { description: 'lint：各包的 lint 脚本', run: () => import('./lint.ts') },
      depcheck: {
        description: '依赖方向和依赖卫生：各包的 depcheck 脚本',
        run: () => import('./depcheck.ts'),
      },
      knip: {
        description: '没人用的文件、导出和依赖：根目录的 knip 脚本',
        run: () => import('./knip.ts'),
      },
      test: { description: '测试：各包的 test 脚本', run: () => import('./test.ts') },
    },
  },
})
