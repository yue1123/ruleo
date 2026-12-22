/**
 * 改 package.json 和 pnpm-workspace.yaml：算出改好的内容，再写入并安装，或者输出补丁。
 * 只换要改的那几个值，缩进、顺序、注释都不动。安装失败时全部还原，不留下改了一半的仓库。
 */

import path from 'node:path'
import { tmpdir } from 'node:os'
import { existsSync } from 'node:fs'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import { parseTree, findNodeAtLocation } from 'jsonc-parser'
import { rm, mkdtemp, readFile, writeFile } from 'node:fs/promises'

import type { Place } from './types.ts'
import type { PnpmContext } from './pnpm.ts'
import type { Context } from '../../index.ts'

import { install } from './pnpm.ts'
import { dependencyError } from './errors.ts'
import { unreachableHint } from '../../index.ts'
import { WORKSPACE_FILE, setCatalogEntry } from './workspace-file.ts'

const LOCKFILE = 'pnpm-lock.yaml'

/** 把一处的版本写成 `value` */
export interface Edit {
  name: string
  place: Place
  value: string
}

interface ChangedFile {
  /** 相对仓库根目录，用 / 分隔 */
  file: string
  before: string
  after: string
}

/** 改文件并安装；`--patch` 时什么都不写，返回这些改动的 git diff */
export async function applyEdits(
  context: Pick<Context, 'mode' | 'progress' | 'workspace'> & PnpmContext,
  edits: readonly Edit[],
): Promise<string | undefined> {
  const files = await renderEdits(context.root, edits)
  if (context.mode.patch) return createPatch(context, files)
  if (files.length > 0) await writeAndInstall(context, files)
  return undefined
}

/** 把改动合到各个文件上，不写磁盘 */
function renderEdits(root: string, edits: readonly Edit[]): Promise<ChangedFile[]> {
  const byFile = new Map<string, Edit[]>()
  for (const edit of edits) {
    const { place } = edit
    const file = 'catalog' in place ? WORKSPACE_FILE : path.posix.join(place.dir, 'package.json')
    byFile.set(file, [...(byFile.get(file) ?? []), edit])
  }
  return Promise.all(
    Array.from(byFile, async ([file, own]) => {
      const before = await readFile(path.join(root, file), 'utf8')
      let after = before
      for (const edit of own) after = replaceValue(after, edit)
      return { file, before, after }
    }),
  )
}

function replaceValue(source: string, { name, place, value }: Edit): string {
  if ('catalog' in place) {
    return setCatalogEntry(source, { catalog: place.catalog, name, range: value })
  }
  const tree = parseTree(source)
  const node = tree && findNodeAtLocation(tree, [place.field, name])
  // 名字和字段都是刚从这个文件里读出来的，找不到说明中途被别的程序改了
  if (node === undefined) throw new Error(`${place.dir}/package.json 里找不到 ${name}`)
  return `${source.slice(0, node.offset)}${JSON.stringify(value)}${source.slice(node.offset + node.length)}`
}

/** 写入并安装；安装失败、被中断时还原改过的文件和 lockfile */
async function writeAndInstall(
  context: Pick<Context, 'progress' | 'workspace'> & PnpmContext,
  files: readonly ChangedFile[],
): Promise<void> {
  const { root, progress, workspace } = context
  const packages = await workspace.packages()
  // 关掉 sharedWorkspaceLockfile 时每个包各有一份
  const lockfiles = await Promise.all(
    [...new Set([root, ...packages.map((item) => item.path)])].map(async (directory) => {
      const file = path.join(directory, LOCKFILE)
      return { file, before: existsSync(file) ? await readFile(file) : undefined }
    }),
  )
  const restore = async (): Promise<void> => {
    for (const { file, before } of files) await writeFile(path.join(root, file), before)
    for (const { file, before } of lockfiles) {
      await (before === undefined ? rm(file, { force: true }) : writeFile(file, before))
    }
  }
  let failure: string | undefined
  try {
    for (const { file, after } of files) await writeFile(path.join(root, file), after)
    failure = await progress('正在安装（pnpm install）', () => install(context))
  } catch (error) {
    await restore()
    throw error
  }
  if (failure === undefined) return
  await restore()
  const lead = unreachableHint(failure) ?? '按 pnpm 的报错处理后重试：pnpm install 失败了。'
  throw dependencyError(
    'INSTALL_FAILED',
    `${lead}\n改过的文件和 lockfile 都已还原；node_modules 可能动过，运行一次 pnpm install 就会恢复。\n${failure}`,
  )
}

/** `--patch`：这些改动的 git diff，路径相对 git 仓库的根目录（`git apply` 总是从那里算） */
async function createPatch(
  { root, signal }: Pick<Context, 'root' | 'signal'>,
  files: readonly ChangedFile[],
): Promise<string> {
  const prefix = gitPrefix(root)
  const directory = await mkdtemp(path.join(tmpdir(), 'ruleo-deps-'))
  try {
    const patches: string[] = []
    for (const { file, before, after } of files) {
      await writeFile(path.join(directory, 'before'), before)
      await writeFile(path.join(directory, 'after'), after)
      const output = await gitDiff(directory, signal)
      const target = `${prefix}${file}`
      // 文件头里是临时文件的名字，换成仓库里的路径；没有改动时没有 @@
      const start = output.search(/^@@ /mu)
      if (start === -1) continue
      patches.push(
        `diff --git a/${target} b/${target}\n--- a/${target}\n+++ b/${target}\n${output.slice(start)}`,
      )
    }
    return patches.join('')
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

async function gitDiff(cwd: string, signal: AbortSignal): Promise<string> {
  const parameters = ['diff', '--no-index', '--no-color', '--no-ext-diff', '--', 'before', 'after']
  try {
    const { stdout } = await promisify(execFile)('git', parameters, {
      cwd,
      signal,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    })
    return stdout
  } catch (error) {
    const failure = error as { code?: number | string; message: string; stdout?: string }
    // 有差异时 git 以 1 退出
    if (failure.code === 1 && failure.stdout !== undefined) return failure.stdout
    throw dependencyError(
      'PATCH_FAILED',
      `先安装 git 再用 --patch：补丁由 git diff 生成，运行 git 失败了（${failure.message}）。`,
      error,
    )
  }
}

function gitPrefix(root: string): string {
  for (let directory = root; ; directory = path.dirname(directory)) {
    // worktree 和子模块里 .git 是文件
    if (existsSync(path.join(directory, '.git'))) {
      const relative = path.relative(directory, root).split(path.sep).join('/')
      return relative === '' ? '' : `${relative}/`
    }
    if (path.dirname(directory) === directory) return ''
  }
}
