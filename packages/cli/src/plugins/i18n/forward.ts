/**
 * 找到项目里装的 x18n，在当前目录用它运行：x18n 自己从当前目录往上找配置，和直接运行 x18n 一样。
 *
 * 从当前目录往上、到仓库根目录为止，找 `node_modules/@x18n/cli`（和 Node 找依赖的顺序一致），
 * 读它 package.json 的 `bin`，用运行 ruleo 的同一个 Node 执行：不经 `node_modules/.bin`，Windows 上不用管 .cmd。
 */

import path from 'node:path'
import { readFile } from 'node:fs/promises'

import type { Context } from '../../index.ts'
import type { i18nArguments } from './index.ts'

import { isRecord, defineRun, UsageError } from '../../index.ts'

const PACKAGE = '@x18n/cli'

export const run = defineRun<typeof i18nArguments>(async (context) => {
  const { args, cwd, self, foreground } = context
  const bin = await findBin(context)
  // 写在 i18n 前面的 --json、--patch 内核已经拦下了（passthrough 的命令都一样）
  const exitCode = await foreground(self.node, [bin, ...args.args], { cwd })
  return { ok: exitCode === 0, exitCode }
})

/** x18n 的入口脚本的绝对路径；没装时报错 */
async function findBin({ cwd, root }: Context<typeof i18nArguments>): Promise<string> {
  for (const directory of ancestors(cwd, root)) {
    const directoryOfPackage = path.join(directory, 'node_modules', PACKAGE)
    const manifest = await readManifest(path.join(directoryOfPackage, 'package.json'))
    if (manifest === undefined) continue
    const { bin } = manifest
    const entry = typeof bin === 'string' ? bin : isRecord(bin) ? bin.x18n : undefined
    if (typeof entry !== 'string') {
      throw new UsageError(
        `重新安装 ${PACKAGE}（pnpm install）：${directoryOfPackage} 的 package.json 里没有 x18n 的入口（bin）。`,
        { code: 'I18N_BROKEN_INSTALL' },
      )
    }
    return path.resolve(directoryOfPackage, entry)
  }
  const relative = path.relative(root, cwd)
  const searched = relative === '' ? '仓库根目录里没有' : `从 ${relative} 往上到仓库根目录都没找到`
  throw new UsageError(
    `在用到 i18n 的包里安装 x18n（pnpm add -D ${PACKAGE}）：ruleo i18n 把参数转给项目里装的 x18n，${searched}。`,
    { code: 'I18N_NOT_INSTALLED' },
  )
}

/** 从 `start` 往上到 `root`（含）；`start` 不在 `root` 里时只有 `start` 自己 */
function ancestors(start: string, root: string): string[] {
  const directories = [start]
  for (let current = start; current !== root && isInside(current, root);) {
    current = path.dirname(current)
    directories.push(current)
  }
  return directories
}

function isInside(directory: string, root: string): boolean {
  const relative = path.relative(root, directory)
  return !relative.startsWith('..') && !path.isAbsolute(relative)
}

async function readManifest(file: string): Promise<Record<string, unknown> | undefined> {
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch {
    return undefined
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    parsed = undefined
  }
  if (isRecord(parsed)) return parsed
  throw new UsageError(`重新安装 ${PACKAGE}（pnpm install）：${file} 不是有效的 JSON。`, {
    code: 'I18N_BROKEN_INSTALL',
  })
}
