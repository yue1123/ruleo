/**
 * 这次改动影响到哪些包。改动 = 当前分支从主分支分叉之后的全部改动：分支上的提交、未提交的改动（暂存和未暂存）、
 * 未跟踪的文件。提交之后再算也还在范围里；在主分支上就只剩未提交的。
 *
 * 影响到的包 = 改动的文件所在的包，加上依赖它们的包（改了类型、导出，依赖方可能跟着坏）。
 * 不属于任何子包的文件（lockfile、turbo.json、根目录的工具配置）说不清影响谁，改了就算所有包受影响；
 * 只有文档（*.md）例外。宁可多查，不漏查。
 */

import path from 'node:path'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'

import type { Affected, WorkspacePackage } from '../../api/context.ts'

import { cliError, errorMessage } from '../errors.ts'

const execute = promisify(execFile)

/** 主分支按这个顺序找：远端的默认分支，其次是本地和远端的 main、master */
const MAIN_BRANCHES = [
  'refs/heads/main',
  'refs/remotes/origin/main',
  'refs/heads/master',
  'refs/remotes/origin/master',
]

export async function findAffected(root: string, packages: WorkspacePackage[]): Promise<Affected> {
  const base = await findBase(root)
  // --relative：路径相对 root，root 之外的改动不算（仓库可能只是 git 仓库里的一个子目录）
  // --no-renames：改名拆成删除和新增，两边所在的包都算改动
  const [tracked, untracked] = await Promise.all([
    git(root, ['diff', '--name-only', '--no-renames', '--relative', '-z', base]),
    git(root, ['ls-files', '--others', '--exclude-standard', '-z']),
  ])
  const ownUntracked = splitNul(untracked).filter((file) => !isForeignRepository(packages, file))
  const files = [...new Set([...splitNul(tracked), ...ownUntracked])].toSorted((left, right) =>
    compareStrings(left, right),
  )
  return { base, files, ...affectedBy(packages, files) }
}

/**
 * 改动的文件 → 影响到的包（按 packages 的顺序）。`files` 相对仓库根目录、用 `/` 分隔。
 * 单独导出：测试和 `@ruleo/cli/testing` 用假的文件列表直接算。
 */
export function affectedBy(
  packages: WorkspacePackage[],
  files: string[],
): Pick<Affected, 'all' | 'packages'> {
  const children = packages.filter((candidate) => candidate.dir !== '.')
  const changed = new Set<string>()
  let isAll = false
  for (const file of files) {
    const owner = ownerOf(children, file)
    if (owner !== undefined) changed.add(owner.name)
    else if (!file.toLowerCase().endsWith('.md')) isAll = true
  }
  if (isAll) return { all: isAll, packages }

  // 依赖方也算：一层一层往外找，直到没有新的
  const affected = new Set(changed)
  for (let size = -1; size !== affected.size;) {
    size = affected.size
    for (const candidate of packages) {
      if (candidate.dependencies.some((name) => affected.has(name))) affected.add(candidate.name)
    }
  }
  return { all: isAll, packages: packages.filter((candidate) => affected.has(candidate.name)) }
}

/**
 * 未跟踪的里面结尾带 `/` 的是另一个 git 仓库：git 不进去看，只列出目录。没写进 .gitignore 的嵌套 worktree
 * （AI 工具常建在 `.claude/worktrees/` 下）就是这样。它和这个仓库的包没关系时不算改动，不然一直都是「所有包受影响」
 */
function isForeignRepository(packages: WorkspacePackage[], file: string): boolean {
  if (!file.endsWith('/')) return false
  return packages.every(({ dir }) => {
    const directory = `${dir}/`
    return dir === '.' || (!file.startsWith(directory) && !directory.startsWith(file))
  })
}

/** 文件所在的子包：目录最深的那个；不在任何子包里时是 undefined */
function ownerOf(children: WorkspacePackage[], file: string): WorkspacePackage | undefined {
  let found: WorkspacePackage | undefined
  for (const candidate of children) {
    if (!file.startsWith(`${candidate.dir}/`)) continue
    if (found === undefined || candidate.dir.length > found.dir.length) found = candidate
  }
  return found
}

/** 当前分支从主分支分叉的那个提交 */
async function findBase(root: string): Promise<string> {
  // 先确认在 git 仓库里、已经有提交：后面的命令失败时就都是「找不到主分支」
  try {
    await git(root, ['rev-parse', '--verify', '--quiet', 'HEAD'])
  } catch (error) {
    throw cliError(
      'AFFECTED_NOT_GIT',
      `在有提交的 git 仓库里才能算出这次改动了什么：${root} 不是 git 仓库、还没有提交，或者没有安装 git。改成检查全部（不只查改动的部分）。\n${errorMessage(error)}`,
      { cause: error },
    )
  }
  const main = await findMain(root)
  try {
    const base = await git(root, ['merge-base', 'HEAD', main])
    return base.trim()
  } catch (error) {
    // 完整的仓库里没有共同的提交，是当前分支本来就另起了历史：取多少都没用，git 也会拒绝 --unshallow
    const fix = (await isShallow(root))
      ? '运行 git fetch --unshallow 取回完整的历史'
      : '改成检查全部（不只查改动的部分）'
    throw cliError(
      'AFFECTED_NO_BASE',
      `${fix}：当前分支和主分支 ${main} 没有共同的提交，算不出这次改动了什么。\n${errorMessage(error)}`,
      { cause: error },
    )
  }
}

async function findMain(root: string): Promise<string> {
  const remoteDefault = await tryGit(root, [
    'symbolic-ref',
    '--quiet',
    '--short',
    'refs/remotes/origin/HEAD',
  ])
  // origin/HEAD 不会自己更新：远端的主分支改过名的话，它还指着已经删掉的那个，所以和别的一样先看在不在
  const candidates = [
    ...(remoteDefault === undefined ? [] : [remoteDefault.trim()]),
    ...MAIN_BRANCHES,
  ]
  for (const reference of candidates) {
    // 一个一个试，找到就停

    if ((await tryGit(root, ['rev-parse', '--verify', '--quiet', reference])) !== undefined) {
      return reference
    }
  }
  const reason = '仓库里找不到主分支（origin/HEAD、main、master 都没有），算不出这次改动了什么'
  if ((await tryGit(root, ['remote', 'get-url', 'origin'])) === undefined) {
    throw cliError(
      'AFFECTED_NO_BASE',
      `把主分支改名为 main（git branch -m <现在的名字> main），或者改成检查全部（不只查改动的部分）：${reason}，也没有名为 origin 的远端。`,
    )
  }
  // 多半是 CI：只拉了当前这一个提交。写明取到哪个引用，不依赖这个克隆配置的 fetch 范围
  const unshallow = (await isShallow(root)) ? '--unshallow ' : ''
  throw cliError(
    'AFFECTED_NO_BASE',
    `运行 git fetch ${unshallow}origin main:refs/remotes/origin/main && git remote set-head origin main 取回主分支（不叫 main 时换成它的名字；GitHub Actions 的 checkout 写上 fetch-depth: 0 也行）：${reason}。`,
  )
}

/** 浅克隆：只有最近的几个提交 */
async function isShallow(root: string): Promise<boolean> {
  const output = await tryGit(root, ['rev-parse', '--is-shallow-repository'])
  return output?.trim() === 'true'
}

async function git(root: string, parameters: string[]): Promise<string> {
  // core.quotePath=false：路径含中文时按原样输出
  const { stdout } = await execute('git', ['-c', 'core.quotePath=false', ...parameters], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  return stdout
}

async function tryGit(root: string, parameters: string[]): Promise<string | undefined> {
  try {
    return await git(root, parameters)
  } catch {
    return undefined
  }
}

function splitNul(output: string): string[] {
  return output
    .split('\0')
    .filter((file) => file !== '')
    .map((file) => file.split(path.sep).join('/'))
}

/** 按码点比较：结果不随机器的语言环境变 */
function compareStrings(left: string, right: string): number {
  if (left === right) return 0
  return left < right ? -1 : 1
}
