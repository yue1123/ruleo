/**
 * bug：把 ruleo 出的错整理成 issue。
 *
 *   ruleo bug           有记下的报错时在终端里选一条（默认最近的），没有时只整理环境信息
 *   ruleo bug --last    直接用最近的一条
 *
 * 报错由内核在出错时记进 ~/.ruleo/bugs/（多半是 ruleo 自己的问题时才记），经上下文的 `bugs` 读。
 * 终端前的人：先显示内容，再复制到剪贴板、在浏览器里打开预填好的新建 issue 页面。
 * agent、CI、--json：只输出内容和地址。不调用任何 API 自动创建 issue：内容发出去之前由人自己看。
 */

import type { Open } from './system.ts'
import type { Copy } from '../../index.ts'

import { definePlugin, defineArguments } from '../../index.ts'

export const bugArguments = defineArguments({
  options: {
    last: { type: 'boolean', description: '直接用最近记下的那次报错，不选' },
  },
})

/** 测试里换掉，不真的改剪贴板、开浏览器；不写时用系统自带的命令 */
export interface BugOptions {
  copy?: Copy
  open?: Open
}

export const bug = definePlugin({
  name: 'bug',
  apiVersion: 1,
  commands: {
    bug: {
      aliases: ['issue'],
      description: '把 ruleo 最近出的错整理成 issue：复制内容，打开新建 issue 的页面',
      // 项目配置读不了时也要能报告问题
      standalone: true,
      args: bugArguments,
      run: () => import('./run.ts'),
    },
  },
})
