/**
 * 算出要生成哪些文件、写到哪里。纯函数：读模板在 new.ts，看磁盘上有什么、写文件在 disk.ts。
 */

import path from 'node:path'

import { PathRegistry, TemplateError } from '@ruleo/templates'

import type { FileStatus } from './types.ts'
import type { Variables, TemplateFile } from './template.ts'

import { pathProblem } from './names.ts'
import { generateError } from './errors.ts'
import { renderTemplate } from './template.ts'

/** 渲染好的一个文件 */
export interface RenderedFile {
  /** 相对仓库根目录，用 / 分隔 */
  path: string
  /** 文本是字符串；不是 UTF-8 的文件是原来的字节 */
  content: string | Buffer
  /** 写出来要能直接执行 */
  isExecutable: boolean
}

export interface PlannedFile extends RenderedFile {
  status: FileStatus
  /** 冲突是因为这个上级路径（相对仓库根目录）不是目录 */
  blockedBy?: string
  /** 冲突是因为上级目录经符号链接指到了仓库外面：哪一级目录、指到哪里 */
  outside?: { directory: string; target: string }
}

/**
 * 渲染模板目录里的全部文件，路径接到基准目录（相对仓库根目录，根目录是 `.`）后面。
 * 渲染出的路径要还在基准目录里：名字已经校验过，`--set` 的值和模板的文件名也可能拼出 `..`
 */
export function renderFiles(
  templates: readonly TemplateFile[],
  variables: Variables,
  base: string,
): RenderedFile[] {
  const paths = new PathRegistry()
  return templates.map((template) => {
    const rendered = renderTemplate(template, variables)
    const problem = pathProblem(rendered.path)
    if (problem !== undefined) {
      throw generateError(
        'INVALID_PATH',
        `换一个名字或 --set 的值：模板 ${template.source} 渲染出的路径 ${rendered.path} ${problem}，写不进基准目录。`,
      )
    }
    const file = path.posix.join(base, rendered.path)
    const previous = register(paths, file, template.source)
    if (previous !== undefined) {
      throw generateError(
        'INVALID_PATH',
        `换一个名字或 --set 的值，或在模板仓库里改 ${previous} 和 ${template.source} 的文件名：两个模板都渲染成了 ${file}。`,
      )
    }
    return { path: file, content: rendered.content, isExecutable: template.isExecutable }
  })
}

/** 只差大小写、一处是文件另一处是目录的路径写入时会撞上，在这里就报错 */
function register(paths: PathRegistry, file: string, source: string): string | undefined {
  try {
    return paths.add(file, source)
  } catch (error) {
    if (!(error instanceof TemplateError)) throw error
    throw generateError(
      'INVALID_PATH',
      `换一个名字或 --set 的值，或在模板仓库里改文件名：${error.message}`,
      error,
    )
  }
}
