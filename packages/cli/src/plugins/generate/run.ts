/**
 * `pnpm ruleo generate`：拉取模板仓库 → 读 generators.json，合进 ruleo.config.ts 的名字规则 → 列出生成器，
 * 或算出要生成的文件再写入（`--patch` 时输出补丁）。
 *
 * 读、写文件和拉取都在这里，渲染出哪些文件在 plan.ts（纯函数）。默认只写新文件：已存在且内容相同的跳过，
 * 内容不同的算冲突。先看完全部文件再写，有冲突时一个都不写，所以重复运行总是收敛到同一个结果。
 */

import path from 'node:path'
import { statSync, lstatSync, mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs'

import type { FetchedSource } from '@ruleo/create'

import { CreateError, fetchSource, DEFAULT_SOURCE, listTemplateFiles } from '@ruleo/create'

import type { Manifest } from './manifest.ts'
import type { TemplateFile } from './template.ts'
import type { generateArguments } from './index.ts'
import type { PlannedFile, RenderedFile } from './plan.ts'
import type { ListData, Generator, GenerateData } from './types.ts'
import type { Result, Context, Framework, WorkspacePackage } from '../../index.ts'

import { renderFiles } from './plan.ts'
import { createPatch } from './patch.ts'
import { defineRun } from '../../index.ts'
import { generateError } from './errors.ts'
import { resolveVariables } from './variables.ts'
import { readManifest, MANIFEST_FILE } from './manifest.ts'
import { withProjectNames, unknownGenerators } from './project-names.ts'
import {
  PLAIN,
  formatList,
  createStyle,
  formatFiles,
  formatUsage,
  exampleCommand,
} from './report.ts'

type GenerateContext = Context<typeof generateArguments>

const CONFLICT = '换一个名字，或先删掉、挪走这个文件：它已经存在，内容和要生成的不一样。'
/** 冲突可能有好几个，「一个都没写」只在正文里说一次 */
const NOTHING_WRITTEN = '有冲突，这次一个文件都没写。'

export const run = defineRun<typeof generateArguments>(async (context) => {
  const fetched = fetchTemplates(context)
  try {
    const manifest = applyProjectNames(readManifest(fetched.directory), context)
    const { generator: name } = context.args
    if (name === undefined) return list(manifest, fetched, context)
    // await 在 try 里：拉取的临时目录要等读完模板才删
    return await generate(context, findGenerator(manifest, name), fetched)
  } finally {
    fetched.cleanup()
  }
})

/**
 * 合进项目的名字规则。规则里有模板仓库没有的生成器时报错（多半是写错了）；临时换了 --source 时只提醒：
 * 规则是照配置里的仓库写的，换一个仓库对不上很正常，照着报错去改反而会改坏配置
 */
function applyProjectNames(manifest: Manifest, { args, config, log }: GenerateContext): Manifest {
  const rules = config.generate?.names
  const unknown = unknownGenerators(manifest, rules)
  if (args.source === undefined && unknown[0] !== undefined) {
    const known = manifest.generators.map((generator) => generator.generator)
    throw generateError(
      'CONFIG_INVALID',
      `把 ruleo.config.ts 的 generate.names.${unknown[0]} 换成 ${known.join('、')} 中的一个：模板仓库里没有这个生成器。`,
    )
  }
  for (const name of unknown) {
    log.warn(
      `ruleo.config.ts 的 generate.names.${name} 这次不生效：--source 指定的模板仓库里没有这个生成器。`,
    )
  }
  return withProjectNames(manifest, rules)
}

function list(manifest: Manifest, fetched: FetchedSource, { mode }: GenerateContext): Result {
  const data: ListData = { source: fetched.description, generators: manifest.generators }
  return {
    ok: true,
    data,
    text: formatList(manifest.generators, fetched.description, createStyle(mode.color)),
  }
}

async function generate(
  context: GenerateContext,
  generator: Generator,
  fetched: FetchedSource,
): Promise<Result> {
  const { args, root, mode, log } = context
  if (args.name === undefined) {
    throw generateError(
      'MISSING_NAME',
      `写上名字：${exampleCommand(generator)}，名字是${generator.name.description}。\n\n${formatUsage(generator, PLAIN).join('\n')}`,
    )
  }
  const variables = resolveVariables(generator, args.name, args.set)
  const target = await chooseTarget(context, generator)
  const rendered = renderFiles(
    readTemplates(fetched, generator.generator, target.directory),
    variables,
    target.base,
  )
  const planned = rendered.map((file) => planFile(root, file))
  const data: GenerateData = {
    generator: generator.generator,
    ...(target.framework !== undefined && { framework: target.framework }),
    source: fetched.description,
    files: planned.map(({ path: file, status }) => ({ path: file, status })),
  }

  const conflicts = planned.filter((file) => file.status === 'conflict')
  if (conflicts.length > 0) {
    const issues = conflicts.map((file) => ({ message: conflictMessage(file), file: file.path }))
    // --patch 只输出补丁，issues 不出现：冲突写到 stderr，不然只看到一个空的补丁和退出码 1
    if (mode.patch) {
      for (const issue of issues) log.warn(`${issue.file}  ${issue.message}`)
      log.warn(NOTHING_WRITTEN)
    }
    return { ok: false, issues, data, text: `\n  ${NOTHING_WRITTEN}` }
  }
  const created = planned.filter((file) => file.status === 'create')
  if (mode.patch)
    return { ok: true, data, ...(created.length > 0 && { patch: createPatch(created) }) }
  for (const file of created) writeNewFile(root, file)
  return { ok: true, data, text: formatFiles(planned, createStyle(mode.color)) }
}

function conflictMessage({ blockedBy }: PlannedFile): string {
  return blockedBy === undefined
    ? CONFLICT
    : `换一个名字，或先挪走 ${blockedBy}：它不是目录，这个文件放不进去。`
}

function writeNewFile(root: string, file: RenderedFile): void {
  const absolute = path.join(root, file.path)
  try {
    mkdirSync(path.dirname(absolute), { recursive: true })
    // wx：算完计划之后才出现的同名文件也不覆盖
    writeFileSync(absolute, file.content, { flag: 'wx' })
  } catch (error) {
    throw generateError(
      'WRITE_FAILED',
      `检查 ${file.path} 能不能写（目录权限、磁盘空间），修好后再运行一次：写入失败，排在它前面的文件已经写好，再运行时会跳过。\n${String(error)}`,
      error,
    )
  }
}

/** 来源：--source / --ref，其次 ruleo.config.ts 的 generate，最后是 @ruleo/create 默认的模板仓库 */
function fetchTemplates({ args, config, cwd, root }: GenerateContext): FetchedSource {
  // 配置里的 ref 是给配置里的仓库的：临时换了 --source 时两个都不用（本地目录没写 ref 时读工作区）
  const configured = args.source === undefined ? config.generate : undefined
  const source = args.source ?? configured?.source ?? DEFAULT_SOURCE
  if (source === undefined) {
    throw generateError(
      'NO_SOURCE',
      "在 ruleo.config.ts 里写上 generate: { source: '<模板仓库的 git 地址或本地目录>' }，或运行时加 --source <地址>：还没有配置从哪个模板仓库拉取生成器。",
    )
  }
  try {
    const base = args.source === undefined ? root : cwd
    return fetchSource(localOrRemote(source, base), args.ref ?? configured?.ref)
  } catch (error) {
    if (error instanceof CreateError) throw generateError('FETCH_FAILED', error.message, error)
    throw error
  }
}

/** 本地目录按 base 解析成绝对路径（配置里的相对仓库根目录，--source 的相对 cwd），其余当作 git 地址原样交给 git */
function localOrRemote(source: string, base: string): string {
  const local = path.resolve(base, source)
  return existsSync(local) ? local : source
}

function findGenerator(manifest: Manifest, name: string): Generator {
  const found = manifest.generators.find((generator) => generator.generator === name)
  if (found !== undefined) return found
  const names = manifest.generators.map((generator) => generator.generator)
  throw generateError(
    'UNKNOWN_GENERATOR',
    `把 ${name} 换成 ${names.join('、')} 中的一个：模板仓库的 ${MANIFEST_FILE} 里没有这个生成器，pnpm ruleo generate 列出全部生成器和用法。`,
  )
}

interface Target {
  /** 基准目录，相对仓库根目录，根目录是 `.` */
  base: string
  /** 模板目录，相对模板仓库根目录 */
  directory: string
  /** 分框架的生成器选中的框架 */
  framework?: Framework
}

async function chooseTarget(context: GenerateContext, generator: Generator): Promise<Target> {
  if (generator.base === 'root') {
    const { package: unused } = context.args
    if (unused === undefined) return { base: '.', directory: generator.files }
    throw generateError(
      'PACKAGE_UNUSED',
      `去掉 --package ${unused}：生成器 ${generator.generator} 写到仓库根目录，不选包。`,
    )
  }
  const owner = await targetPackage(context)
  if ('files' in generator) return { base: owner.dir, directory: generator.files }
  const versions = Object.keys(generator.frameworks).join('、')
  const { framework } = owner
  if (framework === undefined) {
    throw generateError(
      'NO_FRAMEWORK',
      `用 --package 换一个 ${versions} 的包：生成器 ${generator.generator} 按包的框架选版本（有 ${versions}），但 ${owner.name} 的 dependencies / peerDependencies 里认不出框架（没有 vue 和 react，或两个都有）。`,
    )
  }
  const directory = generator.frameworks[framework]
  if (directory === undefined) {
    throw generateError(
      'FRAMEWORK_UNSUPPORTED',
      `用 --package 换一个 ${versions} 的包，或在模板仓库里给生成器 ${generator.generator} 加上 ${framework} 版本：${owner.name} 用的是 ${framework}，这个生成器只有 ${versions} 版本。`,
    )
  }
  return { base: owner.dir, directory, framework }
}

/**
 * --package 写包名或相对仓库根目录的目录；没写时是当前目录所在的包。
 * monorepo 的根目录只有本身是应用（认得出框架）时才默认选它：agent 常在根目录运行，不能悄悄写到根目录的 src/
 */
async function targetPackage({ args, cwd, workspace }: GenerateContext): Promise<WorkspacePackage> {
  if (args.package === undefined) {
    const owner = await workspace.packageOf(cwd)
    if (owner === undefined) {
      throw generateError(
        'NO_PACKAGE',
        '加上 --package <包名或目录>，或到包的目录里运行：当前目录不属于任何包（仓库根目录也没有 package.json）。',
      )
    }
    const { length: count } = await workspace.packages()
    if (count === 1 || owner.dir !== '.' || owner.framework !== undefined) return owner
    throw generateError(
      'NO_PACKAGE',
      '加上 --package <包名或目录>，或到包的目录里运行：当前目录不属于任何子包，根目录的 dependencies / peerDependencies 里也认不出框架，不像是应用。确实要写到根目录时用 --package .。',
    )
  }
  const input = args.package
  const directory = path.posix.normalize(input.replaceAll('\\', '/')).replace(/(?<=.)\/$/u, '')
  const packages = await workspace.packages()
  const found =
    packages.find((candidate) => candidate.name === input) ??
    packages.find((candidate) => candidate.dir === directory)
  if (found !== undefined) return found
  throw generateError(
    'UNKNOWN_PACKAGE',
    `把 --package ${input} 换成仓库里的包名或相对根目录的目录：没有这个包，pnpm ruleo info 列出所有包。`,
  )
}

/** 模板目录里的全部文件，怎么列（跳过哪些、按什么排序）和 create-ruleo 一致 */
function readTemplates(
  fetched: FetchedSource,
  generator: string,
  directory: string,
): TemplateFile[] {
  const files = listTemplates(fetched, generator, directory)
  if (files.length === 0) {
    throw generateError(
      'TEMPLATE_INVALID',
      `在模板仓库里给 ${directory}/ 加上模板文件：这个目录是空的（或只有 .gitignore 忽略的文件）。`,
    )
  }
  return files.map((file) => ({
    path: file,
    source: `${directory}/${file}`,
    content: decode(readFileSync(path.join(fetched.directory, directory, file))),
  }))
}

function listTemplates(fetched: FetchedSource, generator: string, directory: string): string[] {
  try {
    return listTemplateFiles(fetched.directory, directory, `生成器 ${generator}`, fetched.files)
  } catch (error) {
    if (!(error instanceof CreateError)) throw error
    throw generateError(
      'TEMPLATE_INVALID',
      `在模板仓库里修正 ${directory}/：${error.message}`,
      error,
    )
  }
}

/** 不是合法的 UTF-8 时原样返回字节；BOM 留着，写出去才和模板一样 */
function decode(content: Buffer): string | Buffer {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(content)
  } catch {
    return content
  }
}

/**
 * 不存在 → 新建；是内容相同的文件 → 不动；其他 → 冲突：内容不同、是目录、是失效的符号链接，
 * 或者上级路径不是目录（写到它才失败的话，前面的文件已经写出去了）
 */
function planFile(root: string, file: RenderedFile): PlannedFile {
  const segments = file.path.split('/')
  for (let count = 1; count < segments.length; count++) {
    const parent = segments.slice(0, count).join('/')
    const kind = kindOf(path.join(root, parent))
    if (kind === 'missing') return { ...file, status: 'create' }
    if (kind !== 'directory') return { ...file, status: 'conflict', blockedBy: parent }
  }
  const absolute = path.join(root, file.path)
  const kind = kindOf(absolute)
  if (kind === 'missing') return { ...file, status: 'create' }
  const isSame = kind === 'file' && readFileSync(absolute).equals(Buffer.from(file.content))
  return { ...file, status: isSame ? 'unchanged' : 'conflict' }
}

/** 符号链接看它指向的东西；指向的东西不存在时是 other，不是 missing：那里写不了新文件 */
function kindOf(absolute: string): 'missing' | 'directory' | 'file' | 'other' {
  const stats = statSync(absolute, { throwIfNoEntry: false })
  if (stats?.isDirectory()) return 'directory'
  if (stats?.isFile()) return 'file'
  return lstatSync(absolute, { throwIfNoEntry: false }) === undefined ? 'missing' : 'other'
}
