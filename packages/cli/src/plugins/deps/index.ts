/**
 * deps：依赖的版本。看哪些能升、哪些不能升和为什么，升级（写在 catalog 里的改 catalog），
 * 以及把几个包都写了的依赖提取到 pnpm-workspace.yaml 的 catalog。
 *
 *   pnpm ruleo deps                         列出可以升级的，不改文件；等于 pnpm ruleo deps list
 *   pnpm ruleo deps update vue vite         升级写明的；不写名字时在终端里选
 *   pnpm ruleo deps update --minor          升级全部不跨大版本的，也可以加上名字
 *   pnpm ruleo deps catalog vue             把 vue 提取到 catalog；不写名字时在终端里选
 *
 * 查版本交给 pnpm（它管 registry、登录和 minimumReleaseAge），写文件自己来：`pnpm update` 会清掉
 * pnpm-workspace.yaml 的注释。为什么见 docs/design/decisions/ruleo-cli.md#revision-deps
 */

import { definePlugin, defineArguments } from '../../index.ts'

export const updateArguments = defineArguments({
  positionals: [
    {
      name: 'names',
      description: '要升级的依赖，可以用 * 匹配，如 vue "@vue/*"；不写时在终端里选',
      variadic: true,
    },
  ],
  options: {
    minor: {
      type: 'boolean',
      description: '只升到现在的大版本里最新的（0.x 的次版本算大版本）；不写名字时升全部',
    },
    all: { type: 'boolean', description: '升级全部可以升级的，包括大版本' },
  },
})

export const catalogArguments = defineArguments({
  positionals: [
    {
      name: 'names',
      description: '要提取的依赖，可以用 * 匹配；不写时在终端里选，没有终端时只列出来',
      variadic: true,
    },
  ],
  options: {
    all: { type: 'boolean', description: '提取全部有两个以上的包在用的依赖' },
    highest: {
      type: 'boolean',
      description: '各包写的版本不一样时，统一成最高的那个；不写时不动它们',
    },
  },
})

export const dependencies = definePlugin({
  name: 'deps',
  apiVersion: 1,
  commands: {
    deps: {
      description: '依赖的版本：列出可以升级的、升级、提取到 catalog',
      default: 'list',
      subcommands: {
        list: {
          description: '列出可以升级的依赖，不能升的写明原因；不改文件',
          run: () => import('./list.ts'),
        },
        update: {
          description: '升级依赖并安装，写在 catalog 里的改 catalog',
          args: updateArguments,
          run: () => import('./update.ts'),
        },
        catalog: {
          description: '把几个包都写了的依赖提取到 pnpm-workspace.yaml 的 catalog',
          args: catalogArguments,
          run: () => import('./catalog.ts'),
        },
      },
    },
  },
})
