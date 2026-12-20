/**
 * generate：按模板仓库里声明的生成器（根目录的 generators.json）生成常用代码：页面、组件、composable / hook、
 * store、api、包。agent 照着生成器写命令，不用猜项目的约定，生成的文件每次都一样。
 *
 *   pnpm ruleo generate list                                    列出生成器，每个带一条能直接运行的用法；
 *                                                              只写 pnpm ruleo generate 时就是它
 *   pnpm ruleo generate new <生成器> <名字> [--set 选项=值]…    生成；默认只写新文件，从不覆盖、不改已有的文件
 *   pnpm ruleo generate new <生成器> <名字> --patch             不写文件，输出新文件的 git diff
 *
 * 生成器和 create-ruleo 的项目模板在同一个模板仓库里。从哪个仓库拉：--source / --ref，其次 ruleo.config.ts 的
 * generate，再其次是项目根目录 package.json 的 ruleo.template（create 记下的），最后是 @ruleo/templates 默认的模板仓库。项目可以在 ruleo.config.ts 的 generate.names 里给生成器的名字
 * 加规则，叠加在模板仓库的规则上。入口只放声明：拉取和渲染执行到时才加载。
 */

import { definePlugin, defineArguments } from '../../index.ts'

const SOURCE = {
  type: 'string',
  description: '模板仓库的 git 地址或本地目录，临时代替 ruleo.config.ts 的 generate.source',
} as const

const REF = {
  type: 'string',
  description: '模板仓库的分支、tag 或 commit，临时代替 generate.ref',
} as const

export const listArguments = defineArguments({ options: { source: SOURCE, ref: REF } })

export const newArguments = defineArguments({
  positionals: [
    {
      name: 'generator',
      description: '生成器名，pnpm ruleo generate list 列出全部',
      required: true,
    },
    {
      name: 'name',
      description: '要生成的东西的名字，写法见 pnpm ruleo generate list 里的例子',
      required: true,
    },
  ],
  options: {
    set: {
      type: 'string',
      multiple: true,
      description: '生成器的选项，写成 选项=值',
    },
    package: {
      type: 'string',
      description: '写到哪个包：包名或相对仓库根目录的目录，默认是当前目录所在的包',
    },
    source: SOURCE,
    ref: REF,
  },
})

export const generate = definePlugin({
  name: 'generate',
  apiVersion: 1,
  commands: {
    generate: {
      aliases: ['g'],
      description: '按模板仓库里的生成器生成页面、组件等常用代码',
      default: 'list',
      subcommands: {
        list: {
          description: '列出生成器，每个带一条能直接运行的用法',
          args: listArguments,
          run: () => import('./list.ts'),
        },
        new: {
          description: '按一个生成器新建文件；只新建，有冲突时一个都不写',
          args: newArguments,
          run: () => import('./new.ts'),
        },
      },
    },
  },
})
