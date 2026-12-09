/**
 * 运行 git 子进程。去掉指向某个仓库的 GIT_* 环境变量：在 git hook 等环境里运行时，
 * 继承下来的 GIT_DIR / GIT_WORK_TREE 会让 git 操作外层仓库，而不是 cwd 指定的目录。
 */

import type { SpawnSyncReturns } from 'node:child_process'

import { spawnSync } from 'node:child_process'

import { CreateError } from './errors.ts'

/** 会改变 git 操作哪个仓库的环境变量 */
const REPOSITORY_VARIABLES = [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_COMMON_DIR',
  'GIT_NAMESPACE',
  'GIT_PREFIX',
]

function gitEnvironment(): NodeJS.ProcessEnv {
  const environment = { ...process.env }
  for (const name of REPOSITORY_VARIABLES) delete environment[name]
  return environment
}

/** 没装 git 时报错。在改动文件系统之前调用：生成到一半才发现没有 git，留下的目录要使用者自己清理 */
export function assertGitAvailable(): void {
  runGit(['--version'], process.cwd())
}

/** 在 cwd 里运行 git；没装 git 时报错，退出码由调用方判断 */
export function runGit(gitArguments: string[], cwd: string): SpawnSyncReturns<string> {
  const result = spawnSync('git', gitArguments, {
    cwd,
    encoding: 'utf8',
    env: gitEnvironment(),
    // ls-files 列出整个工作区，默认的 1 MB 不够大时会被当成出错
    maxBuffer: 64 * 1024 * 1024,
  })
  if (result.error) {
    throw new CreateError(`没有找到 git，先安装 git 再运行。\n${result.error.message}`)
  }
  return result
}
