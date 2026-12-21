/**
 * ruleo 的进程外壳：除了入口 bin.ts，只有这里碰 process。内核（main.ts）拿到的是 Io，返回退出码；这里负责
 *
 * - 先开编译缓存，再加载内核
 * - 把结果写完再退出：管道是异步写的，直接退出会截断大输出；插件留下的定时器也拖不住进程
 * - 没被接住的异常和 rejection 走内核的报错输出，退出码 2
 * - 下游提前关了管道（`| head`）时安静退出
 * - Ctrl+C / 被终止时触发 `context.signal`，给插件一点时间收尾
 * - 终端交给子进程（`context.foreground`）期间，信号归子进程处理，等它收尾完再按它的退出码退出
 * - 在后台再起一个 ruleo（检查新版本），不等它
 * - 项目的 package.json 没写 "type" 时，不打印 Node 对 ruleo.config.ts 的 MODULE_TYPELESS_PACKAGE_JSON 提示
 * - 退出前看插件有没有留下还在运行的子进程：ruleo 一退出它就没人管了，提醒一句
 *
 * bin.ts 确定不交给项目里的 ruleo 以后才加载它、调用 start。交过去的话，那一份有自己的进程外壳，
 * 这里的处理（信号、警告、编译缓存）一样都不能注册，所以加载这个模块本身什么都不做。
 */

import type { ChildProcess } from 'node:child_process'

import { homedir } from 'node:os'
import { spawn } from 'node:child_process'
import { enableCompileCache } from 'node:module'

import type { Leftovers } from './main.ts'

/** 信号对应的退出码：128 + 信号编号 */
const SIGNAL_EXIT_CODES = { SIGINT: 130, SIGTERM: 143 } as const
/** 收到信号后最多等插件收尾多久（毫秒） */
const GRACE_PERIOD = 1000
/** process.getActiveResourcesInfo() 里子进程的类型 */
const CHILD_PROCESS = 'ProcessWrap'
/** 写完结果、关文件时 ruleo 自己的请求，马上就完成，不算留下的 */
const OWN_REQUESTS = new Set(['WriteWrap', 'ShutdownWrap', 'CloseReq'])

/**
 * `entry` 是 ruleo 的入口（src/bin.ts 或 dist/bin.mjs），交给内核当 `self.script`：
 * 再运行一次 ruleo、写进别的工具的命令都要指向它，不能是这个模块（构建以后它是带哈希的分块）
 */
export async function start(entry: string): Promise<void> {
  const argv = process.argv.slice(2)
  // 和 core/io.ts 的 isEnabled 一样判断，不能引用它：内核要等编译缓存打开以后再加载
  const isDebug =
    argv.includes('--debug') ||
    !['', '0', 'false'].includes((process.env.RULEO_DEBUG ?? '').toLowerCase())

  // 必须在加载内核之前，所以内核用动态 import。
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

  const { run, reportUncaught, reportUnfinished, reportLeftovers } = await import('./main.ts')

  const abort = new AbortController()
  const state: {
    /** 已经决定用哪个退出码退出 */
    exitCode?: number
    /** 收到信号后按它退出，不用命令自己的结果 */
    signalCode?: number
    /** 终端交给了这个子进程：它退出之前，信号都归它处理 */
    child?: ChildProcess
    /** 执行命令之前就在的资源（stdin、stdout、stderr 等），退出前比对出插件留下的 */
    baseline: string[]
  } = { baseline: [] }

  const io = {
    cwd: currentDirectory(),
    env: process.env,
    self: { node: process.execPath, script: entry },
    terminal:
      process.stdin.isTTY === true && process.stdout.isTTY === true
        ? { input: process.stdin, output: process.stdout }
        : undefined,
    stdoutIsTTY: process.stdout.isTTY === true,
    stderrTerminal: process.stderr.isTTY === true ? process.stderr : undefined,
    signal: abort.signal,
    stdout: (text: string) => {
      process.stdout.write(text)
    },
    stderr: (text: string) => {
      process.stderr.write(text)
    },
    foreground,
    background,
  }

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
    const finish = (): void => {
      flush(() => {
        quit(code)
      })
    }
    // 被中断时不提醒：Ctrl+C 发给了整个前台进程组，子进程自己也收到了
    if (state.signalCode !== undefined) {
      finish()
      return
    }
    settledLeftovers(state.baseline, (found) => {
      reportLeftovers(argv, io, found)
      finish()
    })
  }

  /**
   * 把终端交给子进程，等它退出。先把 ruleo 已经写的送出去：子进程直接写同一个终端，不能插到前面。
   * 怎么起、退出码怎么算和 testing.ts 共用 src/spawn.ts，用到时才加载（编译缓存要先打开）
   */
  async function foreground(
    command: string,
    parameters: string[],
    { cwd }: { cwd: string },
  ): Promise<number> {
    const { spawnTarget, childExitCode } = await import('./spawn.ts')
    // Windows 上找不到命令时这里就抛 ENOENT
    const target = spawnTarget(command, parameters, {
      platform: process.platform,
      environment: process.env,
    })
    return new Promise((resolve, reject) => {
      flush(() => {
        // 已经被中断：不再起下一步。起了也等不到它跑完，宽限期一到 ruleo 就退出，留下一个没人管的进程
        if (abort.signal.aborted) {
          resolve(state.signalCode ?? SIGNAL_EXIT_CODES.SIGINT)
          return
        }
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
          resolve(childExitCode(code, signal))
        })
      })
    })
  }

  /**
   * 独立会话（detached）：ruleo 退出、终端关掉都不影响它。从家目录起：它和当前的项目无关，
   * 不该再加载一遍项目的 ruleo.config.ts，也不占着项目目录。
   * unref 以后它不在 getActiveResourcesInfo() 里，退出前不会被当成插件留下的子进程
   */
  function background(parameters: string[]): void {
    const child = spawn(process.execPath, [entry, ...parameters], {
      cwd: homedir(),
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    })
    // 起不来就算了，下次再查
    child.on('error', () => {})
    child.unref()
  }

  function onUncaught(error: unknown): void {
    exit(reportUncaught(error, argv, io))
  }

  /** 下游不读了（`ruleo check | head -1`）：不是错误，按已经算出的结果退出 */
  function onStreamError(error: NodeJS.ErrnoException): void {
    if (error.code === 'EPIPE') quit(state.exitCode ?? 0)
    onUncaught(error)
  }

  process.stdout.on('error', onStreamError)
  // stderr 上只有日志和报错，没人读了不影响结果：接着跑完，结果和退出码照常。
  // 不能像 stdout 那样退出：stdout 只在算出结果以后才写，这里多半还没跑完，退出码会变成 0
  process.stderr.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code !== 'EPIPE') onUncaught(error)
  })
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
      if (state.signalCode !== undefined) quit(code)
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

  // stdin、stdout、stderr 上面已经用过（建好了），信号的监听不算在内（Node 不让它们拖住进程）
  state.baseline = process.getActiveResourcesInfo()
  // 不用 await 等它：Promise 不结束时 Node 会直接以 13 退出，轮不到上面的 beforeExit
  void run(argv, io)
    .then((code) => {
      exit(state.signalCode ?? code)
    })
    .catch(onUncaught)
}

/**
 * 立刻结束进程。规则只认带 #! 的文件是命令行程序，进程外壳从入口 bin.ts 拆出来以后没有了；
 * 什么时候退出（写完结果、收到第二次信号、下游关了管道）本来就是外壳要决定的
 */
function quit(code: number): never {
  // eslint-disable-next-line unicorn/no-process-exit -- 见上面的说明
  process.exit(code)
}

/** 当前目录已经被删除时 Node 会抛错：给空字符串，由内核报成一句能看懂的话 */
function currentDirectory(): string {
  try {
    return process.cwd()
  } catch {
    return ''
  }
}

/**
 * 刚结束的子进程（插件已经等到了它的 close 事件）要到这一圈事件循环的 close 阶段才从列表里拿掉，
 * 马上看会被当成还在运行。看到有子进程时等过两次 check 阶段（必定经过一次 close 阶段）再看一遍；
 * 没有时不等，退出不变慢
 */
function settledLeftovers(baseline: string[], then: (found: Leftovers) => void): void {
  const found = leftovers(baseline)
  if (found.children === 0) {
    then(found)
    return
  }
  setImmediate(() => {
    setImmediate(() => {
      then(leftovers(baseline))
    })
  })
}

/** 执行命令以后多出来的、还拖着进程的资源（unref 过的不算）：子进程单独数，其余的只列类型 */
function leftovers(baseline: string[]): Leftovers {
  const remaining = [...baseline]
  const added: string[] = []
  for (const resource of process.getActiveResourcesInfo()) {
    const index = remaining.indexOf(resource)
    if (index === -1) added.push(resource)
    else remaining.splice(index, 1)
  }
  return {
    children: added.filter((resource) => resource === CHILD_PROCESS).length,
    others: added.filter((resource) => resource !== CHILD_PROCESS && !OWN_REQUESTS.has(resource)),
  }
}
