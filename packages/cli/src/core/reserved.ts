/** 内核保留的名字：每个命令都有的全局参数。插件的参数不能和它们重名 */

/** 全局参数都是布尔开关，写在命令名前后都行 */
export const GLOBAL_FLAGS = {
  help: { short: 'h', description: '查看用法' },
  json: { short: undefined, description: '输出 JSON（报错也是）' },
  patch: { short: undefined, description: '只输出各项给出的改法（git diff）' },
  debug: { short: undefined, description: '在 stderr 打印每一步做了什么、花了多久，报错带堆栈' },
} as const

/** 补全脚本按下 Tab 时调用的命令名（`ruleo __complete <词…>`），不在帮助里。插件的命令名以字母开头，不会和它重名 */
export const COMPLETE_COMMAND = '__complete'

export type GlobalFlag = keyof typeof GLOBAL_FLAGS
export type GlobalFlags = Record<GlobalFlag, boolean>

export function isGlobalFlag(name: string): name is GlobalFlag {
  return Object.hasOwn(GLOBAL_FLAGS, name)
}

/** 全局参数用掉的简写字母 */
export function isGlobalShort(short: string): boolean {
  return Object.values(GLOBAL_FLAGS).some((flag) => flag.short === short)
}
