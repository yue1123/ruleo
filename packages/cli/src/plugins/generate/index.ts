/**
 * generate：按模板仓库里声明的生成器（根目录的 generators.json）生成常用代码：页面、组件、composable / hook、
 * store、api、包。agent 照着生成器写命令，不用猜项目的约定，生成的文件每次都一样。
 *
 *   pnpm ruleo generate                                     列出生成器，每个带一条能直接运行的用法
 *   pnpm ruleo generate <生成器> <名字> [--set 选项=值]…    生成；默认只写新文件，从不覆盖、不改已有的文件
 *   pnpm ruleo generate <生成器> <名字> --patch             不写文件，输出新文件的 git diff
 *
 * 生成器和 create-ruleo 的项目模板在同一个模板仓库里。从哪个仓库拉：--source / --ref，其次 ruleo.config.ts 的
 * generate，最后是 @ruleo/create 默认的模板仓库。项目可以在 ruleo.config.ts 的 generate.names 里给生成器的名字
 * 加规则，叠加在模板仓库的规则上。入口只放声明：拉取和渲染执行到时才加载。
 */

import { definePlugin, defineArguments } from '../../index.ts'

export const generateArguments = defineArguments({
  positionals: [
    { name: 'generator', description: '生成器名；不写时列出全部生成器' },
    { name: 'name', description: '要生成的东西的名字，写法见生成器的例子' },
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
    source: {
      type: 'string',
      description: '模板仓库的 git 地址或本地目录，临时代替 ruleo.config.ts 的 generate.source',
    },
    ref: { type: 'string', description: '模板仓库的分支、tag 或 commit，临时代替 generate.ref' },
  },
})

export const generate = definePlugin({
  name: 'generate',
  apiVersion: 1,
  commands: {
    generate: {
      description: '按模板仓库里的生成器生成页面、组件等常用代码',
      args: generateArguments,
      run: () => import('./run.ts'),
    },
  },
})
