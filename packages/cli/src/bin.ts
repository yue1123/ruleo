#!/usr/bin/env node
/**
 * ruleo 的进程外壳：只有这里碰 process。内核（main.ts）拿到的是 Io，返回退出码；这里负责
 *
 * - 先开编译缓存，再加载内核
 * - 把结果写完再退出：管道是异步写的，直接退出会截断大输出；插件留下的定时器也拖不住进程
 * - 没被接住的异常和 rejection 走内核的报错输出，退出码 2
 * - 下游提前关了管道（`| head`）时安静退出
 * - Ctrl+C / 被终止时触发 `context.signal`，给插件一点时间收尾
 * - 终端交给子进程（`context.foreground`）期间，信号归子进程处理，等它收尾完再按它的退出码退出
 * - 项目的 package.json 没写 "type" 时，不打印 Node 对 ruleo.config.ts 的 MODULE_TYPELESS_PACKAGE_JSON 提示
 *
 *   pnpm ruleo <命令> [参数] [--json] [--patch] [--debug]
 */

import type { ChildProcess } from 'node:child_process'

import { constants } from 'node:os'
import { spawn } from 'node:child_process'
import { enableCompileCache } from 'node:module'

const argv = process.argv.slice(2)
const isDebug =
  argv.includes('--debug') || !['', '0', 'false', undefined].includes(process.env.RULEO_DEBUG)

// 必须在加载内核之前：静态 import 会先于这里执行，所以内核用动态 import。
// 缓存的是编译结果（包括类型擦除后的 ruleo.config.ts 和插件）；收集覆盖率时不开，V8 对缓存出来的函数统计不准
if (process.env.NODE_V8_COVERAGE === undefined) enableCompileCache()
// 发布的产物带 source map：调试时让堆栈指回源码（只对之后加载的模块生效）
if (isDebug) process.setSourceMapsEnabled(true)

// ruleo.config.ts 和它引入的插件由 Node 原生加载。项目的 package.json 没写 "type" 时，Node 每次都提示
// MODULE_TYPELESS_PACKAGE_JSON：配置文件本来就要写成 ESM，这条提示只是噪音，使用方也不该为它改 package.json。
// 只拦这一条，其余的警告照常交给 Node 默认的处理（它就是 process 上已有的那个 warning 监听）
const printWarnings = process.listeners('warning')
process.removeAllListeners('warning')
process.on('warning', (warning: Error & { code?: string }) => {
  if (warning.code === 'MODULE_TYPELESS_PACKAGE_JSON') return
  for (const print of printWarnings) print(warning)
})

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
  /** 终端交给了这个子进程：它退出之前，信号都归它处理 */
  child?: ChildProcess
} = {}

/** 等 stdout 和 stderr 里已经写的内容都送出去 */
function flush(then: () => void): void {
  process.stdout.write('', () => {
    process.stderr.write('', then)
  })
}

function exit(code: number): void {
  if (state.exitCode !== undefined) return
  state.exitCode = code
  process.exitCode = code
  flush(() => {
    process.exit(code)
  })
}

/**
 * 把终端交给子进程，等它退出。先把 ruleo 已经写的送出去：子进程直接写同一个终端，不能插到前面。
 * Windows 上 pnpm 是 .cmd，要经 cmd.exe 起（src/windows.ts），只在 Windows 上加载
 */
async function foreground(
  command: string,
  parameters: string[],
  { cwd }: { cwd: string },
): Promise<number> {
  let target = { command, parameters, windowsVerbatimArguments: false }
  if (process.platform === 'win32') {
    const { windowsTarget } = await import('./windows.ts')
    target = windowsTarget(command, parameters, process.env)
  }
  return new Promise((resolve, reject) => {
    flush(() => {
      const child = spawn(target.command, target.parameters, {
        cwd,
        stdio: 'inherit',
        windowsVerbatimArguments: target.windowsVerbatimArguments,
      })
      state.child = child
      child.on('error', (error) => {
        state.child = undefined
        reject(error)
      })
      child.on('close', (code, signal) => {
        state.child = undefined
        // 被信号结束时没有退出码：和 shell 一样记成 128 + 信号编号
        resolve(code ?? 128 + (signal === null ? 0 : constants.signals[signal]))
      })
    })
  })
}

const io = {
  cwd: process.cwd(),
  env: process.env,
  terminal:
    process.stdin.isTTY === true && process.stdout.isTTY === true
      ? { input: process.stdin, output: process.stdout }
      : undefined,
  stdoutIsTTY: process.stdout.isTTY === true,
  signal: abort.signal,
  stdout: (text: string) => {
    process.stdout.write(text)
  },
  stderr: (text: string) => {
    process.stderr.write(text)
  },
  foreground,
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
  process.on(signal, () => {
    // 终端交给了子进程：Ctrl+C 由终端发给整个前台进程组，子进程自己收得到；SIGTERM 多半只发给了 ruleo，转给它。
    // ruleo 不中断、不计时，等子进程收尾完再按它的退出码退出：宽限期一到就退的话，提示符会先回来，收尾的输出写在提示符后面
    if (state.child !== undefined) {
      if (signal === 'SIGTERM') state.child.kill('SIGTERM')
      return
    }
    // 再收到一次：不再等插件收尾，立刻结束
    if (state.signalCode !== undefined) process.exit(code)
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
