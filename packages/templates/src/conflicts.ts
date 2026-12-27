/**
 * 升级模板留下的冲突登记成 git 的合并冲突：没处理完时 `git commit` 会拒绝，编辑器也认得出来，
 * `git checkout --ours / --theirs` 能直接选一边。登记在暂存区里，不另外记文件：隔天、换一个人或 agent 都能接着处理，
 * `git add` 一个就少一个。
 *
 * 暂存区里每个冲突的文件有几份，和 git merge 一样：1 原来的模板，2 项目，3 新的模板。没有的那份不记。
 */

import type { FileChange, UpgradeConflict } from './upgrade.ts'

import { runGit, runGitOrThrow } from './git.ts'
import { mergeText, isGenerated, conflictsInPackageJson } from './upgrade.ts'

/** `text` 文件里写了标记；`package.json` 留着项目的值；其余的都没有动文件 */
export type ConflictKind = 'added' | 'binary' | 'deleted' | 'generated' | 'package.json' | 'text'

export interface OpenConflict {
  /** 相对项目根目录，用 / 分隔 */
  path: string
  kind: ConflictKind
  /** 冲突的地方，三份内容都有：`text` 是带标记的片段，`added` 是模板的整个文件 */
  excerpt?: string
  /** `package.json` 里冲突的键 */
  keys?: UpgradeConflict[]
}

const FAILURE = '登记冲突失败，在项目里运行 git status 看看仓库是否正常。'

/** `changes` 已经写进文件以后调用。没被 git 跟踪的文件（被 .gitignore 忽略了）登记不了，跳过 */
export async function registerConflicts(
  root: string,
  changes: readonly FileChange[],
  signal?: AbortSignal,
): Promise<void> {
  const options = { cwd: root, signal }
  const prefix = await runGitOrThrow(['rev-parse', '--show-prefix'], options, FAILURE)
  const lines: string[] = []
  for (const { path: file, sides } of changes) {
    if (sides === undefined) continue
    const listed = await runGitOrThrow(
      ['--literal-pathspecs', 'ls-files', '--stage', '-z', '--', file],
      options,
      FAILURE,
    )
    const current = /^(?<mode>\d+) (?<id>[\da-f]+) 0\t/u.exec(listed)?.groups
    if (current?.mode === undefined || current.id === undefined) continue
    const { mode, id } = current
    // --index-info 里的路径相对仓库根目录
    const target = `${prefix.replace(/\n$/u, '')}${file}`
    lines.push(`0 ${'0'.repeat(id.length)}\t${target}`)
    const versions = [
      ['1', sides.base],
      ['3', sides.template],
    ] as const
    for (const [stage, content] of versions) {
      if (content === undefined) continue
      // --path：按 .gitattributes 换行符的设置存，和 git add 一样
      const stored = await runGitOrThrow(
        ['hash-object', '-w', '--stdin', '--path', file],
        { ...options, input: content },
        FAILURE,
      )
      lines.push(`${mode} ${stored.trim()} ${stage}\t${target}`)
    }
    lines.push(`${mode} ${id} 2\t${target}`)
  }
  if (lines.length === 0) return
  const input = lines.map((line) => `${line}\0`).join('')
  await runGitOrThrow(['update-index', '-z', '--index-info'], { ...options, input }, FAILURE)
}

/** 项目里还没处理完的冲突文件；不在 git 仓库里时是空的 */
export async function conflictedFiles(root: string, signal?: AbortSignal): Promise<string[]> {
  const stages = await readStages(root, signal)
  return [...stages.keys()]
}

/** 正在进行、停在冲突上的 git merge、cherry-pick、revert、rebase：这时的冲突不是升级模板留下的 */
export async function isMerging(root: string, signal?: AbortSignal): Promise<boolean> {
  for (const head of ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'REBASE_HEAD']) {
    const { isOk } = await runGit(['rev-parse', '--verify', '--quiet', head], { cwd: root, signal })
    if (isOk) return true
  }
  return false
}

/** 还没处理完的冲突，带上两边各是什么 */
export async function openConflicts(root: string, signal?: AbortSignal): Promise<OpenConflict[]> {
  const conflicts: OpenConflict[] = []
  const unmerged = await readStages(root, signal)
  for (const [file, stages] of unmerged) {
    const read = async (stage: '1' | '2' | '3'): Promise<Buffer | undefined> => {
      const id = stages.get(stage)
      if (id === undefined) return undefined
      const content = await runGitOrThrow(['cat-file', 'blob', id], { cwd: root, signal }, FAILURE)
      return Buffer.from(content)
    }
    const [before, current, after] = [await read('1'), await read('2'), await read('3')]
    conflicts.push({ path: file, ...(await describe(file, { before, current, after }, signal)) })
  }
  return conflicts
}

async function describe(
  file: string,
  {
    before,
    current,
    after,
  }: { before: Buffer | undefined; current: Buffer | undefined; after: Buffer | undefined },
  signal: AbortSignal | undefined,
): Promise<Omit<OpenConflict, 'path'>> {
  if (after === undefined || current === undefined) return { kind: 'deleted' }
  // 不是 UTF-8 的字节读出来是 U+FFFD
  if (
    [before, current, after].some((content) => content && /[\0\u{FFFD}]/u.test(String(content)))
  ) {
    return { kind: 'binary' }
  }
  const keys = conflictsInPackageJson(file, { before, after, current })
  if (keys !== undefined) return { kind: 'package.json', keys }
  if (before === undefined) return { kind: 'added', excerpt: String(after) }
  if (isGenerated(current)) return { kind: 'generated' }
  const merged = await mergeText({ before, after, current }, signal, { withBase: true })
  return { kind: 'text', excerpt: markedBlocks(String(merged.content)) }
}

/** 只取标记之间的内容：文件可能很长，冲突的只有几行 */
function markedBlocks(content: string): string {
  return Array.from(content.matchAll(/^<{7} [\s\S]*?^>{7} .*$/gmu), ([block]) => block).join('\n\n')
}

/** 冲突的文件 → 暂存区里的各份内容 */
async function readStages(
  root: string,
  signal: AbortSignal | undefined,
): Promise<Map<string, Map<string, string>>> {
  const { isOk, stdout } = await runGit(['ls-files', '--unmerged', '-z', '--', '.'], {
    cwd: root,
    signal,
  })
  const files = new Map<string, Map<string, string>>()
  if (!isOk) return files
  for (const line of stdout.split('\0')) {
    const entry = /^\d+ (?<id>[\da-f]+) (?<stage>[123])\t(?<file>[\s\S]+)$/u.exec(line)?.groups
    if (entry?.id === undefined || entry.stage === undefined || entry.file === undefined) continue
    files.set(entry.file, (files.get(entry.file) ?? new Map()).set(entry.stage, entry.id))
  }
  return files
}
