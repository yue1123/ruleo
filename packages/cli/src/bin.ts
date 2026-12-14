#!/usr/bin/env node
/**
 * ruleo 的进程外壳：只有这里碰 process。内核（main.ts）拿到的是 Io，返回退出码；这里负责
 *
 * - 先开编译缓存，再加载内核
 * - 把结果写完再退出：管道是异步写的，直接退出会截断大输出；插件留下的定时器也拖不住进程
 * - 没被接住的异常和 rejection 走内核的报错输出，退出码 2
 * - 下游提前关了管道（`| head`）时安静退出
 * - Ctrl+C / 被终止时触发 `context.signal`，给插件一点时间收尾
 *
 *   pnpm ruleo <命令> [参数] [--json] [--patch] [--debug]
 */

import { enableCompileCache } from 'node:module'

const argv = process.argv.slice(2)
const isDebug =
  argv.includes('--debug') || !['', '0', 'false', undefined].includes(process.env.RULEO_DEBUG)

// 必须在加载内核之前：静态 import 会先于这里执行，所以内核用动态 import。
// 缓存的是编译结果（包括类型擦除后的 ruleo.config.ts 和插件）；收集覆盖率时不开，V8 对缓存出来的函数统计不准
if (process.env.NODE_V8_COVERAGE === undefined) enableCompileCache()
// 发布的产物带 source map：调试时让堆栈指回源码（只对之后加载的模块生效）
if (isDebug) process.setSourceMapsEnabled(true)

const { run, reportUncaught, reportUnfinished } = await import('./main.ts')

/** 信号对应的退出码：128 + 信号编号 */
const SIGNAL_EXIT_CODES = { SIGINT: 130, SIGTERM: 143 } as const
/** 收到信号后最多等插件收尾多久（毫秒） */
const GRACE_PERIOD = 1000

const abort = new AbortController()
const state: {
  /** 已经决定用哪个退出码退出 */
  exitCode?: number
  /** 收到信号后按它退出，不用命令自己的结果 */
  signalCode?: number
} = {}

/** 等 stdout 和 stderr 里的内容都写出去再退出 */
function exit(code: number): void {
  if (state.exitCode !== undefined) return
  state.exitCode = code
  process.exitCode = code
  process.stdout.write('', () => {
    process.stderr.write('', () => {
      process.exit(code)
    })
  })
}

const io = {
  cwd: process.cwd(),
  env: process.env,
  isTTY: process.stdin.isTTY === true && process.stdout.isTTY === true,
  stdoutIsTTY: process.stdout.isTTY === true,
  signal: abort.signal,
  stdout: (text: string) => {
    process.stdout.write(text)
  },
  stderr: (text: string) => {
    process.stderr.write(text)
  },
}

function onUncaught(error: unknown): void {
  exit(reportUncaught(error, argv, io))
}

/** 下游不读了（`ruleo check | head -1`）：不是错误，按已经算出的结果退出 */
function onStreamError(error: NodeJS.ErrnoException): void {
  if (error.code === 'EPIPE') process.exit(state.exitCode ?? 0)
  onUncaught(error)
}

process.stdout.on('error', onStreamError)
process.stderr.on('error', onStreamError)
process.on('uncaughtException', onUncaught)
process.on('unhandledRejection', onUncaught)

for (const [signal, code] of Object.entries(SIGNAL_EXIT_CODES)) {
  // once：再按一次 Ctrl+C 走 Node 的默认行为，立刻结束
  process.once(signal, () => {
    state.signalCode = code
    process.exitCode = code
    abort.abort()
    setTimeout(() => {
      exit(code)
    }, GRACE_PERIOD).unref()
  })
}

// 命令没执行完事件循环就空了（run 返回了一个永远不结束的 Promise）：不能当成成功悄悄退出
process.on('beforeExit', () => {
  if (state.exitCode === undefined && !abort.signal.aborted) exit(reportUnfinished(argv, io))
})

// 不用顶层 await 等它：Promise 不结束时 Node 会直接以 13 退出，轮不到上面的 beforeExit
void run(argv, io)
  .then((code) => {
    exit(state.signalCode ?? code)
  })
  .catch(onUncaught)
