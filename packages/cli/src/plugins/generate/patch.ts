/**
 * `--patch`：新建这些文件的 git diff，路径相对 git 仓库的根目录，`git apply` 默认就能应用。
 * 只有新文件，直接拼出 git 的格式，不用起 git：没有 index 行，`git apply` 不需要它。
 */

import path from 'node:path'
import { existsSync } from 'node:fs'

import type { RenderedFile } from './plan.ts'

import { generateError } from './errors.ts'

const NO_FINAL_NEWLINE = String.raw`\ No newline at end of file`

/** `root` 是仓库根目录：文件的路径相对它 */
export function createPatch(root: string, files: readonly RenderedFile[]): string {
  const prefix = gitPrefix(root)
  return files.map((file) => newFileDiff(file, prefix)).join('')
}

/**
 * root 在 git 仓库里的位置（`frontend/`），root 就是 git 的根目录、或不在 git 仓库里时是空的。
 * git apply 总是从 git 的根目录算补丁里的路径：不加上它，在根目录运行会写错地方，在 root 里运行会一声不响地跳过
 */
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

function newFileDiff({ path: file, content, isExecutable }: RenderedFile, prefix: string): string {
  if (typeof content !== 'string') {
    throw generateError('PATCH_BINARY', `去掉 --patch 直接生成：${file} 不是文本文件，放不进补丁。`)
  }
  const target = prefix + file
  const mode = isExecutable ? '100755' : '100644'
  const header = `diff --git a/${target} b/${target}\nnew file mode ${mode}\n`
  // 和 git 一样：空文件只有文件头，没有内容的那几行
  if (content === '') return header
  const hasFinalNewline = content.endsWith('\n')
  const lines = (hasFinalNewline ? content.slice(0, -1) : content).split('\n')
  const range = lines.length === 1 ? '1' : `1,${String(lines.length)}`
  const body = lines.map((line) => `+${line}\n`).join('')
  const ending = hasFinalNewline ? '' : `${NO_FINAL_NEWLINE}\n`
  return `${header}--- /dev/null\n+++ b/${target}\n@@ -0,0 +${range} @@\n${body}${ending}`
}
