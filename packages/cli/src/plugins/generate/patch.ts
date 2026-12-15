/**
 * `--patch`：新建这些文件的 git diff，路径相对仓库根目录，`git apply` 默认就能应用。
 * 只有新文件，直接拼出 git 的格式，不用起 git：没有 index 行，`git apply` 不需要它。
 */

import type { RenderedFile } from './plan.ts'

import { generateError } from './errors.ts'

const NO_FINAL_NEWLINE = String.raw`\ No newline at end of file`

export function createPatch(files: readonly RenderedFile[]): string {
  return files.map((file) => newFileDiff(file)).join('')
}

function newFileDiff({ path, content }: RenderedFile): string {
  if (typeof content !== 'string') {
    throw generateError('PATCH_BINARY', `去掉 --patch 直接生成：${path} 不是文本文件，放不进补丁。`)
  }
  const header = `diff --git a/${path} b/${path}\nnew file mode 100644\n`
  // 和 git 一样：空文件只有文件头，没有内容的那几行
  if (content === '') return header
  const hasFinalNewline = content.endsWith('\n')
  const lines = (hasFinalNewline ? content.slice(0, -1) : content).split('\n')
  const range = lines.length === 1 ? '1' : `1,${String(lines.length)}`
  const body = lines.map((line) => `+${line}\n`).join('')
  const ending = hasFinalNewline ? '' : `${NO_FINAL_NEWLINE}\n`
  return `${header}--- /dev/null\n+++ b/${path}\n@@ -0,0 +${range} @@\n${body}${ending}`
}
