/**
 * 进程外壳（src/bin.ts）管的事，只能起真实的进程来测：退出码、管道、信号、没接住的异常、
 * 模块加载（懒加载、编译缓存）。命令行本身的行为在 cli.test.ts 里用进程内的方式测。
 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'
import { spawn, spawnSync } from 'node:child_process'
import {
  cpSync,
  mkdirSync,
  existsSync,
  readdirSync,
  symlinkSync,
  readFileSync,
  realpathSync,
} from 'node:fs'

import type { ProcessRun, FileContent } from './helpers.ts'

import { driveTerminal } from './pseudo-terminal.ts'
import { screenOf, waitUntil, hasPython, humanEnvironment } from './terminal.ts'
import {
  BIN,
  write,
  runBin,
  project,
  scratchHome,
  buildPackage,
  PACKAGE_ROOT,
  HELLO_PROJECT,
} from './helpers.ts'

/** 本包目录的真实路径，和 ruleo 报出来的一样（没有结尾的 /） */
const SELF = realpathSync(PACKAGE_ROOT)

/** 正在运行的版本：发版时会变，不能写死 */
const { version: VERSION } = JSON.parse(
  readFileSync(path.join(PACKAGE_ROOT, 'package.json'), 'utf8'),
) as { version: string }

/** 每条命令的 run 直接写在配置里：这里测的是进程，不是插件的写法 */
const PROCESS_PROJECT = {
  'package.json': JSON.stringify({ name: 'fixture', private: true, type: 'module' }),
  'ruleo.config.ts': String.raw`
import { spawn } from 'node:child_process'

const command = (handler) => ({ description: '测试用', run: async () => ({ run: handler }) })

export default {
  plugins: [
    {
      name: 'p',
      apiVersion: 1,
      commands: {
        ok: command(() => ({ ok: true })),
        issues: command(() => ({ ok: false })),
        crash: command(() => { throw new Error('炸了') }),
        // 用上下文给的位置再运行一次自己
        again: command(async ({ self, foreground, cwd }) => {
          const code = await foreground(self.node, [self.script, 'ok'], { cwd })
          return { ok: code === 0 }
        }),
        // 2 MB：超过管道的缓冲区，没写完就退出会被截断
        big: command(() => ({ ok: true, text: ('x'.repeat(99) + '\n').repeat(20_000) })),
        timer: command(() => { setInterval(() => {}, 1000); return { ok: true } }),
        never: command(() => new Promise(() => {})),
        dangling: command(() => {
          void Promise.reject(new Error('没人接的 rejection'))
          return new Promise((resolve) => setTimeout(() => resolve({ ok: true }), 200))
        }),
        later: command(() => {
          setTimeout(() => { throw new Error('定时器里抛错') }, 10)
          return new Promise((resolve) => setTimeout(() => resolve({ ok: true }), 200))
        }),
        // 收到中断就收尾
        polite: command(({ signal, log }) => new Promise((resolve) => {
          const timer = setTimeout(() => resolve({ ok: true }), 30_000)
          signal.addEventListener('abort', () => { clearTimeout(timer); log.info('收尾'); resolve({ ok: true }) })
          log.info('ready')
        })),
        // 有进度可看的长任务，被中断时不收尾
        slow: command(({ progress }) =>
          progress('慢慢做', () => new Promise((resolve) => setTimeout(() => resolve({ ok: true }), 30_000))),
        ),
        // 正显示着进度时有一个没人接的异常
        'slow:crash': command(({ progress }) => {
          setTimeout(() => { throw new Error('定时器里抛错') }, 500)
          return progress('慢慢做', () => new Promise(() => {}))
        }),
        // 不理会中断
        stubborn: command(({ log }) => new Promise((resolve) => {
          setTimeout(() => resolve({ ok: true }), 30_000)
          log.info('ready')
        })),
        // 一边写日志一边跑，最后发现问题
        chatty: command(async ({ log }) => {
          for (let index = 0; index < 20; index += 1) {
            log.info('第 ' + index + ' 行')
            await new Promise((resolve) => setTimeout(resolve, 20))
          }
          return { ok: false }
        }),
        // 被中断之后才要把终端交给子进程
        tardy: command(async ({ foreground, cwd, log, signal }) => {
          await new Promise((resolve) => {
            const timer = setTimeout(resolve, 30_000)
            signal.addEventListener('abort', () => { clearTimeout(timer); resolve() })
            log.info('ready')
          })
          const code = await foreground(process.execPath, ['started.mjs'], { cwd })
          return { ok: code === 0, exitCode: code }
        }),
        // 把终端交给子进程，按它的退出码退出
        handover: command(async ({ foreground, cwd }) => {
          const code = await foreground(process.execPath, ['child.mjs'], { cwd })
          return { ok: code === 0, exitCode: code }
        }),
        // 交出终端给一个马上结束的子进程，等它结束就返回
        quick: command(async ({ foreground, cwd }) => {
          const code = await foreground(process.execPath, ['-e', ''], { cwd })
          return { ok: code === 0 }
        }),
        // 起了子进程不等它（它自己 2 秒后结束）
        orphan: command(() => {
          spawn(process.execPath, ['-e', 'setTimeout(() => {}, 2000)'], { stdio: 'ignore' })
          return { ok: true }
        }),
      },
    },
  ],
}
`,
  'started.mjs': `import { writeFileSync } from 'node:fs'\nwriteFileSync('started.txt', '')\n`,
  // 收到 SIGINT 后收尾 0.5 秒再以 5 退出；不处理 SIGTERM
  'child.mjs': `
process.on('SIGINT', () => {
  console.error('收到 SIGINT')
  setTimeout(() => { console.error('收尾完'); process.exit(5) }, 500)
})
setInterval(() => {}, 1000)
console.error('ready')
`,
}

describe('退出码', () => {
  it.each([
    ['通过', ['ok'], 0],
    ['发现问题', ['issues'], 1],
    ['命令出错', ['crash'], 2],
    ['命令行写错', ['nope'], 2],
    ['帮助', ['--help'], 0],
  ])('%s → %i', (_, argv, status) => {
    expect(runBin(project(PROCESS_PROJECT), argv).status).toBe(status)
  })

  it('报错写到 stderr，--json 时是 stdout 上的一份 JSON', () => {
    const cwd = project(PROCESS_PROJECT)
    const text = runBin(cwd, ['crash'])
    expect(text.stdout).toBe('')
    expect(text.stderr).toContain('插件「p」的 crash 出错了')

    const json = runBin(cwd, ['crash', '--json'])
    expect(json.stderr).toBe('')
    expect(JSON.parse(json.stdout)).toMatchObject({ ok: false, error: { code: 'PLUGIN_CRASHED' } })
  })
})

it('上下文的 self 指向正在运行的这个 ruleo：能用它再运行一次', () => {
  const { status, stdout } = runBin(project(PROCESS_PROJECT), ['again'])
  expect(status).toBe(0)
  expect(stdout).toContain('✓ ok')
})

// 起真实进程：Vitest 里 @ruleo/cli 能解析到本包自己
it('配置引用的 @ruleo/cli 还没装（刚克隆的项目，用全局的 ruleo）：提示先安装依赖', () => {
  const root = project({
    'package.json': { name: 'app', type: 'module' },
    'ruleo.config.ts':
      "import { defineConfig } from '@ruleo/cli'\n\nexport default defineConfig({})\n",
  })
  const { status, stderr } = runBin(root, ['info'])
  expect(status).toBe(2)
  expect(stderr.split('\n', 1)[0]).toBe(
    `先安装依赖（pnpm install）再运行：${path.join(root, 'ruleo.config.ts')} 引用的 @ruleo/cli 还没有装。`,
  )
})

describe('输出', () => {
  it('package.json 没写 type 时，不打印 Node 对 ruleo.config.ts 的 MODULE_TYPELESS_PACKAGE_JSON 提示，别的警告照常', () => {
    const root = project({
      'package.json': JSON.stringify({ name: 'fixture', private: true }),
      'ruleo.config.ts': `
process.emitWarning('别的警告')
export default {
  plugins: [{ name: 'p', apiVersion: 1, commands: { ok: { description: 'x', run: async () => ({ run: () => ({ ok: true }) }) } } }],
}
`,
    })
    const { status, stderr } = runBin(root, ['ok'])
    expect(status).toBe(0)
    expect(stderr).not.toContain('MODULE_TYPELESS_PACKAGE_JSON')
    expect(stderr).toContain('别的警告')
  })

  it('大输出接管道不会被截断', () => {
    const { status, stdout } = runBin(project(PROCESS_PROJECT), ['big'])
    expect(status).toBe(0)
    expect(stdout).toHaveLength('✓ big（p）\n'.length + 100 * 20_000)
  })

  it('下游提前关了管道（| head -1）时安静退出，不打印 EPIPE 的堆栈', () => {
    const cwd = project(PROCESS_PROJECT)
    const command = `"${process.execPath}" "${BIN}" big | head -1`
    const result = spawnSync('sh', ['-c', command], { cwd, encoding: 'utf8' })
    expect(result.stdout).toBe('✓ big（p）\n')
    expect(result.stderr).toBe('')
  })

  it('读 stderr 的下游提前关了：检查照常跑完，结果和退出码不变', () => {
    const cwd = project(PROCESS_PROJECT)
    const command = `{ "${process.execPath}" "${BIN}" chatty 2>&1 >out.txt; echo $? >code.txt; } | head -1`
    expect(spawnSync('sh', ['-c', command], { cwd, encoding: 'utf8' }).stdout).toBe('第 0 行\n')
    expect(readFileSync(path.join(cwd, 'code.txt'), 'utf8')).toBe('1\n')
    expect(readFileSync(path.join(cwd, 'out.txt'), 'utf8')).toBe('✗ chatty（p）\n')
  })

  it('当前目录已经被删除：退出码 2，说清楚怎么办，不是 Node 的堆栈', () => {
    const cwd = project({ 'gone/.keep': '' })
    const command = `cd gone && rm -rf ../gone && "${process.execPath}" "${BIN}" check`
    const { status, stderr } = spawnSync('sh', ['-c', command], { cwd, encoding: 'utf8' })
    expect({ status, stderr }).toEqual({
      status: 2,
      stderr: '换到一个存在的目录再运行：当前目录已经被删除或改名了。\n',
    })
  })

  it('--debug 的信息写到 stderr，不影响 stdout 里的 JSON', () => {
    const { stdout, stderr } = runBin(project(PROCESS_PROJECT), ['ok', '--json', '--debug'])
    expect(JSON.parse(stdout)).toMatchObject({ ok: true })
    const [launch, ...trace] = stderr.split('\n')
    expect(launch).toBe(`[ruleo] 用正在运行的 ruleo ${VERSION}（${SELF}）：项目里没有装`)
    expect(trace[0]).toMatch(/^\[ruleo +[\d.]+ms\] 进到内核，进程已经运行 [\d.]+ms/u)
    expect(stderr).toContain('执行 ok')
  })
})

describe('插件留下的烂摊子', () => {
  it('留着定时器：结果输出完就退出，不被拖住', () => {
    const { status, stdout } = runBin(project(PROCESS_PROJECT), ['timer'])
    expect({ status, stdout }).toEqual({ status: 0, stdout: '✓ timer（p）\n' })
  })

  it.each([
    ['没人接的 rejection', 'dangling', '没人接的 rejection'],
    ['定时器里抛错', 'later', '定时器里抛错'],
  ])('%s：退出码 2，和其他报错一个格式', (_, command, message) => {
    const cwd = project(PROCESS_PROJECT)
    const text = runBin(cwd, [command])
    expect(text.status).toBe(2)
    expect(text.stdout).toBe('')
    expect(text.stderr).toContain(`有一个没被接住的异常`)
    expect(text.stderr).toContain(message)

    const json = runBin(cwd, [command, '--json'])
    expect(json.status).toBe(2)
    expect(JSON.parse(json.stdout)).toMatchObject({ ok: false, error: { code: 'UNCAUGHT' } })
  })

  it('run 返回的 Promise 一直不结束：不当成成功，退出码 2', () => {
    const { status, stdout, stderr } = runBin(project(PROCESS_PROJECT), ['never', '--json'])
    expect(status).toBe(2)
    expect(stderr).toBe('')
    expect(JSON.parse(stdout)).toMatchObject({
      error: { code: 'PLUGIN_UNFINISHED', kind: 'plugin' },
    })
  })
})

/**
 * 启动命令，等它在 stderr 打出 ready 后发信号，返回退出时的情况。
 * `group`：发给整个进程组（ruleo 和它起的子进程），和在终端里按 Ctrl+C 一样
 */
async function interrupt(
  cwd: string,
  command: string,
  signal: NodeJS.Signals,
  { group = false } = {},
): Promise<ProcessRun & { elapsed: number }> {
  const child = spawn(process.execPath, [BIN, command], {
    cwd,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: group,
  })
  const { pid } = child
  if (pid === undefined) throw new Error('ruleo 没有起来')
  const output = { stdout: '', stderr: '' }
  let sentAt = 0
  child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
    output.stdout += chunk
  })
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
    output.stderr += chunk
    if (!(sentAt === 0 && output.stderr.includes('ready'))) {
      return
    }

    sentAt = performance.now()
    if (group) process.kill(-pid, signal)
    else child.kill(signal)
  })
  const status = await new Promise<number | null>((resolve) => {
    child.on('close', (code) => {
      resolve(code)
    })
  })
  return { status, ...output, elapsed: performance.now() - sentAt }
}

describe('信号', () => {
  it.each([
    ['SIGINT', 130],
    ['SIGTERM', 143],
  ] as const)('%s：触发 context.signal，插件收尾后以 %i 退出，不输出结果', async (signal, code) => {
    const { status, stdout, stderr } = await interrupt(project(PROCESS_PROJECT), 'polite', signal)
    expect(status).toBe(code)
    expect(stdout).toBe('')
    expect(stderr).toBe('ready\n收尾\n')
  })

  it('终端交给了子进程：Ctrl+C（发给整个进程组）由子进程处理，ruleo 等它收尾完、按它的退出码退出', async () => {
    const { status, stdout, stderr, elapsed } = await interrupt(
      project(PROCESS_PROJECT),
      'handover',
      'SIGINT',
      { group: true },
    )
    expect({ status, stdout, stderr }).toEqual({
      status: 5,
      stdout: '',
      stderr: 'ready\n收到 SIGINT\n收尾完\n',
    })
    expect(elapsed).toBeGreaterThan(450)
  })

  it('终端交给了子进程：只发给 ruleo 的 SIGTERM 转给子进程，子进程被它结束时退出码是 143', async () => {
    const { status, stdout } = await interrupt(project(PROCESS_PROJECT), 'handover', 'SIGTERM')
    expect({ status, stdout }).toEqual({ status: 143, stdout: '' })
  })

  it('已经被中断时不再起子进程：按了 Ctrl+C 就不该再跑下一步', async () => {
    const cwd = project(PROCESS_PROJECT)
    const { status } = await interrupt(cwd, 'tardy', 'SIGINT')
    expect(status).toBe(130)
    expect(existsSync(path.join(cwd, 'started.txt'))).toBe(false)
  })

  it('插件不理会中断时，等一小会儿就强制退出', async () => {
    const { status, elapsed } = await interrupt(project(PROCESS_PROJECT), 'stubborn', 'SIGINT')
    expect(status).toBe(130)
    expect(elapsed).toBeGreaterThan(900)
    expect(elapsed).toBeLessThan(5000)
  })
})

describe('模块加载', () => {
  /** 用 Node 的加载钩子记下这次运行加载了临时项目里（或 `within` 目录里）的哪些文件 */
  function loadedFiles(argv: string[], within?: string): string[] {
    const cwd = project({
      ...HELLO_PROJECT,
      'record-loads.mjs': String.raw`
import { appendFileSync } from 'node:fs'
import { registerHooks } from 'node:module'

registerHooks({
  load(url, context, nextLoad) {
    appendFileSync(process.env.LOADED_FILES, url + '\n')
    return nextLoad(url, context)
  },
})
`,
    })
    const record = path.join(cwd, 'loaded.txt')
    runBin(cwd, argv, {
      nodeArguments: ['--import', path.join(cwd, 'record-loads.mjs')],
      env: { LOADED_FILES: record },
    })
    return readFileSync(record, 'utf8')
      .split('\n')
      .filter((url) => url.includes(within ?? cwd))
      .map((url) => path.basename(url))
      .toSorted((left, right) => left.localeCompare(right))
  }

  it('每条命令只加载自己的 run 模块；--help 一个都不加载', () => {
    const declarations = ['hello.ts', 'ruleo.config.ts']
    expect(loadedFiles(['--help'])).toEqual(declarations)
    expect(loadedFiles(['hello:greet', '--help'])).toEqual(declarations)
    expect(loadedFiles(['hello:greet', 'a', '--from', 'me'])).toEqual(['greet.ts', ...declarations])
    expect(loadedFiles(['hello:all', 'pass'])).toEqual([
      ...declarations.slice(0, 1),
      'pass.ts',
      'ruleo.config.ts',
    ])
    expect(loadedFiles(['hello:all'])).toEqual([
      'hello.ts',
      'issue.ts',
      'pass.ts',
      'ruleo.config.ts',
    ])
    // 参数写错时还没到执行
    expect(loadedFiles(['hello:greet'])).toEqual(declarations)
  })

  it('内置的 run：选择列表和搜索执行到时才加载，--help 只加载它的声明；clack 打开列表时才加载', () => {
    const plugin = path.join(PACKAGE_ROOT, 'src/plugins/run/')
    // 路径里没有 node_modules/@clack/ 的话，下面的 toEqual([]) 什么也证明不了
    expect(import.meta.resolve('@clack/core')).toContain('/node_modules/@clack/')
    for (const argv of [['--help'], ['run', '--help'], ['run', '--json']])
      expect(loadedFiles(argv, '/node_modules/@clack/')).toEqual([])
    expect(loadedFiles(['--help'], plugin)).toEqual(['index.ts'])
    expect(loadedFiles(['run', '--help'], plugin)).toEqual(['index.ts'])
    expect(loadedFiles(['run', '--json'], plugin)).toEqual([
      'color.ts',
      'entries.ts',
      'history.ts',
      'index.ts',
      'picker.ts',
      'run.ts',
      'search.ts',
    ])
  })

  it('记报错的模块（~/.ruleo/bugs/ 的读写）用到时才加载；正常的命令不碰 ~/.ruleo/bugs/', () => {
    const services = path.join(PACKAGE_ROOT, 'src/core/services/')
    expect(loadedFiles(['--help'], services)).not.toContain('bug-records.ts')
    expect(loadedFiles(['hello:greet', 'a', '--from', 'me'], services)).not.toContain(
      'bug-records.ts',
    )

    const home = scratchHome()
    const cwd = project(HELLO_PROJECT)
    // 外部插件的命令、发现问题的、内置的命令（会在后台加载记录的模块，但不读写文件）
    for (const argv of [['hello:greet', 'a', '--from', 'me'], ['hello:all'], ['changelog']]) {
      const { status } = runBin(cwd, argv, { env: home })
      expect(status).not.toBe(2)
    }
    expect(existsSync(path.join(home.HOME, '.ruleo/bugs'))).toBe(false)
  })

  it('开了编译缓存：内核、配置和插件的编译结果都写进缓存目录', () => {
    const cwd = project(HELLO_PROJECT)
    const cache = path.join(cwd, 'compile-cache')
    const { status } = runBin(cwd, ['--help'], { env: { NODE_COMPILE_CACHE: cache } })
    expect(status).toBe(0)
    expect(existsSync(cache)).toBe(true)
    const entries = readdirSync(cache, { recursive: true })
    // 内核有二十多个模块，加上临时项目里的两个
    expect(entries.length).toBeGreaterThan(20)
  })

  it('内核在编译缓存打开以后才加载：没指定缓存目录时，内核的编译结果也进了默认的缓存', () => {
    const cwd = project(HELLO_PROJECT)
    // 默认的缓存目录在系统的临时目录下：指到这次的临时项目里，才数得出这一次写了多少
    const temporary = path.join(cwd, 'temporary')
    mkdirSync(temporary)
    // 不能带 NODE_COMPILE_CACHE：有它时 Node 一启动就开了缓存，bin.ts 先加载内核也照样有缓存，上一条用例守不住顺序。
    // 收集覆盖率时 bin.ts 不开缓存，也去掉
    const inherited = Object.entries(process.env).filter(
      ([name]) => !['NODE_COMPILE_CACHE', 'NODE_V8_COVERAGE'].includes(name),
    )
    const { status } = spawnSync(process.execPath, [BIN, '--help'], {
      cwd,
      encoding: 'utf8',
      env: { ...Object.fromEntries(inherited), TMPDIR: temporary, TEMP: temporary, TMP: temporary },
    })
    expect(status).toBe(0)
    const entries = readdirSync(temporary, { recursive: true })
    expect(
      entries.length,
      'src/bin.ts 要先 enableCompileCache() 再用 await import() 加载内核：静态 import 先于它执行，内核的编译结果进不了缓存',
    ).toBeGreaterThan(20)
  })
})

/**
 * 项目里装的一份假的 ruleo（9.9.9）：记下拿到的参数和是由谁交过来的，以 7 退出。
 * `manifest` 补充或覆盖它 package.json 里的字段
 */
function fakeRuleo(manifest: Record<string, unknown> = {}): Record<string, FileContent> {
  return {
    'node_modules/@ruleo/cli/package.json': {
      name: '@ruleo/cli',
      version: '9.9.9',
      bin: { ruleo: './bin.mjs' },
      ...manifest,
    },
    'node_modules/@ruleo/cli/bin.mjs': `
const from = globalThis[Symbol.for('ruleo.delegatedFrom')] ?? null
console.log(JSON.stringify({ argv: process.argv.slice(2), from }))
process.exitCode = 7
`,
  }
}

/** 在 `cwd` 的 node_modules 里装上 `directory` 这份 ruleo（软链接，和 pnpm 的 workspace 一样） */
function linkRuleo(cwd: string, directory: string): void {
  mkdirSync(path.join(cwd, 'node_modules/@ruleo'), { recursive: true })
  symlinkSync(directory, path.join(cwd, 'node_modules/@ruleo/cli'))
}

describe('全局的 ruleo 交给项目里装的那一份', () => {
  it('在同一个进程里执行项目里那一份的入口：参数原样给它，退出码和输出都是它的', () => {
    const cwd = project({ ...PROCESS_PROJECT, ...fakeRuleo(), 'packages/app/.keep': '' })
    const { status, stdout, stderr } = runBin(path.join(cwd, 'packages/app'), ['ok', '--x'])
    expect({ status, stderr }).toEqual({ status: 7, stderr: '' })
    expect(JSON.parse(stdout)).toEqual({ argv: ['ok', '--x'], from: SELF })
  })

  it('--debug 时说明用的是哪一份、什么版本', () => {
    const cwd = project({ ...PROCESS_PROJECT, ...fakeRuleo() })
    const { stderr } = runBin(cwd, ['ok', '--debug'])
    expect(stderr).toBe(
      `[ruleo] 用项目里装的 ruleo 9.9.9（${path.join(cwd, 'node_modules/@ruleo/cli')}），不用正在运行的 ${VERSION}（${SELF}）\n`,
    )
  })

  it('交过去的是真的 ruleo：照常执行，它不再往下交', () => {
    // node_modules 里是指向别处的软链接（Node 不对 node_modules 里的 .ts 做类型擦除）
    const cwd = project({
      ...PROCESS_PROJECT,
      'other-cli/package.json': {
        name: '@ruleo/cli',
        version: '9.9.9',
        type: 'module',
        bin: { ruleo: './src/bin.ts' },
      },
    })
    const other = path.join(cwd, 'other-cli')
    // 只复制入口：它按自己的位置认包目录（版本 9.9.9），其余的链接回本包，加载时用得上编译缓存
    const source = path.join(PACKAGE_ROOT, 'src')
    mkdirSync(path.join(other, 'src'))
    for (const name of readdirSync(source)) {
      if (name === 'bin.ts') cpSync(path.join(source, name), path.join(other, 'src', name))
      else symlinkSync(path.join(source, name), path.join(other, 'src', name))
    }
    symlinkSync(path.join(PACKAGE_ROOT, 'node_modules'), path.join(other, 'node_modules'))
    linkRuleo(cwd, other)

    expect(runBin(cwd, ['issues']).status).toBe(1)
    const { status, stdout, stderr } = runBin(cwd, ['ok', '--debug'])
    expect({ status, stdout }).toEqual({ status: 0, stdout: '✓ ok（p）\n' })
    const [first, second] = stderr.split('\n', 2)
    expect(first).toBe(
      `[ruleo] 用项目里装的 ruleo 9.9.9（${other}），不用正在运行的 ${VERSION}（${SELF}）`,
    )
    expect(second).toBe(
      `[ruleo] 用正在运行的 ruleo 9.9.9（${other}）：已经由 ${SELF} 交过来，不再往下交`,
    )
  })

  it('项目里装的就是正在运行的这一份：不交', () => {
    const cwd = project(PROCESS_PROJECT)
    linkRuleo(cwd, PACKAGE_ROOT)
    const { status, stdout, stderr } = runBin(cwd, ['ok', '--debug'])
    expect({ status, stdout }).toEqual({ status: 0, stdout: '✓ ok（p）\n' })
    expect(stderr).toContain(
      `[ruleo] 用正在运行的 ruleo ${VERSION}（${SELF}）：项目里装的就是这一份\n`,
    )
  })

  it.each([
    ['self-update', ['self-update', '--help']],
    ['别名 up', ['--debug', 'up', '--help']],
    ['changelog', ['changelog', '--help']],
  ])('%s 管的是全局安装本身：不交', (_, argv) => {
    const { status, stdout } = runBin(project({ ...PROCESS_PROJECT, ...fakeRuleo() }), argv)
    expect(status).toBe(0)
    // 正在运行的是全局的那份：提示里的命令也按它写
    expect(stdout).toContain('用法：ruleo ')
  })

  it('提示里的命令：装在项目里的写 pnpm ruleo，只有全局安装的写 ruleo', () => {
    const cwd = project(PROCESS_PROJECT)
    const unknown = runBin(cwd, ['nope'])
    expect(unknown.stderr).toContain('运行 ruleo --help 查看所有命令')
    expect(unknown.stderr).not.toContain('pnpm ruleo')
    linkRuleo(cwd, PACKAGE_ROOT)
    expect(runBin(cwd, ['nope']).stderr).toContain('运行 pnpm ruleo --help 查看所有命令')
  })

  it('设了 RULEO_USE_GLOBAL：用正在运行的这一份', () => {
    const cwd = project({ ...PROCESS_PROJECT, ...fakeRuleo() })
    const { status, stdout, stderr } = runBin(cwd, ['ok', '--debug'], {
      env: { RULEO_USE_GLOBAL: '1' },
    })
    expect({ status, stdout }).toEqual({ status: 0, stdout: '✓ ok（p）\n' })
    expect(stderr).toContain('：设了 RULEO_USE_GLOBAL\n')
    expect(runBin(cwd, ['ok'], { env: { RULEO_USE_GLOBAL: '0' } }).status).toBe(7)
  })

  it('这个进程已经交过一次：不再往下交，防止来回交', () => {
    const cwd = project({ ...PROCESS_PROJECT, ...fakeRuleo() })
    const marked = `data:text/javascript,globalThis[Symbol.for('ruleo.delegatedFrom')] = '/elsewhere'`
    const { status, stdout, stderr } = runBin(cwd, ['ok', '--debug'], {
      nodeArguments: ['--import', marked],
    })
    expect({ status, stdout }).toEqual({ status: 0, stdout: '✓ ok（p）\n' })
    expect(stderr).toContain('：已经由 /elsewhere 交过来，不再往下交\n')
  })

  describe('项目里的那份有没有这条内置命令（package.json 的 ruleoCommands）', () => {
    /** 项目里的假 ruleo，`commands` 是它 package.json 里的 ruleoCommands；不写就是没有这份数据的旧版本 */
    const withCommands = (commands?: string[]) =>
      project({
        ...PROCESS_PROJECT,
        ...fakeRuleo(commands === undefined ? {} : { ruleoCommands: commands }),
      })

    it('没有：用全局的执行，--debug 时说明', () => {
      const cwd = withCommands(['check'])
      const { status, stdout, stderr } = runBin(cwd, ['info', '--help', '--debug'])
      expect(status).toBe(0)
      expect(stdout).toContain('用法：ruleo info')
      expect(stderr.split('\n', 1)[0]).toBe(
        `[ruleo] 用正在运行的 ruleo ${VERSION}（${SELF}）：项目里的 ruleo 9.9.9（${path.join(cwd, 'node_modules/@ruleo/cli')}）没有 info 这条命令`,
      )
    })

    it.each([
      ['有：交', ['check', 'info'], ['info', '--help']],
      ['团队插件的命令不在清单里：交，由项目里的那份认', ['check'], ['ok']],
      ['补全：交', ['check'], ['__complete', 'in']],
      ['没有这份数据的旧版本：判断不了，交', undefined, ['info', '--help']],
    ])('%s', (_, commands, argv) => {
      const { status, stdout } = runBin(withCommands(commands), argv)
      expect(status).toBe(7)
      expect(JSON.parse(stdout)).toMatchObject({ argv })
    })
  })

  it('项目里的装得不完整（找不到入口）：用正在运行的这一份', () => {
    const cwd = project({ ...PROCESS_PROJECT, ...fakeRuleo({ bin: { ruleo: './gone.mjs' } }) })
    const { status, stderr } = runBin(cwd, ['ok', '--debug'])
    expect(status).toBe(0)
    expect(stderr).toContain('装得不完整，找不到 ruleo 的入口\n')
  })
})

/** 测试里没有终端：装成有（stdin、stdout、stderr 都是），像人在终端前运行 */
const FAKE_TERMINAL = `data:text/javascript,for (const name of ['stdin', 'stdout', 'stderr']) process[name].isTTY = true`

/** 像人在终端前运行：没有 agent 和 CI 的环境变量，不上色 */
function runAsHuman(
  cwd: string,
  argv: string[],
  environment: Record<string, string> = {},
): ProcessRun {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    ['--import', FAKE_TERMINAL, BIN, ...argv],
    {
      cwd,
      encoding: 'utf8',
      env: { ...humanEnvironment(), ...scratchHome(), NO_COLOR: '1', ...environment },
    },
  )
  return { status, stdout, stderr }
}

describe('退出时插件留下的子进程', () => {
  const WARNING = '警告：orphan（p）起的 1 个子进程还没结束，ruleo 退出以后它会留在后台接着运行'

  it('提醒终端前的人，不等它，退出码和 stdout 不变', () => {
    const started = performance.now()
    const { status, stdout, stderr } = runAsHuman(project(PROCESS_PROJECT), ['orphan'])
    expect({ status, stdout }).toEqual({ status: 0, stdout: '✓ orphan（p）\n' })
    expect(stderr).toContain(WARNING)
    expect(performance.now() - started).toBeLessThan(1900)
  })

  it.each([
    ['agent', { CLAUDECODE: '1' }],
    ['CI', { CI: 'true' }],
  ])('由 %s 运行时不提醒', (_, environment) => {
    const { status, stderr } = runAsHuman(project(PROCESS_PROJECT), ['orphan'], environment)
    expect({ status, stderr }).toEqual({ status: 0, stderr: '' })
  })

  it('stderr 没接着终端时不提醒，--debug 时照样说', () => {
    const cwd = project(PROCESS_PROJECT)
    expect(runBin(cwd, ['orphan']).stderr).toBe('')
    expect(runBin(cwd, ['orphan', '--debug']).stderr).toContain(WARNING)
  })

  it.each(['again', 'quick'])('交出终端、已经等它结束的子进程不算（%s）', (command) => {
    // 刚结束的子进程要到事件循环的 close 阶段才从列表里拿掉。不查新版本：它要加载模块，会多转几圈事件循环，把问题盖住
    const cwd = project(PROCESS_PROJECT)
    for (let count = 0; count < 3; count += 1) {
      const { status, stderr } = runAsHuman(cwd, [command], { NO_UPDATE_NOTIFIER: '1' })
      expect({ status, stderr }).toEqual({ status: 0, stderr: '' })
    }
  })

  it('定时器这类随 ruleo 一起结束的不提醒，--debug 时列出来', () => {
    const cwd = project(PROCESS_PROJECT)
    expect(runAsHuman(cwd, ['timer']).stderr).toBe('')
    expect(runBin(cwd, ['timer', '--debug']).stderr).toContain(
      '[ruleo] 退出时还有这些资源没有释放：Timeout\n',
    )
  })
})

describe('后台检查新版本', () => {
  it('从家目录另起一个进程，前台不等它', async () => {
    // 直接运行源码时不检查：用构建产物，像装好的一样放
    const installed = project({ 'package.json': { name: '@ruleo/cli', version: '1.2.0' } })
    const distribution = path.join(installed, 'dist')
    buildPackage(PACKAGE_ROOT, distribution, '--no-dts')
    symlinkSync(path.join(PACKAGE_ROOT, 'node_modules'), path.join(installed, 'node_modules'))

    // 后台那一次会加载家目录里的配置：看到 go 才往下走，记下它是怎么起的。前台要是等它就会超时
    const home = project({
      'package.json': { type: 'module' },
      'ruleo.config.ts': `
import { existsSync, renameSync, writeFileSync } from 'node:fs'
// 最多等 20 秒：用例失败时不留下一直在跑的进程
for (let count = 0; count < 2000 && !existsSync('go'); count += 1) {
  await new Promise((resolve) => setTimeout(resolve, 10))
}
writeFileSync('started.tmp', JSON.stringify({ cwd: process.cwd(), argv: process.argv.slice(2) }))
renameSync('started.tmp', 'started.json')
export default {}
`,
    })
    const started = path.join(home, 'started.json')
    const cwd = project(PROCESS_PROJECT)
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      ['--import', FAKE_TERMINAL, path.join(distribution, 'bin.mjs'), 'ok'],
      {
        cwd,
        encoding: 'utf8',
        timeout: 10_000,
        env: {
          ...humanEnvironment(),
          HOME: home,
          USERPROFILE: home,
          PATH: home,
          NO_COLOR: '1',
        },
      },
    )
    expect(
      { status, stdout },
      '前台的命令不能等查版本（要联网，只在后台进程里做）：status 是 null 就是等到超时了',
    ).toEqual({ status: 0, stdout: '✓ ok（p）\n' })
    // unref 过的后台进程不算插件留下的子进程
    expect(stderr).not.toContain('子进程')
    expect(existsSync(started)).toBe(false)

    write(home, 'go', '')
    await waitUntil(() => existsSync(started))
    expect(JSON.parse(readFileSync(started, 'utf8'))).toEqual({
      cwd: home,
      argv: ['self-update', '--check'],
    })
  })
})

describe.skipIf(!hasPython)('伪终端里的运行状态（需要 python3）', () => {
  const start = (command: string) => [process.execPath, BIN, command]

  it('Ctrl+C：退出码 130，正在显示的清得干干净净', () => {
    const { exitCode, output } = driveTerminal(
      start('slow'),
      [{ wait: '慢慢做' }, { write: '\u{3}' }],
      { cwd: project(PROCESS_PROJECT) },
    )
    expect(exitCode, output).toBe(130)
    expect(screenOf(output)).toEqual([''])
  })

  it('没接住的异常：先清掉正在显示的，再写报错', () => {
    const { exitCode, output } = driveTerminal(start('slow:crash'), [{ wait: '慢慢做' }], {
      cwd: project(PROCESS_PROJECT),
    })
    expect(exitCode, output).toBe(2)
    expect(screenOf(output)).toEqual([
      expect.stringMatching(/^! 有一个没被接住的异常.*定时器里抛错$/u),
      '这是插件「p」出的错，请联系它的维护者。',
      '',
    ])
  })
})
