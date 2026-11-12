import type { Config } from '../types.ts'

import { pluginAntfu } from '../modules.ts'

/** eslint-plugin-antfu（来自 aa）：链式调用换行一致、顶层函数用 function 声明 */
export function antfu(): Config[] {
  return [
    {
      name: 'ruleo/antfu',
      plugins: { antfu: pluginAntfu },
      rules: {
        'antfu/consistent-chaining': 'error',
        'antfu/top-level-function': 'error',
      },
    },
  ]
}
