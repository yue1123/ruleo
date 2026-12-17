/**
 * create：从模板仓库创建项目（templates.json 里的模板，按层组合），沿用 @ruleo/* 的统一规范。
 *
 *   pnpm ruleo create [目录] [--template <模板>] [--source <地址>] [--ref <ref>]
 *
 * `pnpm create @ruleo` 运行的也是这一条（@ruleo/create 只把参数转过来）：两种写法的提问、报错和输出完全一样，
 * 所以报错和提示里只写参数，不写命令名。生成的项目在根目录 package.json 的 ruleo.template 记下模板和来源，
 * 之后 `ruleo generate` 从同一个模板仓库拉生成器。入口只放声明：拉取和生成执行到时才加载。
 */

import { definePlugin, defineArguments } from '../../index.ts'

export const createArguments = defineArguments({
  positionals: [
    {
      name: 'directory',
      description: '项目目录，目录名就是 package.json 的 name；不写时在终端里询问',
    },
  ],
  options: {
    template: {
      type: 'string',
      short: 't',
      description: '模板名；不写时列出模板仓库里的模板供选择',
    },
    source: {
      type: 'string',
      description:
        '模板仓库：git 地址，或本地目录（调试模板用，不写 --ref 时直接读工作区）；不写时用 ruleo.config.ts 的 generate.source，再其次是默认的模板仓库',
    },
    ref: {
      type: 'string',
      description: '模板仓库的分支、tag 或 commit，默认 main',
    },
  },
})

export const create = definePlugin({
  name: 'create',
  apiVersion: 1,
  commands: {
    create: {
      description: '从模板仓库创建项目，lint、检查、hooks、测试都已配好',
      // 常在别的项目里、或还没装依赖的仓库里运行（pnpm create @ruleo）：那里的 ruleo.config.ts 读不了也要能建
      standalone: true,
      args: createArguments,
      run: () => import('./create.ts'),
    },
  },
})
