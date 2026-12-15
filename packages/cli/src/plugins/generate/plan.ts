/**
 * 算出要生成哪些文件、每个文件怎么处理。纯函数：读模板、读磁盘、写文件都由 run.ts 做，
 * 这里只拿它们的结果。先算完全部文件再决定写不写：有一个冲突就一个都不写，不会留下生成了一半的结果。
 */

import path from 'node:path'

import type { FileStatus } from './types.ts'
import type { Variables, TemplateFile } from './template.ts'

import { pathProblem } from './names.ts'
import { generateError } from './errors.ts'
import { renderTemplate } from './template.ts'

/** 渲染好的一个文件 */
export interface RenderedFile {
  /** 相对仓库根目录，用 / 分隔 */
  path: string
  content: string
}

/** 要写的路径上现在有什么 */
export type OnDisk = { kind: 'file'; content: string } | { kind: 'missing' } | { kind: 'other' }

export interface PlannedFile extends RenderedFile {
  status: FileStatus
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
  const sources = new Map<string, string>()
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
    const previous = sources.get(file)
    if (previous !== undefined) {
      throw generateError(
        'INVALID_PATH',
        `换一个名字或 --set 的值，或在模板仓库里改 ${previous} 和 ${template.source} 的文件名：两个模板都渲染成了 ${file}。`,
      )
    }
    sources.set(file, template.source)
    return { path: file, content: rendered.content }
  })
}

/** 不存在 → 新建；是内容相同的文件 → 不动；其他（内容不同、是目录）→ 冲突 */
export function planFiles(
  rendered: readonly RenderedFile[],
  onDisk: ReadonlyMap<string, OnDisk>,
): PlannedFile[] {
  return rendered.map((file) => {
    const existing = onDisk.get(file.path) ?? { kind: 'missing' }
    return { ...file, status: statusOf(file, existing) }
  })
}

function statusOf(file: RenderedFile, existing: OnDisk): FileStatus {
  switch (existing.kind) {
    case 'missing': {
      return 'create'
    }
    case 'file': {
      return existing.content === file.content ? 'unchanged' : 'conflict'
    }
    case 'other': {
      return 'conflict'
    }
  }
}
