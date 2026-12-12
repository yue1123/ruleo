/** check：只声明组命令，单项由各插件加进来（内置的 typecheck、lint 等在实施方案的阶段 2 加入） */

import { definePlugin } from '../../index.ts'

export const check = definePlugin({
  name: 'check',
  apiVersion: 1,
  commands: {
    check: { description: '跑所有检查单项，汇总结果', group: true },
  },
})
