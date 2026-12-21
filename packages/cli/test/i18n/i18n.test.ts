/**
 * i18n：在临时仓库里进程内运行（runCli），经测试用的 foreground 真实起子进程。
 * 不装真的 x18n：node_modules 里放一个假的 @x18n/cli，它打印收到的参数和所在目录。
 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'

import type { FileContent } from '../helpers.ts'

import { project } from '../helpers.ts'
import { runCli } from '../../src/testing.ts'

/** 假的 x18n：打印参数、目录和自己的路径；第一个参数是 fail 时以退出码 1 结束，像 x18n check 发现了错误 */
const FAKE_BIN = [
  'const [, bin, ...argv] = process.argv',
  'console.log(JSON.stringify({ argv, cwd: process.cwd(), bin }))',
  "if (process.argv[2] === 'fail') process.exit(1)",
  '',
].join('\n')

/** 包装在哪：相对它所在的目录 */
const PACKAGE_PATH = 'node_modules/@x18n/cli'

/** 装在 `directory`（相对仓库根目录）下的假 x18n */
function installed(directory = '.'): Record<string, FileContent> {
  const at = path.posix.join(directory, PACKAGE_PATH)
  return {
    [`${at}/package.json`]: { name: '@x18n/cli', bin: { x18n: './bin/x18n.mjs' } },
    [`${at}/bin/x18n.mjs`]: FAKE_BIN,
  }
}

const REPOSITORY = {
  'package.json': { name: 'app', private: true },
  'pnpm-workspace.yaml': "packages:\n  - 'packages/*'\n",
  'packages/http/package.json': { name: 'http' },
  'packages/http/src/.keep': '',
}

/** 装在 `directory` 下的假 x18n 的入口 */
function binIn(root: string, directory = '.'): string {
  return path.join(root, directory, PACKAGE_PATH, 'bin/x18n.mjs')
}

/** 假 x18n 打印的 */
interface Shown {
  argv: string[]
  cwd: string
  bin: string
}

/** 最后一行 JSON：假 x18n 打印的参数、目录和用的是哪一份 */
function shown(stdout: string): Shown {
  const line = stdout.trim().split('\n').at(-1) ?? ''
  return JSON.parse(line) as Shown
}

describe('原样转发', () => {
  it('命令名后面的参数一个不改交给 x18n：--json、--help、-- 都是它的', async () => {
    const root = project({ ...REPOSITORY, ...installed() })
    const words = ['check', '--json', '--help', '--', 'a b', '--fix=unsafe']
    const { exitCode, stdout, stderr } = await runCli(['i18n', ...words], { cwd: root })
    expect({ exitCode, stderr }).toEqual({ exitCode: 0, stderr: '' })
    expect(shown(stdout)).toEqual({ argv: words, cwd: root, bin: binIn(root) })
    // 子进程的输出就是全部：ruleo 不加状态行
    expect(stdout.trim().split('\n')).toHaveLength(1)
  })

  it('在当前目录运行，往上找到仓库根目录装的 x18n', async () => {
    const root = project({ ...REPOSITORY, ...installed() })
    const cwd = path.join(root, 'packages/http/src')
    const { exitCode, stdout } = await runCli(['i18n', 'status'], { cwd })
    expect(exitCode).toBe(0)
    expect(shown(stdout)).toEqual({ argv: ['status'], cwd, bin: binIn(root) })
  })

  it('离当前目录最近的优先：子包自己装了就用它的', async () => {
    const root = project({ ...REPOSITORY, ...installed(), ...installed('packages/http') })
    const { stdout } = await runCli(['i18n'], { cwd: path.join(root, 'packages/http/src') })
    expect(shown(stdout).bin).toBe(binIn(root, 'packages/http'))
  })

  it('x18n 的退出码原样传出', async () => {
    const root = project({ ...REPOSITORY, ...installed() })
    const { exitCode, stdout } = await runCli(['i18n', 'fail'], { cwd: root })
    expect(exitCode).toBe(1)
    expect(stdout).not.toMatch(/✓|✗/u)
  })
})

describe('帮助', () => {
  it('写在命令名前面的 --help 看 ruleo 的说明，写明后面的参数都原样转发', async () => {
    const root = project({ ...REPOSITORY, ...installed() })
    const { exitCode, stdout } = await runCli(['--help', 'i18n'], { cwd: root })
    expect(exitCode).toBe(0)
    expect(stdout.split('\n', 1)[0]).toBe('用法：pnpm ruleo i18n [<args...>]')
    expect(stdout).toContain('命令名后面写的都原样转发，--help、--json 也一样')
  })

  it('--help --json 里标出 passthrough', async () => {
    const { stdout } = await runCli(['--help', '--json'], { cwd: project(REPOSITORY) })
    const { commands } = JSON.parse(stdout) as { commands: { name: string; passthrough?: true }[] }
    expect(commands.find((command) => command.name === 'i18n')).toMatchObject({
      passthrough: true,
    })
    expect(commands.find((command) => command.name === 'run')).not.toHaveProperty('passthrough')
  })
})

describe('报错：第一行是改法', () => {
  it('没装 x18n', async () => {
    const root = project(REPOSITORY)
    const { exitCode, stderr: atRoot } = await runCli(['i18n'], { cwd: root })
    expect(exitCode).toBe(2)
    expect(atRoot.split('\n', 1)[0]).toBe(
      '在用到 i18n 的包里安装 x18n（pnpm add -D @x18n/cli）：ruleo i18n 把参数转给项目里装的 x18n，仓库根目录里没有。',
    )
    const { stderr } = await runCli(['i18n', 'check'], { cwd: path.join(root, 'packages/http') })
    expect(stderr.split('\n', 1)[0]).toBe(
      '在用到 i18n 的包里安装 x18n（pnpm add -D @x18n/cli）：ruleo i18n 把参数转给项目里装的 x18n，从 packages/http 往上到仓库根目录都没找到。',
    )
  })

  it('装坏了：package.json 里没有 bin', async () => {
    const root = project({
      ...REPOSITORY,
      'node_modules/@x18n/cli/package.json': { name: '@x18n/cli' },
    })
    const { exitCode, stderr } = await runCli(['i18n'], { cwd: root })
    expect(exitCode).toBe(2)
    expect(stderr).toContain('重新安装 @x18n/cli（pnpm install）')
  })

  it('ruleo 的 --json 写在了命令名前面：x18n 收不到，给出改好的命令', async () => {
    const root = project({ ...REPOSITORY, ...installed() })
    const words = ['--json', 'i18n', 'search', 'Sign in', '--', 'x']
    const { exitCode, stdout } = await runCli(words, { cwd: root })
    expect(exitCode).toBe(2)
    expect(JSON.parse(stdout)).toMatchObject({
      error: {
        code: 'PASSTHROUGH_GLOBAL_FLAG',
        message:
          "把 --json 写到 i18n 后面：pnpm ruleo i18n search 'Sign in' --json -- x。写在前面的是 ruleo 自己的参数，转不给 i18n 调用的工具。",
      },
    })
    const patch = await runCli(['--patch', 'i18n', 'rename', 'a', 'b'], { cwd: root })
    expect(patch.exitCode).toBe(2)
    expect(patch.stderr.split('\n', 1)[0]).toBe(
      '去掉 --patch：i18n 把参数原样转给别的工具，ruleo 给不出改法。',
    )
  })
})
