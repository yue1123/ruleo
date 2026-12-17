/**
 * 拿到模板仓库的文件：git 地址用 git 拉取（复用本机已有的 SSH key / 凭据，私有仓库不用另配 token），
 * 本地目录且没指定 ref 时直接读工作区（调试模板时不用先提交）。
 * 读工作区时跳过 .gitignore 忽略的文件（.env.local、dist/ 等），和按 git 拉取的结果一致，也不会带出本地的密钥。
 */

import path from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { rmSync, statSync, existsSync, mkdtempSync } from 'node:fs'

import { runGitOrThrow, isInsideWorkTree } from './git.ts'

/** 模板仓库的默认地址。仓库地址确定后填在这里；在那之前用 --source 指定 */
export const DEFAULT_SOURCE: string | undefined = undefined

/** 默认拉取的分支：模板仓库合并到 main 后立即生效 */
export const DEFAULT_REF = 'main'

export interface FetchedSource {
  /** 模板仓库的根目录 */
  directory: string
  /**
   * 只读这些文件（相对根目录，用 / 分隔）：读本地 git 仓库的工作区时，是没被 .gitignore 忽略的文件。
   * undefined 时读目录下的所有文件（拉取下来的只有提交过的文件；本地目录不是 git 仓库时没法按 .gitignore 筛）
   */
  files?: ReadonlySet<string>
  /** 说明拉取的是哪里、哪个版本，给人看 */
  description: string
  /** 删除拉取时建的临时目录（读的是本地工作区时什么也不做） */
  cleanup: () => void
}

/** `ref` 为 undefined 时：本地目录读工作区，git 地址拉 DEFAULT_REF。`signal` 中断时 git 一起停，临时目录照样删掉 */
export async function fetchSource(
  source: string,
  reference: string | undefined,
  { signal }: { signal?: AbortSignal } = {},
): Promise<FetchedSource> {
  const localDirectory = path.resolve(source)
  const isLocal = existsSync(localDirectory) && statSync(localDirectory).isDirectory()
  if (isLocal && reference === undefined) {
    const files = await listWorkingTreeFiles(localDirectory, signal)
    return {
      directory: localDirectory,
      files,
      description:
        files === undefined
          ? `${source}（工作区，包括未提交的改动）`
          : `${source}（工作区，包括未提交的改动，不含 .gitignore 忽略的文件）`,
      cleanup: () => {},
    }
  }
  // 本地仓库也走 file:// 协议，--depth 才生效，行为和远端仓库一致
  const url = isLocal ? pathToFileURL(localDirectory).href : source
  const resolvedReference = reference ?? DEFAULT_REF
  const directory = mkdtempSync(path.join(tmpdir(), 'create-ruleo-'))
  const cleanup = (): void => rmSync(directory, { recursive: true, force: true })
  const shown = withoutCredentials(source)
  const failure = `拉取模板仓库 ${shown} 的 ${resolvedReference} 失败，检查地址和 --ref 是否正确、本机能否访问这个仓库（如 git ls-remote ${shown}）。`
  const git = (gitArguments: string[]): Promise<string> =>
    runGitOrThrow(gitArguments, { cwd: directory, signal }, failure)
  try {
    // init + fetch 而不是 clone --branch：这样 ref 可以是分支、tag，也可以是 commit
    await git(['init', '--quiet'])
    // -- 之后的才是地址和 ref：以 - 开头的值不会被当成 git 的选项
    await git(['fetch', '--quiet', '--depth', '1', '--', url, resolvedReference])
    await git(['-c', 'advice.detachedHead=false', 'checkout', '--quiet', 'FETCH_HEAD'])
  } catch (error) {
    cleanup()
    throw error
  }
  return { directory, description: `${shown}#${resolvedReference}`, cleanup }
}

/**
 * 地址里可能带着密码或 token（`https://用户:token@host/…`、`https://token@host/…`）：输出和报错会进 CI 日志，
 * 换成 `***`。`ssh://git@host` 的用户名不是密钥，留着
 */
function withoutCredentials(address: string): string {
  return address
    .replace(/^(https?:\/\/)[^/]+@/iu, '$1***@')
    .replace(/^([a-z][a-z\d+.-]*:\/\/[^:/@]+):[^/]+@/iu, '$1:***@')
}

/**
 * 目录在 git 仓库里时，列出工作区里提交过的和没被 .gitignore 忽略的新文件（git ls-files -co --exclude-standard）；
 * 不在 git 仓库里时返回 undefined
 */
async function listWorkingTreeFiles(
  directory: string,
  signal: AbortSignal | undefined,
): Promise<Set<string> | undefined> {
  if (!(await isInsideWorkTree(directory, signal))) return undefined
  // 路径相对 cwd（即 --source 指向的目录）；-z 不转义中文等特殊字符
  const listed = await runGitOrThrow(
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    { cwd: directory, signal },
    `列出 ${directory} 里的文件失败，在这个目录里运行 git status 看看仓库是否正常。`,
  )
  return new Set(listed.split('\0').filter((file) => file !== ''))
}
