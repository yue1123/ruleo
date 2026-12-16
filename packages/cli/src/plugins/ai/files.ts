/**
 * 写文件：先写到旁边再改名，写到一半被杀掉、磁盘满了时原来的文件还在。
 * 各工具的配置（`~/.claude.json`）和 ruleo 的账本都经它写：写坏了一半，丢的是使用者的全部设置，或者「哪些文件是 ruleo 写的」。
 */

import { randomUUID } from 'node:crypto'
import { rm, stat, chmod, lstat, rename, realpath, writeFile } from 'node:fs/promises'

/** 旁边放不下临时文件、或者不能改名（目录只读、单独挂载的文件）：退回直接写 */
const CANNOT_REPLACE = new Set(['EACCES', 'EBUSY', 'EPERM', 'EXDEV'])

export async function writeFileSafely(file: string, content: Buffer | string): Promise<void> {
  const target = await targetOf(file)
  if (target === undefined) {
    await writeFile(file, content)
    return
  }
  const temporary = `${target}.ruleo-${randomUUID()}`
  try {
    await writeFile(temporary, content)
    await keepMode(target, temporary)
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

async function keepMode(target: string, temporary: string): Promise<void> {
  let mode: number
  try {
    ;({ mode } = await stat(target))
  } catch {
    return
  }
  await chmod(temporary, mode & 0o7777)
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
