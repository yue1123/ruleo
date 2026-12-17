/**
 * 两条子命令共用的：拉取模板仓库 → 读 generators.json → 合进 ruleo.config.ts 的名字规则。
 * 拉取到的是临时目录，用完要删，所以只能经 withGenerators 在回调里用。
 */

import path from 'node:path'
import { existsSync } from 'node:fs'

import type { FetchedSource } from '@ruleo/create'

import { CreateError, fetchSource, DEFAULT_SOURCE } from '@ruleo/create'

import type { Generator } from './types.ts'
import type { Context } from '../../index.ts'

import { readGenerators } from './manifest.ts'
import { rejectEmpty, generateError } from './errors.ts'
import { withProjectNames, unknownGenerators } from './project-names.ts'

/** 两条子命令都有的上下文和参数 */
type SourceContext = Pick<Context, 'config' | 'cwd' | 'log' | 'progress' | 'root' | 'signal'> & {
  args: { source?: string; ref?: string }
}

/** 拉取模板仓库，把生成器和拉取结果交给 use；use 完成（或抛错）之后删掉临时目录 */
export async function withGenerators<Value>(
  context: SourceContext,
  use: (generators: Generator[], fetched: FetchedSource) => Promise<Value> | Value,
): Promise<Value> {
  const fetched = await fetchTemplates(context)
  try {
    const generators = applyProjectNames(readGenerators(fetched.directory), context)
    // await 在 try 里：临时目录要等读完模板才删
    return await use(generators, fetched)
  } finally {
    fetched.cleanup()
  }
}

/** 来源：--source / --ref，其次 ruleo.config.ts 的 generate，最后是 @ruleo/create 默认的模板仓库 */
async function fetchTemplates({
  args,
  config,
  cwd,
  root,
  signal,
  progress,
}: SourceContext): Promise<FetchedSource> {
  rejectEmpty('source', args.source)
  rejectEmpty('ref', args.ref)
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
    // await 在 try 里：拉取失败要在这里换成带 code 的报错
    return await progress('拉取模板仓库', () =>
      fetchSource(localOrRemote(source, base), args.ref ?? configured?.ref, { signal }),
    )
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

/**
 * 合进项目的名字规则。规则里有模板仓库没有的生成器时报错（多半是写错了）；临时换了 --source 时只提醒：
 * 规则是照配置里的仓库写的，换一个仓库对不上很正常，照着报错去改反而会改坏配置
 */
function applyProjectNames(
  generators: Generator[],
  { args, config, log }: SourceContext,
): Generator[] {
  const rules = config.generate?.names
  const unknown = unknownGenerators(generators, rules)
  if (args.source === undefined && unknown[0] !== undefined) {
    const known = generators.map((generator) => generator.generator)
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
  return withProjectNames(generators, rules)
}
