/**
 * `pnpm ruleo generate new <生成器> <名字>`：算出要生成的文件再写入（`--patch` 时输出补丁）。
 *
 * 写到哪个包在 target.ts，渲染出哪些文件在 plan.ts（纯函数），和磁盘比较、写入在 disk.ts。
 * 只写新文件：已存在且内容相同的跳过，内容不同的算冲突。先看完全部文件再写，有冲突时一个都不写，所以重复运行总是收敛到同一个结果。
 */

import path from 'node:path'
import { statSync, readFileSync } from 'node:fs'

import type { FetchedSource } from '@ruleo/templates'

import { TemplateError, listTemplateFiles } from '@ruleo/templates'

import type { PlannedFile } from './plan.ts'
import type { newArguments } from './index.ts'
import type { TemplateFile } from './template.ts'
import type { Result, Context } from '../../index.ts'
import type { Generator, GenerateData } from './types.ts'

import { renderFiles } from './plan.ts'
import { createPatch } from './patch.ts'
import { chooseTarget } from './target.ts'
import { defineRun } from '../../index.ts'
import { MANIFEST_FILE } from './manifest.ts'
import { withGenerators } from './repository.ts'
import { resolveVariables } from './variables.ts'
import { planFile, writeNewFile } from './disk.ts'
import { createStyle, formatFiles } from './report.ts'
import { rejectEmpty, generateError } from './errors.ts'

type NewContext = Context<typeof newArguments>

const CONFLICT = '换一个名字，或先删掉、挪走这个文件：它已经存在，内容和要生成的不一样。'
/** 冲突可能有好几个，「一个都没写」只在正文里说一次 */
const NOTHING_WRITTEN = '有冲突，这次一个文件都没写。'

export const run = defineRun<typeof newArguments>((context) => {
  rejectEmpty('package', context.args.package)
  return withGenerators(context, (generators, fetched) =>
    generate(context, findGenerator(generators, context.args.generator), fetched),
  )
})

async function generate(
  context: NewContext,
  generator: Generator,
  fetched: FetchedSource,
): Promise<Result> {
  const { args, root, mode, log } = context
  const variables = resolveVariables(generator, args.name, args.set)
  const target = await chooseTarget(context, generator)
  const rendered = renderFiles(
    readTemplates(fetched, generator.generator, target.directory),
    variables,
    target.base,
  )
  const planned = rendered.map((file) => planFile(root, target.base, file))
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
    return { ok: true, data, ...(created.length > 0 && { patch: createPatch(root, created) }) }
  for (const file of created) writeNewFile(root, file)
  return { ok: true, data, text: formatFiles(planned, createStyle(mode.color)) }
}

function conflictMessage({ blockedBy, outside }: PlannedFile): string {
  if (outside !== undefined) {
    return `换一个名字，或先挪走、改掉这个符号链接：${outside.directory} 指到了仓库外面（${outside.target}）。`
  }
  return blockedBy === undefined
    ? CONFLICT
    : `换一个名字，或先挪走 ${blockedBy}：它不是目录，这个文件放不进去。`
}

function findGenerator(generators: Generator[], name: string): Generator {
  const found = generators.find((generator) => generator.generator === name)
  if (found !== undefined) return found
  const names = generators.map((generator) => generator.generator)
  throw generateError(
    'UNKNOWN_GENERATOR',
    `把 ${name} 换成 ${names.join('、')} 中的一个：模板仓库的 ${MANIFEST_FILE} 里没有这个生成器，pnpm ruleo generate list 列出全部生成器和用法。`,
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
  return files.map((file) => {
    const absolute = path.join(fetched.directory, directory, file)
    return {
      path: file,
      source: `${directory}/${file}`,
      content: decode(readFileSync(absolute)),
      isExecutable: (statSync(absolute).mode & 0o111) !== 0,
    }
  })
}

function listTemplates(fetched: FetchedSource, generator: string, directory: string): string[] {
  try {
    return listTemplateFiles(fetched.directory, directory, `生成器 ${generator}`, fetched.files)
  } catch (error) {
    if (!(error instanceof TemplateError)) throw error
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
