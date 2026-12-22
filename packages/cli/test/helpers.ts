/**
 * 测试共用：在临时目录里写出项目（ruleo.config.ts 和 .ts 插件），以及两种运行方式。
 * 临时项目在仓库外，引用 @ruleo/cli 时直接写本包 src/index.ts 的文件地址。
 *
 * - 进程内（`runCli`，来自 src/testing.ts）：快、能断点，绝大多数用例用它
 * - 起进程（`runBin`）：只用来测进程外壳管的事（退出码、信号、管道、懒加载）
 */

import path from 'node:path'
import { tmpdir, homedir } from 'node:os'
import { createRequire } from 'node:module'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { vi, afterAll, afterEach, beforeEach } from 'vitest'
import { spawnSync, execFileSync } from 'node:child_process'
import {
  rmSync,
  mkdirSync,
  symlinkSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs'

export const PACKAGE_ROOT = fileURLToPath(new URL('..', import.meta.url))
export const BIN = path.join(PACKAGE_ROOT, 'src/bin.ts')
/** 临时项目里 import @ruleo/cli 时写的地址 */
export const API = pathToFileURL(path.join(PACKAGE_ROOT, 'src/index.ts')).href

const temporaryDirectories: string[] = []

afterAll(() => {
  for (const directory of temporaryDirectories) rmSync(directory, { recursive: true, force: true })
})

/** 对象写成 JSON；`undefined` 表示不写这个文件（去掉默认的文件） */
export type FileContent = Record<string, unknown> | string | undefined

/** 建一个临时目录并写入文件（键是相对路径，可以带子目录），返回它的真实路径 */
export function project(files: Record<string, FileContent>): string {
  const created = mkdtempSync(path.join(tmpdir(), 'ruleo-cli-'))
  // macOS 的临时目录是软链接：用真实路径，和 CLI 报出来的路径才对得上
  const root = realpathSync(created)
  temporaryDirectories.push(root)
  for (const [file, content] of Object.entries(files)) {
    if (content === undefined) continue
    write(
      root,
      file,
      typeof content === 'string' ? content : `${JSON.stringify(content, undefined, 2)}\n`,
    )
  }
  return root
}

/**
 * pnpm 是 corepack 装的时候，它的缓存默认在家目录里：换了家目录就会重新下载 pnpm。
 * 在加载这个文件时取，那时家目录还是真的（test/ai/ 的除外，那里本来就是临时的）
 */
const COREPACK_HOME = process.env.COREPACK_HOME ?? path.join(homedir(), '.cache/node/corepack')

/** 一个新的家目录，给起子进程用：写到 ~/.ruleo/ 下的东西不会落到这台机器真的家目录里 */
export function scratchHome(): { HOME: string; USERPROFILE: string; COREPACK_HOME: string } {
  const home = project({})
  // Windows 上 os.homedir() 看的是 USERPROFILE
  return { HOME: home, USERPROFILE: home, COREPACK_HOME }
}

/** 每个用例一个新的家目录：os.homedir() 和 git 都用它，进程内运行时起的子进程（如 pnpm）也用它 */
export function useHome(): { readonly current: string } {
  const holder = { current: '' }
  beforeEach(() => {
    const environment = scratchHome()
    holder.current = environment.HOME
    for (const [name, value] of Object.entries(environment)) vi.stubEnv(name, value)
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })
  return holder
}

/** 用一个包自己的 tsdown 配置构建到 `outDirectory` */
export function buildPackage(root: string, outDirectory: string, ...options: string[]): void {
  const tsdown = path.join(root, 'node_modules/.bin/tsdown')
  const { status, stdout, stderr } = spawnSync(tsdown, ['--out-dir', outDirectory, ...options], {
    cwd: root,
    encoding: 'utf8',
  })
  if (status !== 0) throw new Error(`构建失败：\n${stdout}${stderr}`)
}

/** 写一个文件，目录不存在时建上 */
export function write(directory: string, file: string, content: string): void {
  const target = path.join(directory, file)
  mkdirSync(path.dirname(target), { recursive: true })
  writeFileSync(target, content)
}

export function read(directory: string, file: string): string {
  return readFileSync(path.join(directory, file), 'utf8')
}

/** `--json` 输出里（第一条）命令的 data */
export function dataOf(stdout: string): unknown {
  return (JSON.parse(stdout) as { items: { data?: unknown }[] }).items[0]?.data
}

const require = createRequire(path.join(PACKAGE_ROOT, 'package.json'))
/** 真实的包目录（pnpm 的 .bin 是相对路径的 shell 脚本，不能直接链接） */
function packageDirectory(name: string): string {
  return path.dirname(realpathSync(require.resolve(`${name}/package.json`)))
}

/**
 * 建一个 pnpm + turbo 的临时仓库，链接本包安装的 turbo 和 typescript，可以在里面真实运行它们。
 * `packages/*` 是工作区，根目录 turbo.json 默认为空（传 `'turbo.json': undefined` 就是没有 turbo 的仓库）。
 * 返回仓库根目录的真实路径。
 */
export function workspace(files: Record<string, FileContent>): string {
  const root = project({
    'package.json': { name: 'root', packageManager: 'pnpm@10.18.1', private: true },
    'pnpm-lock.yaml': "lockfileVersion: '9.0'\n",
    'pnpm-workspace.yaml': "packages:\n  - 'packages/*'\n",
    'turbo.json': { tasks: {} },
    // 临时仓库要提交进 git 时，不带上链接进来的工具和 turbo 的缓存
    '.gitignore': 'node_modules\n.turbo\n',
    ...files,
  })
  mkdirSync(path.join(root, 'node_modules/.bin'), { recursive: true })
  for (const [name, bin] of [
    ['turbo', 'bin/turbo'],
    ['typescript', 'bin/tsc'],
  ] as const) {
    const directory = packageDirectory(name)
    symlinkSync(directory, path.join(root, 'node_modules', name))
    symlinkSync(path.join(directory, bin), path.join(root, 'node_modules/.bin', path.basename(bin)))
  }
  return root
}

/** 一个包的 package.json */
export function packageJson(
  name: string,
  scripts: Record<string, string>,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return { name, scripts, ...extra }
}

/** 在临时仓库里运行 git：不受机器上的 git 配置影响（用户名、签名、hooks） */
export function git(cwd: string, ...parameters: string[]): string {
  const settings = ['user.name=test', 'user.email=test@example.com', 'commit.gpgsign=false']
  return execFileSync(
    'git',
    [
      ...settings.flatMap((setting) => ['-c', setting]),
      '-c',
      'core.hooksPath=/dev/null',
      ...parameters,
    ],
    { cwd, encoding: 'utf8', stdio: 'pipe' },
  )
}

/** 把临时目录变成 git 仓库，现有的文件提交到 main */
export function commitAll(cwd: string, message = 'init'): void {
  git(cwd, 'init', '--quiet', '--initial-branch=main')
  git(cwd, 'add', '--all')
  git(cwd, 'commit', '--quiet', '--message', message)
}

/** 等 Promise 失败，拿到它抛出的东西；没失败时是 undefined */
export async function failureOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise
  } catch (error) {
    return error
  }
  return undefined
}

export interface ProcessRun {
  status: number | null
  stdout: string
  stderr: string
}

/** 真实运行 CLI，等它结束 */
export function runBin(
  cwd: string,
  argv: string[],
  options: { env?: Record<string, string>; nodeArguments?: string[] } = {},
): ProcessRun {
  const result = spawnSync(process.execPath, [...(options.nodeArguments ?? []), BIN, ...argv], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, ...options.env },
    maxBuffer: 64 * 1024 * 1024,
  })
  return { status: result.status, stdout: result.stdout, stderr: result.stderr }
}

/**
 * 一个什么都有的插件：带各种参数的命令、用到选项的命令、一次可以跑几条子命令的 hello:all（里面两条）、
 * 每次只执行一条子命令的 hello:sub（不写子命令时执行 echo）。
 * 用自己的命令而不是内置的 check：内核的用例不该随内置子命令的增减而变（往 check 里加子命令在 test/check/ 里测）
 */
export const HELLO_PROJECT = {
  'package.json': JSON.stringify({ name: 'fixture', private: true, type: 'module' }),
  'ruleo.config.ts': `
import { defineConfig } from '${API}'

import { hello } from './hello.ts'

export default defineConfig({ plugins: [hello({ greeting: 'hi' })] })
`,
  'hello.ts': `
import { definePlugin, defineArguments } from '${API}'

export interface HelloOptions {
  greeting: string
}

export const greetArguments = defineArguments({
  positionals: [
    { name: 'who', description: '跟谁打招呼', required: true },
    { name: 'others', description: '还有谁', variadic: true },
  ],
  options: {
    loud: { type: 'boolean', short: 'l', description: '大声' },
    times: { type: 'number', default: 1, description: '说几遍' },
    tone: { type: 'string', choices: ['warm', 'cold'], description: '语气' },
    tag: { type: 'string', multiple: true, description: '标签' },
    from: { type: 'string', required: true, description: '谁说的' },
  },
})

export const echoArguments = defineArguments({
  options: { word: { type: 'string', short: 'w', description: '要返回的词' } },
})

export const hello = definePlugin({
  name: 'hello',
  apiVersion: 1,
  commands: {
    'hello:greet': { description: '打个招呼', args: greetArguments, run: () => import('./greet.ts') },
    'hello:context': { description: '把上下文原样返回', run: () => import('./context.ts') },
    'hello:broken': {
      description: '模块一加载就抛错，用来确认别的命令不会加载它',
      run: () => import('./broken.ts'),
    },
    'hello:all': {
      description: '跑 hello 的全部子命令',
      multiple: true,
      subcommands: {
        pass: { description: '总是通过', run: () => import('./pass.ts') },
        issue: { description: '总是发现一个问题', run: () => import('./issue.ts') },
      },
    },
    'hello:sub': {
      description: '带子命令',
      default: 'echo',
      subcommands: {
        echo: { description: '原样返回参数', args: echoArguments, run: () => import('./echo.ts') },
        pass: { description: '总是通过', run: () => import('./pass.ts') },
      },
    },
  },
})
`,
  'greet.ts': String.raw`
import type { HelloOptions, greetArguments } from './hello.ts'

import { defineRun } from '${API}'

export const run = defineRun<typeof greetArguments, HelloOptions>(({ args, options }) => {
  const names = [args.who, ...args.others].join('、')
  const line = options.greeting + ' ' + names + (args.loud === true ? '!' : '')
  return { ok: true, data: { args }, text: Array.from({ length: args.times }, () => line).join('\n') }
})
`,
  'context.ts': `
import { defineRun } from '${API}'

export const run = defineRun(async ({ cwd, root, config, mode, options, log, signal, workspace, terminal }) => {
  console.log('console.log 的内容')
  log.info('log.info 的内容')
  log.warn('log.warn 的内容')
  log.debug('log.debug 的内容')
  const packages = await workspace.packages()
  const data = { cwd, root, config, mode, options, aborted: signal.aborted, packages: packages.map((item) => item.dir), hasTerminal: terminal !== undefined }
  return { ok: true, data, patch: JSON.stringify(mode) }
})
`,
  'echo.ts': `
import type { echoArguments } from './hello.ts'

import { defineRun } from '${API}'

export const run = defineRun<typeof echoArguments>(({ args }) => ({ ok: true, data: { args }, text: args.word }))
`,
  'pass.ts': `export function run() { return { ok: true } }`,
  'issue.ts': String.raw`export function run() { return { ok: false, issues: [{ message: '改成 xxx', file: 'a.ts', line: 1, rule: 'demo' }], patch: 'diff --git a/a.ts b/a.ts\n' } }`,
  'broken.ts': `throw new Error('broken.ts 被加载了')`,
}
