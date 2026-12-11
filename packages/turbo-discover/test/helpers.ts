/**
 * 测试用的临时 monorepo：写入文件，链接本包安装的 turbo 和 typescript，真实运行发现程序。
 */

import path from 'node:path'
import { tmpdir } from 'node:os'
import { afterAll } from 'vitest'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { rmSync, mkdirSync, symlinkSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs'

import type { ScriptContext } from '../src/classify.ts'
import type { TsconfigInspection } from '../src/tools.ts'
import type { Category, Classification } from '../src/types.ts'

import { classifyScript } from '../src/classify.ts'

export const PKG_ROOT = fileURLToPath(new URL('..', import.meta.url))
export const CLI = path.join(PKG_ROOT, 'src/cli.ts')

const require = createRequire(path.join(PKG_ROOT, 'package.json'))
/** 真实的包目录（pnpm 的 .bin 是相对路径的 shell 脚本，不能直接链接） */
function packageDirectory(name: string): string {
  return path.dirname(realpathSync(require.resolve(`${name}/package.json`)))
}

const temporaryDirectories: string[] = []

afterAll(() => {
  for (const directory of temporaryDirectories) rmSync(directory, { recursive: true, force: true })
})

/** `undefined` 表示不写这个文件（去掉默认的根目录文件） */
type FileContent = Record<string, unknown> | string | undefined

/**
 * 建一个 pnpm + turbo 的临时仓库：`packages/*` 是工作区，根目录 turbo.json 默认为空。
 * `files` 的键是相对路径，对象会写成 JSON。返回仓库根目录。
 */
export function workspace(files: Record<string, FileContent>): string {
  const root = mkdtempSync(path.join(tmpdir(), 'turbo-discover-'))
  temporaryDirectories.push(root)
  const allFiles: Record<string, FileContent> = {
    'package.json': { name: 'root', packageManager: 'pnpm@10.18.1', private: true },
    'pnpm-lock.yaml': "lockfileVersion: '9.0'\n",
    'pnpm-workspace.yaml': "packages:\n  - 'packages/*'\n",
    'turbo.json': { tasks: {} },
    ...files,
  }
  for (const [file, content] of Object.entries(allFiles)) {
    if (content === undefined) continue
    const target = path.join(root, file)
    mkdirSync(path.dirname(target), { recursive: true })
    writeFileSync(
      target,
      typeof content === 'string' ? content : `${JSON.stringify(content, undefined, 2)}\n`,
    )
  }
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

/** 一个子包的 package.json */
export function packageJson(
  name: string,
  scripts: Record<string, string>,
  extra: Record<string, unknown> = {},
) {
  return { name, scripts, ...extra }
}

/**
 * 不起临时仓库，直接判断一个脚本：`command` 写进名为 `script` 的脚本，
 * tsc 的设置由 `tsconfig` 模拟。
 */
export function classify(
  command: string,
  {
    script = 'task',
    scripts = {},
    tsconfig = { noEmit: true },
    ...rest
  }: Partial<Omit<ScriptContext, 'inspectTsconfig'>> & {
    script?: string
    tsconfig?: TsconfigInspection
  } = {},
): Promise<Classification> {
  return classifyScript(script, {
    inspectTsconfig: () => Promise.resolve(tsconfig),
    scriptOverrides: {},
    scripts: { [script]: command, ...scripts },
    toolOverrides: {},
    ...rest,
  })
}

/** 只看类别 */
export async function categoryOf(
  command: string,
  options: Parameters<typeof classify>[1] = {},
): Promise<Category> {
  const { category } = await classify(command, options)
  return category
}
