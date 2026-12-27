/**
 * `pnpm ruleo upgrade-template`：已经生成的项目跟上新的模板。
 *
 * 读 ruleo.config.ts 的 template（创建时记下的）→ 拉取当时的模板和新的模板 → 三方合并进项目
 * （@ruleo/templates 的 upgrade.ts）→ 把记下的提交换成新的 → 冲突登记成 git 的合并冲突，没处理完提交不了。
 * 只改文件，不安装依赖、不提交。
 */

import path from 'node:path'
import { styleText } from 'node:util'
import { readFileSync } from 'node:fs'

import type { Template, FileChange, SourceOrigin, FetchedSource } from '@ruleo/templates'

import {
  planUpgrade,
  fetchSource,
  DEFAULT_REF,
  readManifest,
  chooseSource,
  compareUrlOf,
  holdStarters,
  applyUpgrade,
  upgradePatch,
  renderTemplate,
  conflictedFiles,
  registerConflicts,
  PROJECT_CONFIG_FILE,
  hasUncommittedChanges,
} from '@ruleo/templates'

import type { CreateOptions, upgradeArguments } from './index.ts'
import type { Issue, Result, Context, TemplateConfig } from '../../index.ts'

import { shellQuote } from './shell.ts'
import { checkTemplate } from './check.ts'
import { defineRun, ruleoCommand } from '../../index.ts'
import { handOver, listConflicts, describeConflicts } from './conflicts.ts'
import { rethrowAs, rejectEmpty, createError, asCreateError, unreachableLead } from './errors.ts'

type UpgradeContext = Context<typeof upgradeArguments, CreateOptions | undefined>

/** `--json` 的 data */
export interface UpgradeData {
  template: string
  /** 原来的和新的模板提交，一样时是已经最新 */
  from: string
  to: string
  files: { path: string; action: FileChange['action']; conflicts: FileChange['conflicts'] }[]
  /** 模板改了、因为项目动过起始代码而没有更新的文件 */
  held: string[]
  /** 两个版本之间改了什么的网页，认不出是哪个平台时没有 */
  compareUrl?: string
}

const ACTION_LABELS = { create: '新增', update: '修改', delete: '删除', keep: '没动' } as const

export const run = defineRun<typeof upgradeArguments, CreateOptions | undefined>(
  async (context) => {
    const { args, root, mode, signal, progress } = context
    rejectEmpty('source', args.source)
    rejectEmpty('ref', args.ref)
    rejectEmpty('from', args.from)
    if (args.conflicts === true) return listConflicts(context)
    // 只查更新时用不到模板名：参数里写全了就不要求项目配置
    const isCheck = args.check === true
    const recorded = isCheck && args.from !== undefined ? undefined : readRecorded(context)
    const from = args.from ?? recorded?.commit
    if (from === undefined) {
      throw createError(
        'NO_BASE',
        '加上 --from <创建项目时模板仓库的提交>：项目里没有记下它（从本地目录创建、又没写 --ref 时不记）。',
      )
    }
    if (isCheck || recorded === undefined) return checkTemplate(context, from)
    if (!mode.patch) await rejectUnresolved(root, signal)
    if (!mode.patch && (await asCreateError('DIRTY', () => hasUncommittedChanges(root, signal)))) {
      throw createError(
        'DIRTY',
        '先提交或挪走还没提交的改动再运行：升级会直接改文件，混在一起就分不清、也撤不回了。只想看改法就加 --patch。',
      )
    }

    const { base, target } = await progress('拉取模板仓库', () => fetchBoth(context, from))
    try {
      const to = target.origin.commit ?? ''
      if (base.origin.commit === to) {
        const data: UpgradeData = { template: recorded.name, from: to, to, files: [], held: [] }
        return { ok: true, data, text: `  已经是最新的模板了（${short(to)}）` }
      }
      const { changes, held } = await asCreateError('UPGRADE_FAILED', async () => {
        const projectName = nameOf(root)
        // 两边各按自己那份清单里的层组合：层后来增减了也对得上
        const before = renderTemplate({
          templateRoot: base.directory,
          template: findTemplate(
            base,
            recorded.name,
            '用 --from 换一个有它的提交：创建项目时的模板仓库里没有它。',
          ),
          projectName,
          origin: originOf(recorded),
        })
        const template = findTemplate(
          target,
          recorded.name,
          '用 --ref 换一个还有它的版本：新的模板仓库里没有它了。',
        )
        const after = renderTemplate({
          templateRoot: target.directory,
          template,
          projectName,
          origin: upgradedOrigin(recorded, target.origin, args.source),
        })
        const rest = holdStarters(root, { base: before, template: after }, template.starters)
        const planned = await progress('合并', () =>
          planUpgrade(root, rest.base, rest.template, signal),
        )
        return { changes: planned, held: rest.held }
      })
      signal.throwIfAborted()
      const old = base.origin.commit ?? from
      const compareUrl = compareUrlOf(target.origin.source ?? '', short(old), short(to))
      return await finish(context, changes, {
        template: recorded.name,
        from: old,
        to,
        held,
        ...(compareUrl !== undefined && { compareUrl }),
        files: changes.map(({ path: file, action, conflicts }) => ({
          path: file,
          action,
          conflicts,
        })),
      })
    } finally {
      base.cleanup()
      target.cleanup()
    }
  },
)

/** 上次的冲突没处理完时，工作区一定不干净：先说这个，不然提示的「提交或挪走」照着做不了 */
async function rejectUnresolved(root: string, signal: AbortSignal): Promise<void> {
  const files = await conflictedFiles(root, signal)
  if (files.length === 0) return
  throw createError(
    'UNRESOLVED',
    `先处理完冲突再升级：${files.join('、')} 还没处理。运行 ${ruleoCommand()} upgrade-template --conflicts 看两边各是什么。`,
  )
}

function readRecorded({ config, root }: UpgradeContext): TemplateConfig {
  if (config.template !== undefined) return config.template
  throw createError(
    'NO_PROVENANCE',
    `在 ${path.join(root, PROJECT_CONFIG_FILE)} 里写上 template: { name: '<模板名>', source: '<模板仓库的 git 地址>' }，或换到用 ruleo create 创建的项目里运行：现在不知道项目来自哪个模板。`,
  )
}

/** 同一个模板仓库的两个版本：原来的提交，和 `ref`（默认是记下的 ref，其次 main） */
async function fetchBoth(
  { args, config, cwd, root, signal }: UpgradeContext,
  from: string,
): Promise<{ base: FetchedSource; target: FetchedSource }> {
  const { source, ref, base } = chooseSource(args, {
    configured: config.generate,
    recorded: config.template,
    cwd,
    root,
  })
  if (source === undefined) {
    throw createError(
      'NO_SOURCE',
      '加上 --source <模板仓库的 git 地址或本地目录>：ruleo.config.ts 的 template 里没有 source（创建时地址里带着密码就不会写），也没有配置 generate.source。',
    )
  }
  const options = { signal, cwd: base }
  try {
    const old = await fetchSource(source, from, options)
    try {
      // 总是写明 ref：本地目录也按提交拉取，才知道升级到了哪一份
      return { base: old, target: await fetchSource(source, ref ?? DEFAULT_REF, options) }
    } catch (error) {
      old.cleanup()
      throw error
    }
  } catch (error) {
    rethrowAs('FETCH_FAILED', error, unreachableLead(error))
  }
}

/** `hint`：找不到时怎么改，接在模板名后面 */
function findTemplate(fetched: FetchedSource, name: string, hint: string): Template {
  const { templates } = readManifest(fetched.directory)
  const found = templates.find((template) => template.name === name)
  if (found !== undefined) return found
  throw createError('UNKNOWN_TEMPLATE', `模板 ${name}：${hint}`)
}

function originOf({ source, ref, commit }: TemplateConfig): SourceOrigin {
  return {
    ...(source !== undefined && { source }),
    ...(ref !== undefined && { ref }),
    ...(commit !== undefined && { commit }),
  }
}

/** 升级后记下的来源。--source 只是这一次换个地方拉，已经记了地址时不换掉它，只更新提交 */
function upgradedOrigin(
  recorded: TemplateConfig,
  target: SourceOrigin,
  givenSource: string | undefined,
): SourceOrigin {
  if (givenSource !== undefined && recorded.source !== undefined) {
    return originOf({ ...recorded, ...(target.commit !== undefined && { commit: target.commit }) })
  }
  return { ...originOf(recorded), ...target }
}

/** 用项目自己的 name 渲染两边，name 就不会被当成模板的改动 */
function nameOf(root: string): string {
  const { name } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as {
    name?: unknown
  }
  return typeof name === 'string' ? name : path.basename(root)
}

async function finish(
  context: UpgradeContext,
  changes: FileChange[],
  data: UpgradeData,
): Promise<Result> {
  const { root, mode, signal, log } = context
  const issues: Issue[] = changes.flatMap(({ path: file, conflicts }) =>
    conflicts.map(({ key, reason }) => ({
      message: key === undefined ? `${reason}。` : `${key}：${reason}。`,
      file,
    })),
  )
  if (mode.patch) {
    // 补丁里看不出冲突：写到 stderr
    for (const { file = '', message } of issues) log.warn(`${file}  ${message}`)
    const patch = await asCreateError('UPGRADE_FAILED', () => upgradePatch(changes, signal))
    return { ok: issues.length === 0, data, ...(patch !== '' && { patch }) }
  }
  await asCreateError('UPGRADE_FAILED', async () => {
    applyUpgrade(root, changes)
    await registerConflicts(root, changes, signal)
  })
  const text = report(data, mode.color)
  if (issues.length === 0) return { ok: true, issues, data, text }
  // agent、CI：接着就把两边的内容和处理的规则给出来，不用再运行一次
  const next =
    mode.interactive && !mode.json
      ? await handOver(context, changes.filter(({ conflicts }) => conflicts.length > 0).length)
      : await describeConflicts(root, signal)
  return { ok: false, issues, data, text: next === '' ? text : `${text}\n\n${next}` }
}

function report(
  { template, from, to, files, held, compareUrl }: UpgradeData,
  isColored: boolean,
): string {
  const muted = (text: string): string =>
    isColored ? styleText('dim', text, { validateStream: false }) : text
  const changed = files.filter(({ action }) => action !== 'keep')
  const hasConflicts = files.some(({ conflicts }) => conflicts.length > 0)
  const created = files.filter(({ action }) => action === 'create')
  return [
    '',
    `  模板 ${template}：${short(from)} → ${short(to)}，改了 ${String(changed.length)} 个文件`,
    ...changed.map(({ path: file, action }) => `    ${muted(ACTION_LABELS[action])}  ${file}`),
    '',
    ...(held.length > 0
      ? [
          `  起始代码项目已经改过，没有更新。模板改了这 ${String(held.length)} 个，要不要跟由你决定`,
          ...held.map((file) => `    ${file}`),
          `  ${muted('看改了什么')}`,
          `    ${compareUrl ?? `在模板仓库里运行 git diff ${short(from)} ${short(to)}`}`,
          '',
        ]
      : []),
    `  ${muted('接下来')}`,
    ...(hasConflicts ? ['    处理上面列出的冲突，全部处理完才能提交'] : []),
    // 有冲突时 git diff 显示的是合并的样子，和 HEAD 比才看得全
    hasConflicts ? '    git diff HEAD' : '    git diff',
    '    pnpm install',
    `    ${ruleoCommand()} check`,
    '',
    `  ${muted('不想升级了')}`,
    '    git reset --hard',
    // 新增的文件还没有被 git 跟踪，reset 不会删
    ...(created.length > 0
      ? [`    git clean -f -- ${created.map(({ path: file }) => shellQuote(file)).join(' ')}`]
      : []),
  ].join('\n')
}

function short(commit: string): string {
  return commit.slice(0, 7)
}
