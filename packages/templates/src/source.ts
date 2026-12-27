/**
 * 拿到模板仓库的文件：git 地址用 git 拉取（复用本机已有的 SSH key / 凭据，私有仓库不用另配 token），
 * 本地目录且没指定 ref 时直接读工作区（调试模板时不用先提交）。
 * 读工作区时跳过 .gitignore 忽略的文件（.env.local、dist/ 等），和按 git 拉取的结果一致，也不会带出本地的密钥。
 */

import path from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { rmSync, statSync, existsSync, mkdtempSync } from 'node:fs'

import { TemplateError } from './errors.ts'
import { runGitOrThrow, isInsideWorkTree } from './git.ts'

/** 默认的模板仓库。用 https：公开仓库不用登录就能拉，没配 SSH key 的机器和 CI 也能用 */
export const DEFAULT_SOURCE = 'https://github.com/yue1123/ruleo-templates.git'

/** 默认拉取的分支：模板仓库合并到 main 后立即生效 */
export const DEFAULT_REF = 'main'

/**
 * 拉到的是哪一份，给生成的项目记下（见 provenance.ts）。本机的路径记成绝对路径：写在项目的配置文件里看得见，
 * 给别人用之前可以改。地址里带着密码时不记，也不记 ref：否则 ref 会被套到默认仓库上
 */
export interface SourceOrigin {
  source?: string
  ref?: string
  /** 按 git 拉取时拉到的 commit；读工作区时没有 */
  commit?: string
}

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
  origin: SourceOrigin
  /** 删除拉取时建的临时目录（读的是本地工作区时什么也不做） */
  cleanup: () => void
}

/** 一处写下的模板仓库地址和 ref（命令行、ruleo.config.ts 的 generate 和 template） */
export interface SourceSetting {
  source?: string | undefined
  ref?: string | undefined
}

export interface ChosenSource {
  /** undefined：项目记下了模板，却没有记下仓库地址，别处也没写 */
  source: string | undefined
  ref: string | undefined
  /** 本地目录的相对路径按它解析：命令行上的相对 cwd，其余的相对仓库根目录 */
  base: string
}

/**
 * 从哪个模板仓库拉取，create、generate、upgrade-template 共用：命令行上写的，其次配置里的 generate，
 * 再其次创建项目时记下的 template（create 没有），最后是默认的模板仓库。每一处的 ref 只配它自己的地址：临时换了地址时，别处的 ref 都不用；
 * 配置里只写了 ref 时，它配的是默认的模板仓库。
 *
 * 项目记下了模板、没记下地址时不用默认的：创建时地址里带着密码就不会写进来，项目来自别的仓库，
 * 换成默认的会悄悄拉错模板
 */
export function chooseSource(
  given: SourceSetting,
  {
    configured,
    recorded,
    cwd,
    root,
  }: {
    configured?: SourceSetting | undefined
    recorded?: SourceSetting | undefined
    cwd: string
    root: string
  },
): ChosenSource {
  if (given.source !== undefined) return { source: given.source, ref: given.ref, base: cwd }
  if (configured?.source !== undefined) {
    return { source: configured.source, ref: given.ref ?? configured.ref, base: root }
  }
  if (recorded?.source !== undefined) {
    return { source: recorded.source, ref: given.ref ?? recorded.ref, base: root }
  }
  return {
    source: recorded === undefined ? DEFAULT_SOURCE : undefined,
    ref: given.ref ?? configured?.ref,
    base: root,
  }
}

export interface FetchOptions {
  /** 中断时 git 一起停，临时目录照样删掉 */
  signal?: AbortSignal
  /** 本地目录的相对路径按它解析：不用进程的 cwd，库里的路径都按调用方给的解析 */
  cwd: string
}

/** `ref` 为 undefined 时：本地目录读工作区，git 地址拉 DEFAULT_REF */
export async function fetchSource(
  source: string,
  reference: string | undefined,
  { signal, cwd }: FetchOptions,
): Promise<FetchedSource> {
  const localDirectory = path.resolve(cwd, source)
  // 本机上有这个路径：目录是仓库，文件是 git bundle 这类 git 能直接拉的文件
  const isOnDisk = existsSync(localDirectory)
  const isLocal = isOnDisk && statSync(localDirectory).isDirectory()
  if (isLocal && reference === undefined) {
    const files = await listWorkingTreeFiles(localDirectory, signal)
    return {
      directory: localDirectory,
      files,
      description:
        files === undefined
          ? `${localDirectory}（工作区，包括未提交的改动）`
          : `${localDirectory}（工作区，包括未提交的改动，不含 .gitignore 忽略的文件）`,
      origin: { source: localDirectory },
      cleanup: () => {},
    }
  }
  // 交给 git 的话，报错说的是「能否访问这个仓库」，看不出是目录写错了
  if (!isOnDisk && isLocalPath(source)) {
    const resolved = source === localDirectory ? '' : `（写的是 ${source}，相对 ${cwd}）`
    throw new TemplateError(
      `检查模板仓库的本地目录写对了没有：找不到 ${localDirectory}${resolved}。`,
    )
  }
  // 本地仓库也走 file:// 协议，--depth 才生效，行为和远端仓库一致；本机的文件给绝对路径：git 在临时目录里运行
  const url = isLocal ? pathToFileURL(localDirectory).href : isOnDisk ? localDirectory : source
  const resolvedReference = reference ?? DEFAULT_REF
  const directory = mkdtempSync(path.join(tmpdir(), 'create-ruleo-'))
  const cleanup = (): void => rmSync(directory, { recursive: true, force: true })
  // 本地目录给出绝对路径：相对路径是按 cwd 解析的，换个目录看就对不上了
  const shown = isOnDisk ? localDirectory : withoutCredentials(source)
  const failure = `拉取模板仓库 ${shown} 的 ${resolvedReference} 失败，检查地址和 --ref 是否正确、本机能否访问这个仓库（如 git ls-remote ${shown}）。`
  const git = (gitArguments: string[]): Promise<string> =>
    runGitOrThrow(gitArguments, { cwd: directory, signal }, failure)
  try {
    // init + fetch 而不是 clone --branch：这样 ref 可以是分支、tag，也可以是 commit
    await git(['init', '--quiet'])
    // -- 之后的才是地址和 ref：以 - 开头的值不会被当成 git 的选项
    await git(['fetch', '--quiet', '--depth', '1', '--', url, resolvedReference])
    await git(['-c', 'advice.detachedHead=false', 'checkout', '--quiet', 'FETCH_HEAD'])
    const head = await git(['rev-parse', 'HEAD'])
    const commit = head.trim()
    // 带着密码的地址不记：原样记会把密码提交进项目。shown 是去掉密码的，本机的路径在里面已经是绝对路径
    const isRecordable = isOnDisk || shown === source
    const origin = isRecordable ? { source: shown, ref: resolvedReference, commit } : { commit }
    return { directory, description: `${shown}#${resolvedReference}`, origin, cleanup }
  } catch (error) {
    cleanup()
    throw error
  }
}

/** 写法就是本机的路径：绝对路径，或 `./`、`../` 开头。`ruleo-templates` 这样的分不清是目录还是别的，仍然交给 git */
function isLocalPath(source: string): boolean {
  return path.isAbsolute(source) || /^\.{1,2}(?:[/\\]|$)/u.test(source)
}

/**
 * 地址里可能带着密码或 token（`https://用户:token@host/…`、`https://token@host/…`）：输出和报错会进 CI 日志，
 * 换成 `***`。`ssh://git@host` 的用户名不是密钥，留着
 */
export function withoutCredentials(address: string): string {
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
