/**
 * `pnpm ruleo create [目录]`（也是 `pnpm create @ruleo`）：
 * 检查目标目录 → 拉取模板仓库 → 选模板 → 按层组合写入、git init，根目录 package.json 记下模板来源。
 *
 * 不依赖模板仓库的检查放在拉取之前：目录名写错时不用白等一次拉取。没有终端时不提问，缺什么报什么。
 */

import path from 'node:path'
import { styleText } from 'node:util'
import { existsSync, readFileSync } from 'node:fs'

import type { Template, FetchedSource, GenerateResult } from '@ruleo/templates'

import {
  generate,
  fetchSource,
  readManifest,
  chooseSource,
  assertGitAvailable,
  validateProjectName,
  checkTargetDirectory,
} from '@ruleo/templates'

import type { createArguments } from './index.ts'
import type { Result, Context, Terminal } from '../../index.ts'

import { shellQuote } from './shell.ts'
import { defineRun } from '../../index.ts'
import { askDirectory, chooseTemplate } from './prompts.ts'
import { rethrowAs, rejectEmpty, createError, asCreateError } from './errors.ts'

type CreateContext = Context<typeof createArguments>

/** `--json` 的 data */
export interface CreateData {
  /** 写进 package.json 的 name */
  project: string
  /** 项目目录的绝对路径 */
  directory: string
  template: string
  /** 模板仓库和版本，给人看的 */
  source: string
  /** 写入的文件，相对项目目录 */
  files: string[]
  /** 目标目录已经在一个 git 仓库里时没有 git init */
  gitInitialized: boolean
  /** 接下来要运行的命令，按顺序 */
  next: string[]
}

/** 取消（Esc、Ctrl+C）：和在 shell 里按 Ctrl+C 一样以 130 退出，什么都不输出 */
const CANCELLED: Result = { ok: false, exitCode: 130 }

export const run = defineRun<typeof createArguments>(async (context) => {
  const { args, mode } = context
  // 其他命令不支持 --patch 时只是不给补丁；这里照常执行就会真的建出项目，和「只看改法」的意思相反
  if (mode.patch) {
    throw createError(
      'PATCH_UNSUPPORTED',
      '去掉 --patch：创建项目要新建整个目录和 git 仓库，不能只输出补丁。',
    )
  }
  rejectEmpty('directory', args.directory)
  rejectEmpty('template', args.template)
  rejectEmpty('source', args.source)
  rejectEmpty('ref', args.ref)

  const directory = args.directory ?? (await askForDirectory(context))
  if (directory === undefined) return CANCELLED
  checkTarget(directory, context.cwd)
  warnIfInsideWorkspace(context, directory)
  // 拉取、读工作区、git init 都要用 git：先确认，免得拉取的报错把原因藏在 git 的原始输出里
  await asCreateError('GIT_MISSING', () => context.progress('检查 git', assertGitAvailable))

  const fetched = await fetchTemplates(context)
  try {
    const { templates } = await asCreateError('MANIFEST_INVALID', () =>
      readManifest(fetched.directory),
    )
    const given = findTemplate(context, templates)
    const template =
      given ??
      (await chooseTemplate(
        { terminal: requireTerminal(context, templates), signal: context.signal },
        templates,
      ))
    if (template === undefined) return CANCELLED
    const result = await asCreateError('WRITE_FAILED', () =>
      context.progress('生成项目', () =>
        generate({
          templateRoot: fetched.directory,
          templateFiles: fetched.files,
          template,
          targetDirectory: directory,
          cwd: context.cwd,
          origin: fetched.origin,
        }),
      ),
    )
    const isAsked = args.directory === undefined || given === undefined
    return report(context, { directory, template, fetched, result, isAsked })
  } finally {
    fetched.cleanup()
  }
})

function askForDirectory({ terminal, signal, cwd }: CreateContext): Promise<string | undefined> {
  if (terminal === undefined) {
    throw createError(
      'DIRECTORY_REQUIRED',
      '写上项目目录，如 my-app --template <模板>：没有终端（CI、agent、管道）时不能询问。',
    )
  }
  return askDirectory({ terminal, signal }, (directory) => {
    try {
      checkTarget(directory, cwd)
      return
    } catch (error) {
      return error instanceof Error ? error.message : String(error)
    }
  })
}

/** 目录名能做包名、目录不存在或是空的 */
function checkTarget(directory: string, cwd: string): void {
  try {
    validateProjectName(path.basename(path.resolve(cwd, directory)))
  } catch (error) {
    rethrowAs('INVALID_NAME', error)
  }
  try {
    checkTargetDirectory(directory, cwd)
  } catch (error) {
    rethrowAs('TARGET_UNAVAILABLE', error)
  }
}

/**
 * 生成的是一个独立的仓库（自带 pnpm-workspace.yaml、lefthook.yml）。放进已有的 pnpm 工作区多半不是想要的，
 * 但也可能是故意的（工作区里放一个独立的示例），所以只提醒
 */
function warnIfInsideWorkspace({ cwd, log }: CreateContext, directory: string): void {
  const workspace = findUp(path.dirname(path.resolve(cwd, directory)), 'pnpm-workspace.yaml')
  if (workspace === undefined) return
  log.warn(
    `目标目录在 pnpm 工作区 ${workspace} 里，生成的会是一个独立的仓库。往已有的仓库里加包，用模板仓库的生成器：pnpm ruleo generate list。`,
  )
}

function findUp(directory: string, name: string): string | undefined {
  for (let current = directory; ; current = path.dirname(current)) {
    if (existsSync(path.join(current, name))) return current
    if (path.dirname(current) === current) return undefined
  }
}

/** 来源：--source / --ref，其次 ruleo.config.ts 的 generate（和 ruleo generate 用的是同一个模板仓库），最后是默认的 */
function fetchTemplates({
  args,
  config,
  cwd,
  root,
  signal,
  progress,
}: CreateContext): Promise<FetchedSource> {
  const { source, ref, base } = chooseSource(args, { configured: config.generate, cwd, root })
  if (source === undefined) {
    throw createError(
      'NO_SOURCE',
      '加上 --source <模板仓库的 git 地址或本地目录>：ruleo.config.ts 里没有读到 generate.source，也还没有配置默认的模板仓库。',
    )
  }
  return asCreateError('FETCH_FAILED', () =>
    progress('拉取模板仓库', () => fetchSource(source, ref, { signal, cwd: base })),
  )
}

function templateList(templates: readonly Template[]): string {
  return templates.map((template) => `  ${template.name}  ${template.description}`).join('\n')
}

/** 写了 --template 时找到它（没有就报错）；没写时是 undefined，由使用者在终端里选 */
function findTemplate({ args }: CreateContext, templates: Template[]): Template | undefined {
  if (args.template === undefined) return undefined
  const found = templates.find((template) => template.name === args.template)
  if (found !== undefined) return found
  throw createError(
    'UNKNOWN_TEMPLATE',
    `把 --template 换成下面其中一个：模板仓库里没有模板 ${args.template}。\n${templateList(templates)}`,
  )
}

function requireTerminal({ terminal }: CreateContext, templates: Template[]): Terminal {
  if (terminal !== undefined) return terminal
  throw createError(
    'TEMPLATE_REQUIRED',
    `加上 --template <模板>：没有终端（CI、agent、管道）时不能选择。可选的模板：\n${templateList(templates)}`,
  )
}

interface Created {
  directory: string
  template: Template
  fetched: FetchedSource
  result: GenerateResult
  /** 目录或模板是在终端里问出来的 */
  isAsked: boolean
}

function report(
  { args, cwd, mode }: CreateContext,
  { directory, template, fetched, result, isAsked }: Created,
): Result {
  const absolute = path.resolve(cwd, directory)
  const relative = path.relative(cwd, absolute)
  const next = [
    ...(relative === '' ? [] : [`cd ${shellQuote(relative)}`]),
    'pnpm install',
    ...scriptHints(absolute),
  ]
  const data: CreateData = {
    project: result.projectName,
    directory: absolute,
    template: template.name,
    source: fetched.description,
    files: result.files,
    gitInitialized: result.gitInitialized,
    next,
  }
  const muted = (text: string): string =>
    mode.color ? styleText('dim', text, { validateStream: false }) : text
  const text = [
    '',
    `  已创建 ${result.projectName}：模板 ${template.name}，${result.files.length} 个文件`,
    `  ${muted('模板来源')}  ${fetched.description}`,
    ...(result.gitInitialized
      ? []
      : [`  ${muted('目标目录已经在一个 git 仓库里，没有执行 git init')}`]),
    '',
    `  ${muted('接下来')}`,
    ...next.map((command) => `    ${command}`),
    // 问过才给，写全了参数的不需要；只给终端前的人：提问只在有终端时（agent、CI 里没有），--json 的 text 也不给
    ...(isAsked && !mode.json
      ? [
          '',
          `  ${muted('下次不用回答问题，加上参数')}  ${answeredArguments(args, directory, template)}`,
        ]
      : []),
  ].join('\n')
  return { ok: true, data, text }
}

/**
 * 和这次的回答等价的参数，照着复制就能运行。只给参数、不给命令名：`pnpm create @ruleo` 和 `ruleo create`
 * 进来的都走到这里，分不出是哪一种（见 index.ts）。--source、--ref 只在这次写了时带上，没写的下次照样按同样的顺序找
 */
function answeredArguments(
  { source, ref }: CreateContext['args'],
  directory: string,
  template: Template,
): string {
  return [
    // 以 - 开头的（合法的包名）会被当成参数：写成相对路径，目录名不变
    directory.startsWith('-') ? `./${directory}` : directory,
    '--template',
    template.name,
    ...(source === undefined ? [] : ['--source', source]),
    ...(ref === undefined ? [] : ['--ref', ref]),
  ]
    .map((word) => shellQuote(word))
    .join(' ')
}

/** 生成的项目里常用的脚本，没有的不提 */
function scriptHints(directory: string): string[] {
  try {
    const { scripts } = JSON.parse(readFileSync(path.join(directory, 'package.json'), 'utf8')) as {
      scripts?: Record<string, string>
    }
    return ['dev', 'build', 'verify']
      .filter((name) => scripts?.[name] !== undefined)
      .map((name) => `pnpm ${name}`)
  } catch {
    return []
  }
}
