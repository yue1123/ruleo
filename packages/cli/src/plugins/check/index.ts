/**
 * check：跑所有检查、汇总结果，也可以只跑写了名字的几条（`pnpm ruleo check lint test`）。
 * 内置的子命令对应 `pnpm verify` 的各项，按脚本名调用项目里各包的同名脚本（怎么调见 script.ts）；
 * `check turbo` 由 turbo-discover 插件加进来。其他插件用 `subcommands.check` 往里加自己的检查。
 */

import { definePlugin, defineArguments } from '../../index.ts'

/** 几条子命令共用：`context.args` 就是它 */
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
    check: {
      description: '跑所有检查，汇总结果',
      multiple: true,
      args: checkArguments,
      subcommands: {
        typecheck: {
          description: '类型检查：各包的 typecheck 脚本',
          run: () => import('./typecheck.ts'),
        },
        lint: { description: 'lint：各包的 lint 脚本', run: () => import('./lint.ts') },
        'lint:style': {
          description: '样式检查：各包的 lint:style 脚本（stylelint）',
          run: () => import('./style.ts'),
        },
        depcheck: {
          description: '依赖方向和依赖卫生：各包的 depcheck 脚本',
          run: () => import('./depcheck.ts'),
        },
        knip: {
          description: '没人用的文件、导出和依赖：根目录的 knip 脚本',
          run: () => import('./knip.ts'),
        },
        test: { description: '测试：各包的 test 脚本', run: () => import('./test.ts') },
        i18n: {
          description: 'i18n 文案的缺失、未使用和写坏的 key：各包的 i18n 脚本（x18n check）',
          run: () => import('./i18n.ts'),
        },
      },
    },
  },
})
