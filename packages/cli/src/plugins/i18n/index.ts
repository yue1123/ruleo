/**
 * i18n：把命令名后面的参数原样转给项目里装的 x18n（@x18n/cli），i18n 文案的查询、改名、翻译都经它。
 * ruleo 不实现 i18n 的检查，也不带 x18n：版本由项目（模板）固定。为什么见 docs/design/decisions/ruleo-cli.md#revision-i18n
 *
 *   pnpm ruleo i18n                  项目的状态（x18n status）
 *   pnpm ruleo i18n check --json     等于 x18n check --json
 *   pnpm ruleo --help i18n           这条命令自己的说明；写在后面的 --help 是 x18n 的帮助
 *
 * 检查经 `pnpm ruleo check i18n` 进 verify，在 check 插件里。
 */

import { definePlugin, defineArguments } from '../../index.ts'

export const i18nArguments = defineArguments({
  positionals: [
    {
      name: 'args',
      description: '原样转给 x18n 的命令和参数，如 check --json、rename a.b a.c --dry-run',
      variadic: true,
    },
  ],
})

export const i18n = definePlugin({
  name: 'i18n',
  apiVersion: 1,
  commands: {
    i18n: {
      description: 'i18n 文案：参数原样转给项目里装的 x18n',
      passthrough: true,
      args: i18nArguments,
      run: () => import('./forward.ts'),
    },
  },
})
