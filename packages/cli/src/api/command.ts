/**
 * 命令和子命令执行时的契约：`run` 模块导出什么、返回什么。
 *
 * 这里的类型都按「args 的类型」参数化，不按参数的声明：按声明参数化的函数类型别名，
 * TypeScript 判断不出它随声明怎么变，会把按不同声明写的 run 当成可以互相替换。
 */

import type { ContextOf } from './context.ts'
import type { ArgumentValues } from './arguments.ts'

/** 发现的一个问题 */
export interface Issue {
  /** 第一句是改法 */
  message: string
  file?: string
  line?: number
  rule?: string
}

/** `run` 只返回数据，由内核输出成文字或 JSON、标上来源、决定退出码 */
export interface Result {
  /** false 时退出码是 1 */
  ok: boolean
  issues?: Issue[]
  /** `--json` 时原样输出 */
  data?: unknown
  /** 文字模式下的正文（报告、表格）；不写时只有一行状态和 issues */
  text?: string
  /** `--patch` 时输出的 git diff */
  patch?: string
  /**
   * 进程按这个退出码退出（0–255 的整数），文字模式下不输出状态行：命令把终端交给了子进程（`foreground`）、
   * 被使用者取消、或本来就不该有输出（在后台运行）时用。只有一次只执行一条的能设：`multiple` 的命令里的子命令不能
   */
  exitCode?: number
}

export type Handler<Values = ArgumentValues, Options = unknown> = (
  context: ContextOf<Values, Options>,
) => Promise<Result> | Result

/** `run` 所在模块：插件入口只放声明，执行到时才动态 import，重的依赖不会拖慢每次启动 */
interface RunModule<Values = ArgumentValues, Options = unknown> {
  run: Handler<Values, Options>
}

/** 写成 `() => import('./xxx.ts')`：执行到这一条时内核才调用 */
export type LoadRun<Values = ArgumentValues, Options = unknown> = () => Promise<
  RunModule<Values, Options>
>
