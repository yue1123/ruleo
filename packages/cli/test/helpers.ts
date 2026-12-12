/**
 * 测试共用：在临时目录里写出项目（ruleo.config.ts 和 .ts 插件），以及两种运行方式。
 * 临时项目在仓库外，引用 @ruleo/cli 时直接写本包 src/index.ts 的文件地址。
 *
 * - 进程内（`runCli`，来自 src/testing.ts）：快、能断点，绝大多数用例用它
 * - 起进程（`runBin`）：只用来测进程外壳管的事（退出码、信号、管道、懒加载）
 */

import path from 'node:path'
import { tmpdir } from 'node:os'
import { afterAll } from 'vitest'
import { spawnSync } from 'node:child_process'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { rmSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs'

export const PACKAGE_ROOT = fileURLToPath(new URL('..', import.meta.url))
export const BIN = path.join(PACKAGE_ROOT, 'src/bin.ts')
/** 临时项目里 import @ruleo/cli 时写的地址 */
export const API = pathToFileURL(path.join(PACKAGE_ROOT, 'src/index.ts')).href

const temporaryDirectories: string[] = []

afterAll(() => {
  for (const directory of temporaryDirectories) rmSync(directory, { recursive: true, force: true })
})

/** 建一个临时目录并写入文件（键是相对路径，可以带子目录），返回它的真实路径 */
export function project(files: Record<string, string>): string {
  const created = mkdtempSync(path.join(tmpdir(), 'ruleo-cli-'))
  // macOS 的临时目录是软链接：用真实路径，和 CLI 报出来的路径才对得上
  const root = realpathSync(created)
  temporaryDirectories.push(root)
  for (const [file, content] of Object.entries(files)) {
    const target = path.join(root, file)
    mkdirSync(path.dirname(target), { recursive: true })
    writeFileSync(target, content)
  }
  return root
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

/** 一个什么都有的插件：带各种参数的命令、往 check 里加的单项、用到选项的命令 */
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
  },
  items: {
    check: {
      pass: { description: '总是通过', run: () => import('./pass.ts') },
      issue: { description: '总是发现一个问题', run: () => import('./issue.ts') },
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

export const run = defineRun(async ({ cwd, root, mode, options, log, signal, workspace }) => {
  console.log('console.log 的内容')
  log.info('log.info 的内容')
  log.warn('log.warn 的内容')
  log.debug('log.debug 的内容')
  const packages = await workspace.packages()
  const data = { cwd, root, mode, options, aborted: signal.aborted, packages: packages.map((item) => item.dir) }
  return { ok: true, data, patch: JSON.stringify(mode) }
})
`,
  'pass.ts': `export function run() { return { ok: true } }`,
  'issue.ts': String.raw`export function run() { return { ok: false, issues: [{ message: '改成 xxx', file: 'a.ts', line: 1, rule: 'demo' }], patch: 'diff --git a/a.ts b/a.ts\n' } }`,
  'broken.ts': `throw new Error('broken.ts 被加载了')`,
}
