/**
 * 用到的 git 操作：克隆、刷新团队仓库，以及项目的 `.git/info/exclude` 里 ruleo 的那一段
 * （workspace 范围下 ruleo 写进项目的文件不该出现在 git status 里，照 teamai 的 git-exclude.ts）。
 */

import path from 'node:path'
import { promisify } from 'node:util'
import { mkdir } from 'node:fs/promises'
import { execFile } from 'node:child_process'

import type { Context } from '../../index.ts'

import { aiHome } from './state.ts'
import { redact } from './redact.ts'
import { editBlock } from './blocks.ts'
import { tryReadText, writeFileSafely } from './files.ts'
import { UsageError, ruleoCommand, unreachableHint } from '../../index.ts'

const execute = promisify(execFile)

/** 运行 git 要用到上下文里的哪些 */
export type GitContext = Pick<Context, 'env' | 'signal'>

/** 输出去掉首尾空白；要原样的用 gitBytes */
export async function git(cwd: string, parameters: string[], context: GitContext): Promise<string> {
  const output = await gitBytes(cwd, parameters, context)
  return output.toString('utf8').trim()
}

export async function gitBytes(
  cwd: string,
  parameters: string[],
  context: GitContext,
): Promise<Buffer> {
  try {
    const { stdout } = await execute('git', parameters, {
      cwd,
      encoding: 'buffer',
      signal: context.signal,
      env: environmentFor(cwd, context.env),
      maxBuffer: 16 * 1024 * 1024,
    })
    return stdout
  } catch (error) {
    throw redactError(error)
  }
}

/**
 * 指定「用哪个仓库」的环境变量：在 git 的 hook、`git rebase --exec` 里运行时是设着的，指向使用者正在操作的项目。
 * 不去掉的话，对团队仓库克隆的 `reset --hard` 会打到那个项目上。`git rev-parse --local-env-vars` 列出的就是这些，
 * 除了 GIT_CONFIG*：它们不指向仓库，CI 和开发容器用它给出凭据
 */
const REPOSITORY_VARIABLES = new Set([
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_COMMON_DIR',
  'GIT_DIR',
  'GIT_GRAFT_FILE',
  'GIT_IMPLICIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_INTERNAL_SUPER_PREFIX',
  'GIT_NAMESPACE',
  'GIT_NO_REPLACE_OBJECTS',
  'GIT_OBJECT_DIRECTORY',
  'GIT_PREFIX',
  'GIT_REPLACE_REF_BASE',
  'GIT_SHALLOW_FILE',
  'GIT_WORK_TREE',
])

function environmentFor(cwd: string, environment: GitContext['env']): GitContext['env'] {
  const inherited = Object.entries(environment).filter(([name]) => !REPOSITORY_VARIABLES.has(name))
  const isOwn = cwd.startsWith(aiHome() + path.sep)
  return {
    ...Object.fromEntries(inherited),
    // 拉不下来就报错，不在 agent 和 CI 里停下来等人输密码
    GIT_TERMINAL_PROMPT: '0',
    // 文件名里的 `[`、`*`、开头的 `:` 就是它自己，不当成匹配
    GIT_LITERAL_PATHSPECS: '1',
    // 克隆坏了（没有 .git）时不往上找：家目录可能是放 dotfiles 的 git 仓库，会 reset 到它
    ...(isOwn && { GIT_CEILING_DIRECTORIES: path.dirname(cwd) }),
  }
}

/** execFile 的报错里有整条命令，git 的输出里也可能有团队仓库的地址 */
function redactError(error: unknown): unknown {
  if (!(error instanceof Error)) return error
  const failed = error as Error & { cmd?: string; stderr?: Buffer }
  failed.message = redact(failed.message)
  if (failed.stack !== undefined) failed.stack = redact(failed.stack)
  if (failed.cmd !== undefined) failed.cmd = redact(failed.cmd)
  if (Buffer.isBuffer(failed.stderr)) {
    failed.stderr = Buffer.from(redact(failed.stderr.toString('utf8')))
  }
  return failed
}

/**
 * git 失败就是「没有」的查询：失败时 undefined。被中断的不算失败，照样抛出去：
 * 不然会把「没有查完」当成「没有」，照着错的结果往下写
 */
export async function attempt<Value>(
  running: Promise<Value>,
  { signal }: Pick<GitContext, 'signal'>,
): Promise<Value | undefined> {
  try {
    return await running
  } catch {
    signal.throwIfAborted()
    return undefined
  }
}

export function failure(error: unknown): string {
  const { stderr, message } = error as { stderr?: Buffer; message: string }
  const detail = stderr?.toString('utf8').trim() ?? ''
  return detail === '' ? message : detail
}

export async function cloneTeamRepository(
  repository: string,
  target: string,
  context: GitContext,
): Promise<void> {
  await mkdir(path.dirname(target), { recursive: true })
  try {
    await git(path.dirname(target), ['clone', '--quiet', '--', repository, target], context)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw gitMissing(error)
    const detail = failure(error)
    const failed = `git clone ${redact(repository)} 失败了（${detail}）。`
    // 连不上时查地址和权限没有用：先把网络、VPN 连上
    const hint = unreachableHint(detail, { target: '团队仓库' })
    throw new UsageError(
      hint === undefined ? `检查团队仓库的地址和访问权限后重试：${failed}` : `${hint}\n${failed}`,
      { code: 'AI_CLONE_FAILED', cause: error },
    )
  }
}

/** 固定在团队仓库的哪个版本 */
export interface Pin {
  /** 使用者写的：分支名、tag 名、提交号，或 refs/heads/…、refs/tags/… */
  ref: string
  kind: 'branch' | 'commit' | 'tag'
  /** tag 和提交固定下来时指向的提交；分支跟着新提交走，没有这一项 */
  commit?: string
}

/** 拉下远端的全部分支和 tag，远端没有了的一起清掉；失败时返回原因 */
export function fetchAll(directory: string, context: GitContext): Promise<string | undefined> {
  // tag 也写成 refspec：只写 --tags 的话，--prune 不清掉远端已经删了的 tag
  const references = ['+refs/heads/*:refs/remotes/origin/*', '+refs/tags/*:refs/tags/*']
  return fetchFrom(directory, ['--prune', 'origin', ...references], context)
}

/** git fetch；失败时返回原因，没装 git 时报错 */
async function fetchFrom(
  directory: string,
  parameters: string[],
  context: GitContext,
): Promise<string | undefined> {
  try {
    await git(directory, ['fetch', '--quiet', ...parameters], context)
    return undefined
  } catch (error) {
    context.signal.throwIfAborted()
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw gitMissing(error)
    return failure(error)
  }
}

/** 一个 git 对象名对应的提交；没有时 undefined */
export function commitOf(
  directory: string,
  name: string,
  context: GitContext,
): Promise<string | undefined> {
  // eslint-disable-next-line unicorn/no-incorrect-template-string-interpolation -- ^{commit} 是 git 的写法：tag 换成它指向的提交
  const parameters = ['rev-parse', '--verify', '--quiet', '--end-of-options', `${name}^{commit}`]
  return attempt(git(directory, parameters, context), context)
}

/** 名字能不能当分支、tag 名：`main~1`、`--all` 这样带运算符的、像参数的都不行 */
async function isReferenceName(
  directory: string,
  name: string,
  context: GitContext,
): Promise<boolean> {
  // origin/HEAD 是远端默认分支的别名，不是分支
  if (name === 'HEAD') return false
  const parameters = ['check-ref-format', `refs/heads/${name}`]
  return (await attempt(git(directory, parameters, context), context)) !== undefined
}

/** 使用者写的版本是哪一种、指向哪个提交（已经拉下来的里面找）；没有时 undefined */
async function resolveReference(
  directory: string,
  reference: string,
  context: GitContext,
): Promise<(Pin & { commit: string }) | undefined> {
  const [, prefix, name = reference] = /^refs\/(heads|tags)\/(.+)$/u.exec(reference) ?? []
  if (await isReferenceName(directory, name, context)) {
    const branch =
      prefix === 'tags'
        ? undefined
        : await commitOf(directory, `refs/remotes/origin/${name}`, context)
    const tag =
      prefix === 'heads' ? undefined : await commitOf(directory, `refs/tags/${name}`, context)
    if (branch !== undefined && tag !== undefined) {
      throw new UsageError(
        `写清楚是哪一个：refs/heads/${name} 或 refs/tags/${name}。团队仓库里有同名的分支和 tag。`,
        { code: 'AI_REF_AMBIGUOUS' },
      )
    }
    if (branch !== undefined) return { ref: reference, kind: 'branch', commit: branch }
    if (tag !== undefined) return { ref: reference, kind: 'tag', commit: tag }
  }
  if (!/^[\da-f]{7,64}$/iu.test(reference)) return undefined
  const commit = await commitOf(directory, reference, context)
  if (commit === undefined) return undefined
  // 克隆里还留着、远端已经没有的提交不算：别人那里找不到它
  const holders = ['for-each-ref', '--contains', commit, 'refs/remotes/origin', 'refs/tags']
  return (await git(directory, holders, context)) === ''
    ? undefined
    : { ref: reference, kind: 'commit', commit }
}

export function referenceNotFound(reference: string): UsageError {
  return new UsageError(
    `换成团队仓库里有的分支、tag 或提交号（至少 7 位）：找不到 ${reference}，原来的内容没有动。`,
    { code: 'AI_REF_NOT_FOUND' },
  )
}

/**
 * 把克隆的文件换成 `commit` 的样子，多出来的也清掉。做不到时报错、不往下走：
 * 只换了一半的内容里缺着文件，拿去同步会把已经写进各工具的当成团队删掉了。
 */
async function reset(directory: string, commit: string, context: GitContext): Promise<void> {
  try {
    await git(directory, ['reset', '--hard', '--quiet', commit], context)
    await git(directory, ['clean', '-ffdx', '--quiet'], context)
  } catch (error) {
    context.signal.throwIfAborted()
    throw new UsageError(
      `按 git 的提示处理好后重试：团队仓库的克隆换不到要用的版本，各工具里的内容没有动（${failure(error)}）。`,
      { code: 'AI_TEAM_REPO_BROKEN', cause: error },
    )
  }
}

/**
 * 把克隆切到 `ref`，返回要记下来的固定信息；找不到、拉不下来都报错。
 * `check` 检查那个版本的内容，没通过时切回原来的版本。
 */
export async function pinTeamRepository(
  directory: string,
  reference: string,
  check: () => Promise<unknown>,
  context: GitContext,
): Promise<Pin> {
  const problem = await fetchAll(directory, context)
  if (problem !== undefined) throw fetchFailed(problem)
  const found = await resolveReference(directory, reference, context)
  if (found === undefined) throw referenceNotFound(reference)
  const before = await git(directory, ['rev-parse', 'HEAD'], context)
  await reset(directory, found.commit, context)
  try {
    await check()
  } catch (error) {
    await reset(directory, before, context)
    throw error
  }
  return found.kind === 'branch' ? { ref: reference, kind: found.kind } : found
}

interface Refreshed {
  /** 要告诉使用者的 */
  warnings: string[]
  /** 远端拉下来了；拉不下来时用的是本地有的 */
  isFetched: boolean
}

/**
 * 把克隆更新到该用的版本：没固定时是远端默认分支的最新提交，固定了分支时是它的最新提交，
 * 固定了 tag、提交时一直是固定那时的提交。拉不下来时用本地有的，固定的分支、tag 在远端没有了时报错。
 */
export async function refreshTeamRepository(
  directory: string,
  pin: Pin | undefined,
  context: GitContext,
): Promise<Refreshed> {
  if (pin === undefined) return refreshDefault(directory, context)
  const warnings: string[] = []
  const problem = await fetchAll(directory, context)
  if (problem !== undefined) warnings.push(fetchWarning(problem))
  const found = await resolveReference(directory, pin.ref, context)
  if (found === undefined) throw referenceNotFound(pin.ref)
  if (pin.commit !== undefined && found.commit !== pin.commit) {
    warnings.push(
      `要用新的就重新运行 ${ruleoCommand()} ai pin ${pin.ref}：${pin.ref} 指向了别的提交，现在还用固定时的 ${pin.commit.slice(0, 7)}。`,
    )
  }
  await reset(directory, pin.commit ?? found.commit, context)
  return { warnings, isFetched: problem === undefined }
}

async function refreshDefault(directory: string, context: GitContext): Promise<Refreshed> {
  const problem = await fetchFrom(directory, ['origin', 'HEAD'], context)
  if (problem !== undefined) {
    // 用上次的版本；上次要是换到一半被杀掉，先补全。空仓库还没有提交，没有东西可换
    const local = await commitOf(directory, 'HEAD', context)
    if (local !== undefined) await reset(directory, local, context)
    return { warnings: [fetchWarning(problem)], isFetched: false }
  }
  await reset(directory, 'FETCH_HEAD', context)
  return { warnings: [], isFetched: true }
}

export function fetchFailed(problem: string): UsageError {
  const hint = unreachableHint(problem, { target: '团队仓库' })
  const message =
    hint === undefined
      ? `检查网络和团队仓库的地址后重试：拉取失败了（${problem}）。`
      : `${hint}\n拉取团队仓库失败了（${problem}）。`
  return new UsageError(message, { code: 'AI_FETCH_FAILED' })
}

/** 拉不下来时照样往下做，只提醒；连不上的，下一行说怎么办 */
function fetchWarning(problem: string): string {
  const hint = unreachableHint(problem, { target: '团队仓库' })
  const warning = `拉取团队仓库失败，用的是上次拉下来的版本：${problem}`
  return hint === undefined ? warning : `${warning}\n${hint}`
}

/** 解除固定：克隆回到远端的默认分支；拉不下来时用本地记着的那个位置 */
export async function unpinTeamRepository(
  directory: string,
  context: GitContext,
): Promise<Refreshed> {
  const local = await commitOf(directory, 'refs/remotes/origin/HEAD', context)
  if (local !== undefined) await reset(directory, local, context)
  return refreshDefault(directory, context)
}

/** 现在的提交（短的）；空仓库还没有提交，是 undefined */
export function revisionOf(directory: string, context: GitContext): Promise<string | undefined> {
  return attempt(git(directory, ['rev-parse', '--short', 'HEAD'], context), context)
}

function gitMissing(error: unknown): UsageError {
  return new UsageError('先安装 git：团队仓库用 git 拉取。', {
    code: 'AI_GIT_NOT_FOUND',
    cause: error,
  })
}

/** 两个目录或文件的差别（git diff 的格式）；一样时是空的 */
export async function compareFiles(
  before: string,
  after: string,
  context: GitContext,
): Promise<string> {
  const parameters = ['diff', '--no-index', '--no-color', '--no-ext-diff', '--no-textconv']
  try {
    // 不在团队仓库里运行：它的 .gitattributes 可以把脚本说成二进制，差别就看不到了
    return await git(aiHome(), [...parameters, '--', before, after], context)
  } catch (error) {
    // 有差别时退出码是 1，结果照样在 stdout 里
    const { code, stdout } = error as { code?: unknown; stdout?: Buffer }
    if (code === 1 && stdout !== undefined) return stdout.toString('utf8').trim()
    throw error
  }
}

/** 主检出：几个 worktree 共用的那个仓库目录 */
export interface MainCheckout {
  root: string
  /** 项目在仓库的哪个子目录里（`web/`），就在根目录时是空的 */
  prefix: string
}

/** 项目所在仓库的主检出；不是 git 仓库时 undefined。裸仓库、子模块没有主检出，用它自己的根目录 */
export async function mainCheckoutOf(
  root: string,
  context: GitContext,
): Promise<MainCheckout | undefined> {
  const fields = ['--git-common-dir', '--show-toplevel', '--show-prefix']
  const parameters = ['rev-parse', '--path-format=absolute', ...fields]
  const output = await attempt(git(root, parameters, context), context)
  if (output === undefined) return undefined
  const [common = '', top = '', prefix = ''] = output.split('\n', 3)
  return { root: path.basename(common) === '.git' ? path.dirname(common) : top, prefix }
}

/** 文件有没有提交进 git（或者已经暂存）；目录还不存在时也是没有 */
export async function isTracked(file: string, context: GitContext): Promise<boolean> {
  const parameters = ['ls-files', '--error-unmatch', '--', path.basename(file)]
  return (await attempt(git(path.dirname(file), parameters, context), context)) !== undefined
}

/** 项目的 `.git/info/exclude` */
export interface ExcludeFile {
  file: string
  /** 项目在仓库的哪个子目录里（`web/`），就在根目录时是空的：exclude 里的路径从仓库根目录算 */
  prefix: string
}

/** 不是 git 仓库时 undefined。worktree 里是主仓库的那一份：几个 worktree 共用一个文件 */
export async function excludeFileOf(
  root: string,
  context: GitContext,
): Promise<ExcludeFile | undefined> {
  const parameters = ['rev-parse', '--git-path', 'info/exclude', '--show-prefix']
  const output = await attempt(git(root, parameters, context), context)
  if (output === undefined) return undefined
  const [file = '', prefix = ''] = output.split('\n', 2)
  return { file: path.resolve(root, file), prefix }
}

/** 路径写成 gitignore 的一行：从仓库根目录算，特殊字符前面加反斜杠，只匹配这一个文件 */
function excludePattern(file: string): string {
  const escaped = file.replaceAll(/[*?[\\]/gu, String.raw`\$&`)
  // 行尾的空格不加反斜杠会被 git 忽略
  return `/${escaped.replace(/ +$/u, (spaces) => String.raw`\ `.repeat(spaces.length))}`
}

export function excludeMarkers(id: string): { start: string; end: string } {
  return { start: `# [ruleo:ai:start ${id}]`, end: `# [ruleo:ai:end ${id}]` }
}

/**
 * 把 ruleo 写进项目的文件（相对仓库根目录，`/` 分隔）写成 exclude 里的一段，段外的内容不动；没有文件时删掉这一段。
 * 几个 worktree、一个仓库里的几个项目共用这个文件，所以每个项目一段，按 `id` 区分，只动自己的。
 * 这一段的标记被改坏了时不动文件，返回 malformed。
 */
export async function writeExclude(
  file: string,
  id: string,
  paths: string[],
): Promise<'malformed' | 'ok'> {
  const text = await tryReadText(file)
  const markers = excludeMarkers(id)
  const patterns = paths.map((item) => excludePattern(item))
  const block =
    paths.length === 0 ? undefined : [markers.start, ...patterns, markers.end].join('\n')
  const edit = editBlock(text, block, markers)
  if (edit.kind === 'malformed') return 'malformed'
  if (edit.text === (text ?? '')) return 'ok'
  await mkdir(path.dirname(file), { recursive: true })
  await writeFileSafely(file, edit.text)
  return 'ok'
}
