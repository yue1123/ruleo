/**
 * 提示里让人运行的 ruleo 怎么写：装在项目里的是 `pnpm ruleo`，只有全局安装的是 `ruleo`（那时 `pnpm ruleo` 找不到命令）。
 * 报错、帮助和「接下来」里的命令都用它拼，不直接写死。是哪一种由入口 bin.ts 判断，内核开始执行时记在这里：
 * 拼提示的地方很多、很深，不为它一层层传参数。
 *
 * 只能在执行时调用：在模块顶层（包括插件的声明）取到的是还没设置的默认值
 */

const PROJECT_COMMAND = 'pnpm ruleo'

const state = { command: PROJECT_COMMAND }

/** 提示里的命令前缀：`运行 ${ruleoCommand()} check` */
export function ruleoCommand(): string {
  return state.command
}

/** 只由内核调用，每次运行开始时设置 */
export function setRuleoCommand(command: string = PROJECT_COMMAND): void {
  state.command = command
}
