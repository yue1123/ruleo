/**
 * `pnpm ruleo upgrade-template`：已经生成的项目跟上新的模板。
 *
 * 读 ruleo.config.ts 的 template（创建时记下的）→ 拉取当时的模板和新的模板 → 三方合并进项目
 * （@ruleo/templates 的 upgrade.ts）→ 把记下的提交换成新的。只改文件，不安装依赖、不提交。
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
  applyUpgrade,
  upgradePatch,
  renderTemplate,
  PROJECT_CONFIG_FILE,
  hasUncommittedChanges,
} from '@ruleo/templates'

import type { upgradeArguments } from './index.ts'
import type { Issue, Result, Context, TemplateConfig } from '../../index.ts'

import { checkTemplate } from './check.ts'
import { defineRun, ruleoCommand } from '../../index.ts'
import { rethrowAs, rejectEmpty, createError, asCreateError, unreachableLead } from './errors.ts'

type UpgradeContext = Context<typeof upgradeArguments>

/** `--json` 的 data */
export interface UpgradeData {
  template: string
  /** 原来的和新的模板提交，一样时是已经最新 */
  from: string
  to: string
  files: { path: string; action: FileChange['action']; conflicts: FileChange['conflicts'] }[]
}

const ACTION_LABELS = { create: '新增', update: '修改', delete: '删除', keep: '没动' } as const

export const run = defineRun<typeof upgradeArguments>(async (context) => {
  const { args, root, mode, signal, progress } = context
  rejectEmpty('source', args.source)
  rejectEmpty('ref', args.ref)
  rejectEmpty('from', args.from)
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
      const data: UpgradeData = { template: recorded.name, from: to, to, files: [] }
      return { ok: true, data, text: `  已经是最新的模板了（${short(to)}）` }
    }
    const changes = await asCreateError('UPGRADE_FAILED', () => {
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
      const after = renderTemplate({
        templateRoot: target.directory,
        template: findTemplate(
          target,
          recorded.name,
          '用 --ref 换一个还有它的版本：新的模板仓库里没有它了。',
        ),
        projectName,
        origin: upgradedOrigin(recorded, target.origin, args.source),
      })
      return progress('合并', () => planUpgrade(root, before, after, signal))
    })
    signal.throwIfAborted()
    return await finish(context, changes, {
      template: recorded.name,
      from: base.origin.commit ?? from,
      to,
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
})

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
      '加上 --source <模板仓库的 git 地址或本地目录>：项目里没有记下模板仓库的地址，也没有配置 generate.source。',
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
  { root, mode, signal, log }: UpgradeContext,
  changes: FileChange[],
  data: UpgradeData,
): Promise<Result> {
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
  await asCreateError('UPGRADE_FAILED', () => {
    applyUpgrade(root, changes)
  })
  return { ok: issues.length === 0, issues, data, text: report(data, issues.length, mode.color) }
}

function report(
  { template, from, to, files }: UpgradeData,
  conflicts: number,
  isColored: boolean,
): string {
  const muted = (text: string): string =>
    isColored ? styleText('dim', text, { validateStream: false }) : text
  const changed = files.filter(({ action }) => action !== 'keep')
  return [
    '',
    `  模板 ${template}：${short(from)} → ${short(to)}，改了 ${String(changed.length)} 个文件`,
    ...changed.map(({ path: file, action }) => `    ${muted(ACTION_LABELS[action])}  ${file}`),
    '',
    `  ${muted('接下来')}`,
    ...(conflicts > 0 ? ['    处理上面列出的冲突'] : []),
    '    git diff',
    '    pnpm install',
    `    ${ruleoCommand()} check`,
  ].join('\n')
}

function short(commit: string): string {
  return commit.slice(0, 7)
}
