/**
 * 读写文件的小工具。写要经过 writeFileSafely：先写到旁边再改名，写到一半被杀掉、磁盘满了时原来的文件还在。
 * 各工具的配置（`~/.claude.json`）和 ruleo 的账本都经它写：写坏了一半，丢的是使用者的全部设置，或者「哪些文件是 ruleo 写的」。
 */

import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import {
  rm,
  stat,
  chmod,
  lstat,
  mkdir,
  rename,
  readFile,
  realpath,
  writeFile,
} from 'node:fs/promises'

/** 旁边放不下临时文件、或者不能改名（目录只读、单独挂载的文件）：退回直接写 */
const CANNOT_REPLACE = new Set(['EACCES', 'EBUSY', 'EPERM', 'EXDEV'])

/** 权限跟着原来的文件 */
export async function writeFileSafely(file: string, content: Buffer | string): Promise<void> {
  const target = await targetOf(file)
  if (target === undefined) {
    await writeFile(file, content)
    return
  }
  const mode = await modeOf(target)
  const temporary = `${target}.ruleo-${randomUUID()}`
  try {
    // 建出来时就不比原来的宽：里面可能有 token，写完再改的话中间别人读得到
    await writeFile(temporary, content, { mode })
    // umask 会去掉几位，补回来
    if (mode !== undefined) await chmod(temporary, mode)
    await rename(temporary, target)
  } catch (error) {
    await rm(temporary, { force: true })
    if (!CANNOT_REPLACE.has((error as NodeJS.ErrnoException).code ?? '')) throw error
    await writeFile(file, content)
  }
}

/** 软链接（dotfiles 常用）换掉的是它指向的文件，链接本身留着；指向的文件还不存在时 undefined */
async function targetOf(file: string): Promise<string | undefined> {
  try {
    return await realpath(file)
  } catch {
    return (await isPresent(file)) ? undefined : file
  }
}

async function modeOf(file: string): Promise<number | undefined> {
  try {
    const { mode } = await stat(file)
    return mode & 0o7777
  } catch {
    return undefined
  }
}

/** 有没有东西占着这个位置，包括指不到地方的软链接 */
async function isPresent(file: string): Promise<boolean> {
  return (await kindOf(file)) !== undefined
}

/** 这个位置上是什么：`link` 是指不到地方的软链接（指得到的算它指向的东西）；什么都没有时 undefined */
export async function kindOf(file: string): Promise<'directory' | 'file' | 'link' | undefined> {
  try {
    const stats = await stat(file)
    return stats.isDirectory() ? 'directory' : 'file'
  } catch {
    try {
      await lstat(file)
      return 'link'
    } catch {
      return undefined
    }
  }
}

/** 能不能直接执行；没有这个文件时不能 */
export async function isExecutable(file: string): Promise<boolean> {
  try {
    const { mode } = await stat(file)
    return (mode & 0o111) !== 0
  } catch {
    return false
  }
}

/** ruleo 自己的数据：缩进两格的 JSON，目录不存在时建上 */
export async function writeJson(file: string, value: unknown): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true })
  await writeFileSafely(file, `${JSON.stringify(value, undefined, 2)}\n`)
}

const MISSING = new Set(['ENOENT', 'ENOTDIR', 'EISDIR'])

/** 没有这个文件时 undefined；有却读不了（没有权限）时照样报错 */
export async function readMaybe(file: string): Promise<Buffer | undefined> {
  try {
    return await readFile(file)
  } catch (error) {
    if (MISSING.has((error as NodeJS.ErrnoException).code ?? '')) return undefined
    throw error
  }
}

/** 读不了就当没有，不管是什么原因 */
export async function tryReadText(file: string): Promise<string | undefined> {
  try {
    return await readFile(file, 'utf8')
  } catch {
    return undefined
  }
}

/** 读不了、不是合法的 JSON 都当没有。形状由调用方保证：只用来读 ruleo 自己写的、丢了也没关系的 */
export async function tryReadJson(file: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch {
    return undefined
  }
}

export function sha(content: Buffer | string): string {
  return createHash('sha256').update(content).digest('hex')
}

/** 用 `/` 分隔 */
export function toPosix(file: string): string {
  return file.split(path.sep).join('/')
}

/** 上一级目录；`..notes` 这样的名字不是 */
const OUTSIDE = /^\.\.(?:[/\\]|$)/u

/** file 相对 base 的路径（`/` 分隔）；不在 base 里面时 undefined */
export function relativeInside(base: string, file: string): string | undefined {
  const relative = path.relative(base, file)
  if (relative === '' || OUTSIDE.test(relative) || path.isAbsolute(relative)) return undefined
  return toPosix(relative)
}
