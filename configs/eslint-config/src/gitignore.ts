/**
 * 读取项目的 .gitignore：git 不管的文件（构建产物、生成的代码、放 worktree 的目录），ESLint 也不检查。
 */

import path from 'node:path'
import { existsSync } from 'node:fs'

import type { Config } from './types.ts'

import { ancestors } from './ancestors.ts'
import { includeIgnoreFile } from './modules.ts'

/**
 * 对 `directory` 生效的 .gitignore：从仓库根目录到 `directory`，每层有就算一份，外层的在前（后面的覆盖前面的，和 git 一致）。
 *
 * 到仓库根目录（有 `.git` 的那层，worktree 里它是个文件）为止，不再往上：外层是另一个仓库，它的规则不该管这里。
 * 比如 worktree 放在主目录里时，主目录写的 `.claude/worktrees/**` 会把整个 worktree 都忽略掉。
 * 不在 git 仓库里时不知道该到哪层为止，只看 `directory` 自己的。
 */
function findGitignoreFiles(directory: string): string[] {
  const directories = ancestors(directory)
  const rootIndex = directories.findIndex((item) => existsSync(path.join(item, '.git')))
  return directories
    .slice(0, rootIndex === -1 ? 1 : rootIndex + 1)
    .toReversed()
    .map((item) => path.join(item, '.gitignore'))
    .filter((file) => existsSync(file))
}

/** 把对 `directory` 生效的 .gitignore 转成 ESLint 的忽略，路径从各自所在的目录算起 */
export function gitignore(directory: string): Config[] {
  return includeIgnoreFile(findGitignoreFiles(directory), {
    gitignoreResolution: true,
    name: 'ruleo/gitignore',
  })
}
