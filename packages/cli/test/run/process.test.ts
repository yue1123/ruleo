/**
 * run 起真实进程才看得到的行为：从哪个目录运行效果都一样（和 `cd 包目录 && pnpm run` 对照），
 * 伪终端里的选择列表和 Ctrl+C。伪终端用 python3 的 pty 模块（devDependencies 里没有现成的，
 * 带原生模块的包又过不了 strictDepBuilds）；机器上没有 python3 时跳过。
 */

import path from 'node:path'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { it, expect, describe, beforeAll } from 'vitest'

import type { Step, Driven, DriveOptions } from '../pseudo-terminal.ts'

import { driveTerminal } from '../pseudo-terminal.ts'
import { hasPython, humanEnvironment } from '../terminal.ts'
import { BIN, runBin, workspace, packageJson, scratchHome } from '../helpers.ts'

/** 打印 cwd、npm_* / INIT_CWD 和去重后的 PATH（pnpm 会重复加同一个目录，只看第一次出现的顺序） */
const PROBE = `
const env = Object.fromEntries(
  Object.entries(process.env)
    .filter(([name]) => name.startsWith('npm_') || name === 'INIT_CWD')
    .toSorted(([left], [right]) => left.localeCompare(right)),
)
const PATH = [...new Set(process.env.PATH.split(':'))]
console.log('PROBE ' + JSON.stringify({ cwd: process.cwd(), env, PATH }))
`

/**
 * 外面的环境：去掉跑测试时 pnpm 设的变量，PATH 里 pnpm exec 加的相对路径也去掉，
 * 两边从同样干净的环境起；家目录换成临时的，ruleo run 记下的上一次运行不落到真的 ~/.ruleo/
 */
const BASE_ENV = {
  ...humanEnvironment(),
  ...scratchHome(),
  PATH: (process.env.PATH ?? '')
    .split(path.delimiter)
    .filter((entry) => path.isAbsolute(entry))
    .join(path.delimiter),
}

interface Probe {
  cwd: string
  env: Record<string, string>
  PATH: string[]
}

function probeOf(stdout: string): Probe {
  const line = stdout.split('\n').find((text) => text.startsWith('PROBE ')) ?? 'PROBE null'
  return JSON.parse(line.slice('PROBE '.length)) as Probe
}

describe('从哪个目录运行都一样', () => {
  const root = workspace({
    'probe.mjs': PROBE,
    'packages/a/package.json': packageJson(
      '@x/a',
      { preprobe: 'echo PRE-a', probe: 'node ../../probe.mjs', postprobe: 'echo POST-a' },
      { version: '1.0.0' },
    ),
    'packages/a/src/deep/.keep': '',
    'packages/b/package.json': packageJson('@x/b', { probe: 'node ../../probe.mjs' }),
    // 仓库里实际是 `pnpm ruleo …`：根目录装了 @ruleo/cli，pnpm 找不到同名脚本就执行 node_modules/.bin/ruleo
    'node_modules/.bin/ruleo': `#!/bin/sh\nexec "${process.execPath}" "${BIN}" "$@"\n`,
  })
  spawnSync('chmod', ['+x', path.join(root, 'node_modules/.bin/ruleo')])
  const reference = spawnSync('pnpm', ['run', 'probe'], {
    cwd: path.join(root, 'packages/a'),
    env: BASE_ENV,
    encoding: 'utf8',
  })

  it('参照（cd packages/a && pnpm run probe）跑了 pre / post 钩子', () => {
    expect(reference.status).toBe(0)
    expect(reference.stdout).toMatch(/PRE-a[\s\S]*PROBE[\s\S]*POST-a/u)
  })

  it.each(['.', 'packages/a', 'packages/a/src/deep', 'packages/b'])(
    '从 %s 起：cwd、npm_*、INIT_CWD、PATH 和参照一致，pre / post 钩子照跑',
    (start) => {
      const cwd = path.join(root, start)
      const viaNode = spawnSync(process.execPath, [BIN, 'run', '@x/a', 'probe'], {
        cwd,
        env: BASE_ENV,
        encoding: 'utf8',
      })
      expect(viaNode.status).toBe(0)
      expect(viaNode.stdout).toMatch(/PRE-a[\s\S]*PROBE[\s\S]*POST-a/u)
      expect(probeOf(viaNode.stdout)).toEqual(probeOf(reference.stdout))

      // 经 pnpm exec 起 ruleo 时，外层 pnpm 的 npm_* 不会漏进脚本；它往 PATH 里加的相对路径
      // ./node_modules/.bin 是起 ruleo 的方式带来的（cwd 是包目录，指向的就是排第一的那个目录），不比
      const viaPnpm = spawnSync('pnpm', ['exec', 'ruleo', 'run', '@x/a', 'probe'], {
        cwd,
        env: BASE_ENV,
        encoding: 'utf8',
      })
      expect(viaPnpm.status).toBe(0)
      const probed = probeOf(viaPnpm.stdout)
      const expected = probeOf(reference.stdout)
      expect({ ...probed, PATH: probed.PATH.filter((entry) => path.isAbsolute(entry)) }).toEqual(
        expected,
      )
    },
  )
})

it('没装 pnpm 时报错，第一句是改法', () => {
  const cwd = workspace({ 'packages/a/package.json': packageJson('a', { show: 'echo a' }) })
  const { status, stdout, stderr } = runBin(cwd, ['run', 'a', 'show'], {
    env: { ...scratchHome(), PATH: path.join(cwd, 'no-such-directory') },
  })
  expect({ status, stdout }).toEqual({ status: 2, stdout: '' })
  expect(stderr).toBe('$ pnpm --filter a run show\n先安装 pnpm：ruleo run 用它运行脚本。\n')
})

describe.skipIf(!hasPython)('伪终端（需要 python3）', () => {
  /** 常驻脚本：收到 SIGINT 后要收尾 1.5 秒，收尾完写标记文件、以 130 退出 */
  const DEV = `
import { writeFileSync } from 'node:fs'
setInterval(() => {}, 1000)
let cleaning = false
// 终端一次、pnpm 转发一次，会收到两次
process.on('SIGINT', () => {
  if (cleaning) return
  cleaning = true
  console.log('收到 SIGINT，收尾中')
  setTimeout(() => {
    writeFileSync(process.env.MARKER, 'clean')
    console.log('收尾完')
    process.exit(130)
  }, 1500)
})
// 装好处理函数再说准备好了：Node 第一次监听信号时才装，先打印的话 Ctrl+C 可能赶在它前面
console.log('DEV-READY')
`
  /** 从终端读一行：选择列表还原了终端（行缓冲、回显），才能整行读到 */
  const READ_LINE = `
console.log('READ-READY')
process.stdin.once('data', (data) => {
  console.log('GOT ' + JSON.stringify(String(data)) + ' tty=' + process.stdin.isTTY)
  process.exit(7)
})
`
  const files = {
    'dev-server.mjs': DEV,
    'read-line.mjs': READ_LINE,
    'packages/web/package.json': packageJson('web', {
      dev: 'node ../../dev-server.mjs',
      echoline: 'node ../../read-line.mjs',
    }),
  }
  let root = ''
  beforeAll(() => {
    root = workspace(files)
  })

  const drive = (argv: string[], steps: Step[], extra: DriveOptions = {}): Driven =>
    driveTerminal(argv, steps, {
      cwd: root,
      env: { ...BASE_ENV, MARKER: path.join(root, 'marker') },
      ...extra,
    })

  /** 用 sh 包一层，在 ruleo 前后各记一次 `stty -a`，退出码是 ruleo 的 */
  function withStty(...argv: string[]): string[] {
    const script = `stty -a > before.txt; "$0" "$@"; code=$?; stty -a > after.txt; exit $code`
    return ['/bin/sh', '-c', script, process.execPath, BIN, ...argv]
  }

  function sttyUnchanged(): void {
    const before = readFileSync(path.join(root, 'before.txt'), 'utf8')
    expect(before).toMatch(/icanon/u)
    expect(readFileSync(path.join(root, 'after.txt'), 'utf8')).toBe(before)
  }

  it('Ctrl+C：脚本收尾完 ruleo 才退出，退出码 130，没有残留进程', () => {
    const { exitCode, elapsed, cleaned, leftover, output } = drive(
      [process.execPath, BIN, 'run', 'web', 'dev'],
      [{ wait: 'DEV-READY' }, { write: '\u{3}', mark: true }],
      { marker: path.join(root, 'marker'), leftover: path.join(root, 'dev-server.mjs') },
    )
    expect(exitCode, output).toBe(130)
    expect(cleaned, output).toBe(true)
    expect(elapsed).toBeGreaterThanOrEqual(1.5)
    expect(leftover).toEqual([])
    expect(output).toMatch(/收到 SIGINT，收尾中[\s\S]*收尾完/u)
  })

  it('选择列表：输入查询、回车，脚本接着从终端读到整行输入，ruleo 按脚本的退出码退出', () => {
    const { exitCode, output } = drive(withStty('run'), [
      { wait: 'esc exit' },
      { write: 'echoline' },
      // 搜索框里光标画成 █：等整个词都显示出来
      { wait: 'echoline\u{2588}' },
      { write: '\r' },
      { wait: 'READ-READY' },
      { write: 'hello\r' },
    ])
    expect(exitCode, output).toBe(7)
    expect(output).toContain('下次直接运行：pnpm ruleo run web echoline')
    expect(output).toContain('$ pnpm --filter web run echoline')
    expect(output).toContain(String.raw`GOT "hello\n" tty=true`)
    sttyUnchanged()
  })

  it('选择列表：预先填好的词直接回车，运行最匹配的脚本', () => {
    const { exitCode, output } = drive(withStty('run', 'echo'), [
      { wait: 'echo\u{2588}' },
      { write: '\r' },
      { wait: 'READ-READY' },
      { write: 'hi\r' },
    ])
    expect(exitCode, output).toBe(7)
    expect(output).toContain('下次直接运行：pnpm ruleo run web echoline')
    expect(output).toContain('$ pnpm --filter web run echoline')
    expect(output).toContain(String.raw`GOT "hi\n" tty=true`)
    sttyUnchanged()
  })

  it.each([
    ['Esc', ['run', 'dev'], '\u{1B}'],
    ['Ctrl+C', ['run', 'dev'], '\u{3}'],
    ['搜索框空着时 Ctrl+D', ['run'], '\u{4}'],
  ])('选择列表：%s 取消，退出码 130，终端设置和之前一样', (_, argv, key) => {
    const { exitCode, output } = drive(withStty(...argv), [{ wait: 'esc exit' }, { write: key }])
    expect(exitCode, output).toBe(130)
    expect(output).not.toContain('$ pnpm')
    sttyUnchanged()
  })
})
