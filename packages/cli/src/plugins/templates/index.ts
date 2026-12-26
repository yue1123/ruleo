/**
 * templates：给维护模板仓库的人用的命令。现在有一条：
 *
 *   pnpm ruleo templates init <目录>    新建一个模板仓库，带能直接用的项目模板和生成器
 *
 * 建出来的仓库交给 `ruleo create`（templates.json）和 `ruleo generate`（generators.json）用。
 * 入口只放声明：骨架的内容执行到时才加载。
 */

import { definePlugin, defineArguments } from '../../index.ts'

export const initArguments = defineArguments({
  positionals: [
    {
      name: 'directory',
      description: '模板仓库的目录，要不存在或是空的',
      required: true,
    },
  ],
})

export const templates = definePlugin({
  name: 'templates',
  apiVersion: 1,
  commands: {
    templates: {
      description: '新建自己的模板仓库，给 create 和 generate 用',
      // 建模板仓库时多半不在项目里
      standalone: true,
      subcommands: {
        init: {
          description: '新建一个模板仓库，带 Vue、React 的项目模板和页面、组件、hook 生成器',
          args: initArguments,
          run: () => import('./init.ts'),
        },
      },
    },
  },
})
