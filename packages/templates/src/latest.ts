/**
 * 模板仓库有没有更新：只问远端某个 ref 现在在哪个提交（git ls-remote），不下载内容，一次往返就够。
 * 顺带取回 tag：提交上有 tag 时用它当版本名，比提交号好认。
 */

import { existsSync } from 'node:fs'

import { runGitOrThrow } from './git.ts'
import { TemplateError } from './errors.ts'
import { DEFAULT_REF, withoutCredentials } from './source.ts'

export interface SourceVersion {
  commit: string
  /** 给人看的版本：提交上有 tag 时是 tag，否则是提交号的前 7 位 */
  name: string
}

export interface SourceStatus {
  from: SourceVersion
  /** 现在最新的；和 `from` 是同一个提交时没有更新 */
  to: SourceVersion
  /** 两个版本之间改了什么的网页；没有更新、认不出是哪个平台时没有 */
  compareUrl?: string
}

export interface CheckOptions {
  /** 项目现在对应的提交 */
  from: string
  /** 分支或 tag，默认 DEFAULT_REF。写的是提交号时就是固定在那里，不会有更新 */
  ref?: string | undefined
  cwd: string
  signal?: AbortSignal
  /** 没有人能回答（后台、agent、CI）：要密码时直接失败，不弹出窗口 */
  isUnattended?: boolean
}

const COMMIT = /^[\da-f]{7,64}$/iu

/** `source` 是 git 地址或本机的绝对路径 */
export async function checkSource(
  source: string,
  { from, ref: reference = DEFAULT_REF, cwd, signal, isUnattended = false }: CheckOptions,
): Promise<SourceStatus> {
  const shown = withoutCredentials(source)
  const output = await runGitOrThrow(
    // -- 之后的才是地址和 ref：以 - 开头的值不会被当成 git 的选项
    ['ls-remote', '--', source, reference, 'refs/tags/*'],
    {
      cwd,
      signal,
      ...(isUnattended && {
        env: {
          GIT_TERMINAL_PROMPT: '0',
          GIT_ASKPASS: 'true',
          SSH_ASKPASS_REQUIRE: 'never',
          GCM_INTERACTIVE: 'never',
        },
      }),
    },
    `查询模板仓库 ${shown} 的 ${reference} 失败，检查地址是否正确、本机能否访问这个仓库（如 git ls-remote ${shown}）。`,
  )
  const references = parseReferences(output)
  const commit =
    resolveReference(references, reference) ?? (COMMIT.test(reference) ? from : undefined)
  if (commit === undefined) {
    throw new TemplateError(`检查 ref 写对了没有：模板仓库 ${shown} 里没有 ${reference}。`)
  }
  // 手写的 --from 可能是缩短的提交号
  const isLatest = commit.startsWith(from)
  const status = {
    from: versionOf(references, isLatest ? commit : from),
    to: versionOf(references, commit),
  }
  const compareUrl = isLatest ? undefined : compareUrlOf(source, status.from.name, status.to.name)
  return { ...status, ...(compareUrl !== undefined && { compareUrl }) }
}

/** ref 的全名 → 提交。带注释的 tag 有两行，`^{}` 那行才是它指向的提交 */
function parseReferences(output: string): Map<string, string> {
  const references = new Map<string, string>()
  for (const line of output.split('\n')) {
    const [commit, name] = line.split('\t', 2)
    if (commit === undefined || name === undefined) continue
    if (name.endsWith('^{}')) references.set(name.slice(0, -3), commit)
    else if (!references.has(name)) references.set(name, commit)
  }
  return references
}

/** ls-remote 按结尾匹配，`main` 也会列出 `refs/heads/feature/main`：照 git fetch 的顺序认出要的那个 */
function resolveReference(references: Map<string, string>, written: string): string | undefined {
  return [written, `refs/${written}`, `refs/tags/${written}`, `refs/heads/${written}`]
    .map((name) => references.get(name))
    .find((commit) => commit !== undefined)
}

/** 一个提交上有几个 tag 时用最后一个：远端按名字排，`v1`、`v1.2.0` 里后面的更具体 */
function versionOf(references: Map<string, string>, commit: string): SourceVersion {
  const tag = [...references].findLast(
    ([name, target]) => name.startsWith('refs/tags/') && target === commit,
  )?.[0]
  return { commit, name: tag?.slice('refs/tags/'.length) ?? commit.slice(0, 7) }
}

/** 域名里有 gitlab 就是 GitLab，有 github 就是 GitHub（自建的也认）；Gitee、Codeberg 的写法和 GitHub 一样 */
const COMPARE_PATHS: [host: RegExp, path: string][] = [
  [/gitlab/iu, '/-/compare/'],
  [/github|^gitee\.com$|^codeberg\.org$/iu, '/compare/'],
]

/** 认不出是哪个平台时 undefined：不猜，免得给一个打不开的链接 */
export function compareUrlOf(source: string, from: string, to: string): string | undefined {
  if (existsSync(source)) return undefined
  // https://用户:token@host/组/仓库.git、ssh://git@host:22/组/仓库.git、git@host:组/仓库.git
  const match =
    /^(?<scheme>[a-z+]+):\/\/(?:[^@/]+@)?(?<host>[^:/]+)(?<port>:\d+)?\/(?<path>.+)$/iu.exec(
      source,
    ) ?? /^(?:[^@/]+@)(?<host>[^:/]+):(?<path>[^/].*)$/u.exec(source)
  const { scheme, host, port = '', path } = match?.groups ?? {}
  if (host === undefined || path === undefined) return undefined
  const compare = COMPARE_PATHS.find(([pattern]) => pattern.test(host))?.[1]
  if (compare === undefined) return undefined
  // ssh 的端口不是网页的端口
  const isWeb = scheme !== undefined && /^https?$/iu.test(scheme)
  const origin = `${isWeb ? scheme : 'https'}://${host}${isWeb ? port : ''}`
  const project = path.replace(/\/+$/u, '').replace(/\.git$/u, '')
  return `${origin}/${project}${compare}${encodeURIComponent(from)}...${encodeURIComponent(to)}`
}
