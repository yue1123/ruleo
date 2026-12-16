/** 和磁盘打交道的两步：看每个文件能不能写（全部看完才动手），再写入 */

import path from 'node:path'
import {
  rmSync,
  openSync,
  statSync,
  closeSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs'

import type { PlannedFile, RenderedFile } from './plan.ts'

import { generateError } from './errors.ts'

/**
 * 不存在 → 新建；是内容相同的文件 → 不动；其他 → 冲突：内容不同、是目录、是失效的符号链接，
 * 上级路径不是目录（写到它才失败的话，前面的文件已经写出去了）、上级目录经符号链接指到了仓库外面
 */
export function planFile(root: string, base: string, file: RenderedFile): PlannedFile {
  try {
    return compareWithDisk(root, base, file)
  } catch (error) {
    throw lookupError(file.path, error)
  }
}

function compareWithDisk(root: string, base: string, file: RenderedFile): PlannedFile {
  const segments = file.path.split('/')
  let directory = '.'
  let isMissing = false
  for (let count = 1; !isMissing && count < segments.length; count++) {
    const parent = segments.slice(0, count).join('/')
    const kind = kindOf(path.join(root, parent))
    if (kind === 'directory') directory = parent
    else if (kind === 'missing') isMissing = true
    else return { ...file, status: 'conflict', blockedBy: parent }
  }
  const target = outsideTarget(root, base, directory)
  if (target !== undefined) return { ...file, status: 'conflict', outside: { directory, target } }
  if (isMissing) return { ...file, status: 'create' }
  const absolute = path.join(root, file.path)
  const kind = kindOf(absolute)
  if (kind === 'missing') return { ...file, status: 'create' }
  const isSame = kind === 'file' && readFileSync(absolute).equals(Buffer.from(file.content))
  return { ...file, status: isSame ? 'unchanged' : 'conflict' }
}

/**
 * 已有的上级目录实际在仓库外面时，给出它的真实路径。目标包自己可以在外面（pnpm-workspace.yaml 里写的 ../，
 * 或链接进来的包）：那是使用者选的
 */
function outsideTarget(root: string, base: string, directory: string): string | undefined {
  const real = (relative: string): string => realpathSync.native(path.join(root, relative))
  const target = real(directory)
  const isAllowed = [real('.'), real(base)].some((allowed) => isInside(target, allowed))
  return isAllowed ? undefined : target
}

function isInside(file: string, directory: string): boolean {
  const relative = path.relative(directory, file)
  const isOutside =
    path.isAbsolute(relative) || relative === '..' || relative.startsWith(`..${path.sep}`)
  return !isOutside
}

/** 看不了磁盘上有什么（没有权限、名字太长）：使用者能修，不是插件出错 */
function lookupError(file: string, error: unknown): Error {
  return (error as NodeJS.ErrnoException).code === 'ENAMETOOLONG'
    ? generateError(
        'INVALID_PATH',
        `换一个短一点的名字或 --set 的值：${file} 太长，文件系统放不下。`,
        error,
      )
    : generateError(
        'READ_FAILED',
        `检查 ${file} 和它上级目录的读权限，修好后再运行一次：看不了那里现在有什么，这次一个文件都没写。\n${String(error)}`,
        error,
      )
}

/** 符号链接看它指向的东西；指向的东西不存在、绕成一圈时是 other，不是 missing：那里写不了新文件 */
function kindOf(absolute: string): 'missing' | 'directory' | 'file' | 'other' {
  let stats
  try {
    stats = statSync(absolute, { throwIfNoEntry: false })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ELOOP') return 'other'
    throw error
  }
  if (stats?.isDirectory()) return 'directory'
  if (stats?.isFile()) return 'file'
  return lstatSync(absolute, { throwIfNoEntry: false }) === undefined ? 'missing' : 'other'
}

export function writeNewFile(root: string, file: RenderedFile): void {
  const absolute = path.join(root, file.path)
  try {
    mkdirSync(path.dirname(absolute), { recursive: true })
    createFile(absolute, file)
  } catch (error) {
    throw generateError(
      'WRITE_FAILED',
      `检查 ${file.path} 能不能写（目录权限、磁盘空间），修好后再运行一次：写入失败，排在它前面的文件已经写好，再运行时会跳过。\n${String(error)}`,
      error,
    )
  }
}

/** 写到一半失败（磁盘满了）时删掉自己刚建的文件：留着半截的，再运行时会算成冲突 */
function createFile(absolute: string, { content, isExecutable }: RenderedFile): void {
  // wx：算完计划之后才出现的同名文件也不覆盖。权限和 git 检出时一样，再由 umask 去掉一部分
  const descriptor = openSync(absolute, 'wx', isExecutable ? 0o777 : 0o666)
  try {
    try {
      writeFileSync(descriptor, content)
    } finally {
      closeSync(descriptor)
    }
  } catch (error) {
    rmSync(absolute, { force: true })
    throw error
  }
}
