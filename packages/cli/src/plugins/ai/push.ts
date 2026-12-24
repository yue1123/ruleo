/**
 * `pnpm ruleo ai push [文件…]`：把你改过的、新建的 rules 和 skills 推到团队仓库的一个新分支，由你去建合并请求。
 *
 * 先拉最新的再三方合并，在临时 worktree 里提交：既不碰团队仓库克隆的工作区，也不改你本地的文件。
 * 推之前依次：找密钥（命中就拒绝）→ 检查合并后的团队仓库还读得出来 → 列出改动让你确认。
 */

import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { chmod, lstat, mkdir, writeFile } from 'node:fs/promises'

import type { PushJson } from './types.ts'
import type { Result } from '../../index.ts'
import type { PushTarget } from './git-push.ts'
import type { pushArguments } from './index.ts'
import type { ScopeLocation } from './state.ts'
import type { Edit, Rejected } from './push-edits.ts'
import type { AiContext, ConnectedScope } from './scopes.ts'

import { withLock } from './lock.ts'
import { readTeam } from './team.ts'
import { redact } from './redact.ts'
import { confirm } from './prompt.ts'
import { visible } from './visible.ts'
import { collectEdits } from './push-edits.ts'
import { commitOf, revisionOf } from './git.ts'
import { readState, displayPath } from './state.ts'
import { sha, toPosix, writeJson, tryReadJson } from './files.ts'
import { defineRun, UsageError, findSecrets, ruleoCommand } from '../../index.ts'
import { onlyScope, rejectEmpty, describeScope, requireTeamRepository } from './scopes.ts'
import {
  merge,
  stage,
  fileAt,
  inWorktree,
  requestUrl,
  fetchTarget,
  commitAndPush,
} from './git-push.ts'

/** 合并好、可以推的一个文件 */
interface Prepared {
  edit: Edit
  /** 团队最新的内容；新建的没有 */
  theirs: Buffer | undefined
  content: Buffer
}

export const run = defineRun<typeof pushArguments>(async (context) => {
  const { args, cwd, root, progress } = context
  for (const file of args.files) rejectEmpty('要推的文件或目录', file)
  const scope = await onlyScope(root, args.scope)
  const repository = requireTeamRepository(scope)
  const files = args.files.map((file) => path.resolve(cwd, file))
  return withLock(context, async () => {
    const { edits, rejected } = await progress('找出你改过的文件', () =>
      collectEdits(context, scope, files),
    )
    const target = await progress('拉取团队仓库', () =>
      fetchTarget(repository, scope.config.pin, context),
    )
    const { prepared, conflicts, notes } = await progress('和团队最新的内容合并', () =>
      prepare(context, scope, { edits, target }),
    )
    const problems = [...rejected, ...conflicts]
    const outcome: Outcome = {
      scope,
      target,
      prepared,
      problems,
      notes,
      isDryRun: args['dry-run'] === true,
    }
    if (prepared.length === 0) return report(context, outcome)
    const message = args.message ?? defaultMessage(prepared)
    rejectSecrets(prepared, message, scope.location)
    return inWorktree(repository, target.commit, context, async (worktree) => {
      const difference = await write(context, worktree, prepared)
      if (outcome.isDryRun) return report(context, { ...outcome, difference })
      if (args.yes !== true) {
        const details = `${summary(outcome)}\n\n${visible(difference)}`
        if (context.terminal === undefined || context.mode.json) {
          throw new UsageError(
            `看过下面的内容，同意就加上 --yes 重新运行：没有终端时不能提问。\n\n${details}`,
            { code: 'AI_PUSH_CONFIRM_REQUIRED' },
          )
        }
        context.log.info(details)
        const answer = await confirm('推上去？', context, context.terminal)
        if (answer === undefined) return { ok: false, exitCode: 130 }
        if (!answer) return report(context, outcome)
      }
      const branch = newBranch()
      const push = () => commitAndPush(worktree, { branch, message }, context)
      const commit = await progress(`推送分支 ${branch}`, push)
      await recordPushes(scope.location, prepared, branch)
      return report(context, { ...outcome, pushed: { branch, commit } })
    })
  })
})

/** 和团队最新的内容合并；推过的、团队已经有了的不再推 */
async function prepare(
  context: AiContext,
  scope: ConnectedScope,
  { edits, target }: { edits: Edit[]; target: PushTarget },
): Promise<{ prepared: Prepared[]; conflicts: Rejected[]; notes: string[] }> {
  const repository = requireTeamRepository(scope)
  const pushes = await readPushes(scope.location)
  const prepared: Prepared[] = []
  const conflicts: Rejected[] = []
  const notes: string[] = []
  if (scope.config.pin !== undefined && scope.config.pin.kind !== 'branch') {
    notes.push(
      `你固定在 ${scope.config.pin.ref}：改动合并到 ${target.branch} 最新的内容上，推完以后你用的还是固定的版本。`,
    )
  }
  for (const edit of edits) {
    const { file, origin, base, content } = edit
    const theirs = await fileAt(repository, { commit: target.commit, file: origin }, context)
    const last = pushes[origin]
    const isPushed =
      last?.hash === sha(content) &&
      (await commitOf(repository, `refs/remotes/origin/${last.branch}`, context)) !== undefined
    if (theirs?.equals(content) === true) {
      notes.push(`${origin} 团队已经有了，不用推。`)
    } else if (isPushed) {
      notes.push(`${origin} 已经推到 ${last.branch} 了，等它合并；没有再推。`)
    } else if (base === undefined) {
      if (theirs === undefined) prepared.push({ edit, theirs, content })
      else conflicts.push({ file, message: `改个名字再推：团队仓库里已经有 ${origin} 了。` })
    } else if (theirs === undefined) {
      conflicts.push({
        file,
        message: `和团队商量后再推：团队已经删掉或挪走了 ${origin}。`,
      })
    } else {
      const merged = await merge({ mine: content, base, theirs }, context)
      if (merged === undefined) {
        conflicts.push({
          file,
          message: `另存你的改动，运行 ${ruleoCommand()} ai pull --force 换成团队最新的，再改一遍后推：团队也改了 ${origin} 的同一处，合不上。`,
        })
      } else if (merged.equals(theirs)) {
        notes.push(`${origin} 团队已经有了，不用推。`)
      } else {
        prepared.push({ edit, theirs, content: merged })
      }
    }
  }
  return { prepared, conflicts, notes }
}

/** 写进临时 worktree 并暂存，返回 diff；合并后的团队仓库读不出来时报错 */
async function write(context: AiContext, worktree: string, prepared: Prepared[]): Promise<string> {
  for (const { edit, theirs, content } of prepared) {
    const file = path.join(worktree, edit.origin)
    await rejectLinks(worktree, edit.origin)
    await mkdir(path.dirname(file), { recursive: true })
    // eslint-disable-next-line cli/ai-no-write-file -- 写进临时 worktree，推完就删；写坏了重新推一次
    await writeFile(file, content)
    // 已有的保持团队那份的权限
    if (theirs === undefined && edit.isExecutable) await chmod(file, 0o755)
  }
  try {
    await readTeam(worktree)
  } catch (error) {
    if (!(error instanceof UsageError)) throw error
    const [, ...problems] = error.message.split('\n')
    throw new UsageError(
      ['改好下面这些地方再推：推上去以后团队仓库会读不出来。', ...problems].join('\n'),
      { code: 'AI_PUSH_INVALID', cause: error },
    )
  }
  return stage(
    worktree,
    prepared.map(({ edit }) => edit.origin),
    context,
  )
}

/** 团队最新的内容里，要写的位置或者它的上级是符号链接：跟着写会写到临时目录外面 */
async function rejectLinks(worktree: string, origin: string): Promise<void> {
  let current = worktree
  for (const part of origin.split('/')) {
    current = path.join(current, part)
    try {
      const stats = await lstat(current)
      if (!stats.isSymbolicLink()) continue
    } catch {
      return
    }
    const link = toPosix(path.relative(worktree, current))
    throw new UsageError(
      `先在团队仓库里把 ${link} 换成真的文件或目录再推：它是符号链接，什么都没有推。`,
      { code: 'AI_PUSH_INVALID' },
    )
  }
}

/** 团队已经有的不算：不是这次带上去的 */
function rejectSecrets(prepared: Prepared[], message: string, location: ScopeLocation): void {
  const places = prepared.flatMap(({ edit, theirs }) => {
    const existing = theirs?.toString('utf8') ?? ''
    return findSecrets(edit.text)
      .filter(({ text }) => !existing.includes(text))
      .map(({ line, kind }) => `${displayPath(location, edit.file)}:${String(line)}  ${kind}`)
  })
  places.push(...findSecrets(message).map(({ kind }) => `--message  ${kind}`))
  if (places.length === 0) return
  throw new UsageError(
    [
      '删掉下面这些密钥再推（换成环境变量，或写明去哪里拿）：什么都没有推。',
      ...places.map((place) => `  - ${place}`),
    ].join('\n'),
    { code: 'AI_PUSH_SECRET' },
  )
}

/** 带上日期好认，后面随机几位免得和别人的重名 */
function newBranch(): string {
  const now = new Date()
  const parts = [now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0'))
  return `ruleo/${String(now.getFullYear())}${parts.join('')}-${randomBytes(4).toString('hex')}`
}

function defaultMessage(prepared: Prepared[]): string {
  const [first = '', ...others] = prepared.map(({ edit }) => edit.origin)
  return others.length === 0
    ? `更新 ${first}`
    : `更新 ${first} 等 ${String(prepared.length)} 个文件`
}

/** 推过的内容：团队仓库里的位置 → 内容的哈希和推到了哪个分支。再推时据此不重复建分支 */
type Pushes = Record<string, { hash: string; branch: string }>

function pushesFile({ directory }: ScopeLocation): string {
  return path.join(directory, 'pushes.json')
}

async function readPushes(location: ScopeLocation): Promise<Pushes> {
  // 没推过，或者文件坏了：最多是多建一个分支
  return ((await tryReadJson(pushesFile(location))) ?? {}) as Pushes
}

async function recordPushes(
  location: ScopeLocation,
  prepared: Prepared[],
  branch: string,
): Promise<void> {
  const added = prepared.map(({ edit }) => [edit.origin, { hash: sha(edit.content), branch }])
  const pushes = { ...(await readPushes(location)), ...(Object.fromEntries(added) as Pushes) }
  await writeJson(pushesFile(location), pushes)
}

interface Outcome {
  scope: ConnectedScope
  target: PushTarget
  prepared: Prepared[]
  problems: Rejected[]
  notes: string[]
  isDryRun: boolean
  /** --dry-run 时给出来看 */
  difference?: string
  pushed?: { branch: string; commit: string }
}

function summary({ scope: { config, location }, target, prepared, notes }: Outcome): string {
  return [
    ...notes,
    `推到 ${redact(config.repo)} 的新分支，合并到 ${target.branch}：`,
    ...prepared.map(
      ({ edit, theirs }) =>
        `  ${theirs === undefined ? '新增' : '更新'} ${edit.origin}（${displayPath(location, edit.file)}）`,
    ),
  ].join('\n')
}

async function report({ mode, env, signal }: AiContext, outcome: Outcome): Promise<Result> {
  const { scope, target, prepared, problems, notes, isDryRun, difference, pushed } = outcome
  const { config, location } = scope
  const url = pushed && requestUrl(config.repo, { base: target.branch, branch: pushed.branch })
  const push: PushJson = {
    target: target.branch,
    ...pushed,
    ...(url !== undefined && { url }),
    files: prepared.map(({ edit, theirs }) => ({
      path: displayPath(location, edit.file),
      origin: edit.origin,
      action: theirs === undefined ? 'add' : 'update',
    })),
  }
  const rev = await revisionOf(requireTeamRepository(scope), { env, signal })
  const described = { ...describeScope(scope, rev, await readState(location)), changes: [] }
  const data = { action: 'push', dryRun: isDryRun, scopes: [described], push }
  const issues = problems.map(({ file, message }) => ({
    message,
    file: displayPath(location, file),
  }))
  // 有的推了、有的推不了时算完成，推不了的照样列出来
  const isOk = prepared.length > 0 || problems.length === 0
  if (mode.json) return { ok: isOk, data, issues }
  const lines = prepared.length === 0 ? [...notes, '没有要推的。'] : [summary(outcome), '']
  if (pushed !== undefined) {
    lines.push(
      `推好了：分支 ${pushed.branch}`,
      url === undefined ? '到团队仓库的网页上为它建合并请求。' : `打开这个链接建合并请求：${url}`,
      `合并以后运行 ${ruleoCommand()} ai pull，你改过的就和团队的一样了。`,
    )
  } else if (isDryRun && difference !== undefined) {
    lines.push(visible(difference), '', '（--dry-run：什么都没有推）')
  } else if (prepared.length > 0) {
    lines.push('没有推。')
  }
  return { ok: isOk, data, issues, text: lines.join('\n') }
}
