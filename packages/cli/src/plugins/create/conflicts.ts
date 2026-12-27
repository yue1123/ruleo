/**
 * 升级留下的冲突怎么交出去。冲突登记在 git 里（@ruleo/templates 的 conflicts.ts），`upgrade-template --conflicts` 随时能读回来，
 * 所以人只要把一句话发给 AI：不用转述报错，隔天、换一个 AI 工具都能接着处理。
 */

import type { OpenConflict } from '@ruleo/templates'

import { isMerging, openConflicts } from '@ruleo/templates'

import type { Result, Context } from '../../index.ts'
import type { CreateOptions, upgradeArguments } from './index.ts'

import { shouldCopy } from './prompts.ts'
import { createError, asCreateError } from './errors.ts'
import { ruleoCommand, copyToClipboard } from '../../index.ts'

type UpgradeContext = Context<typeof upgradeArguments, CreateOptions | undefined>

/** `--conflicts`：不改文件。还有没处理完的时退出码是 1 */
export async function listConflicts({ root, signal }: UpgradeContext): Promise<Result> {
  if (await isMerging(root, signal)) {
    throw createError(
      'UNRESOLVED',
      '按 git 的提示处理完再运行：正在进行 git merge、rebase 或 cherry-pick，现在的冲突不是升级模板留下的。',
    )
  }
  const files = await asCreateError('UPGRADE_FAILED', () => openConflicts(root, signal))
  if (files.length === 0) return { ok: true, data: { files }, text: '  没有还没处理完的冲突。' }
  return { ok: false, data: { files }, text: render(files) }
}

/** 给 agent 的：每处冲突两边各是什么，怎么处理。一个都没登记上时（路径上有符号链接）是空的 */
export async function describeConflicts(root: string, signal: AbortSignal): Promise<string> {
  const files = await asCreateError('UPGRADE_FAILED', () => openConflicts(root, signal))
  return files.length === 0 ? '' : render(files)
}

/** 给终端前的人的：一句能发给 AI 的话，要的话放进剪贴板 */
export async function handOver(
  { terminal, signal, env, options }: UpgradeContext,
  count: number,
): Promise<string> {
  const sentence = `处理模板升级的冲突，先运行 ${ruleoCommand()} upgrade-template --conflicts`
  const isWanted = terminal !== undefined && (await shouldCopy({ terminal, signal }, count))
  const copied = isWanted
    ? await (options?.copy ?? copyToClipboard)(sentence, { terminal, env })
    : undefined
  return [
    `  交给 AI 处理，把这句话发给它${copied === 'command' ? '（已经复制到剪贴板）' : ''}`,
    `    ${sentence}`,
    '',
    '  自己处理',
    '    在编辑器里合并，处理好一个就 git add 一个',
  ].join('\n')
}

function render(files: readonly OpenConflict[]): string {
  return [
    `  还有 ${String(files.length)} 个文件冲突没处理完，都处理完才能提交`,
    '',
    ...files.flatMap((conflict) => [...describe(conflict), '']),
    '  怎么处理',
    '    - 留着项目自己的改动，再补上模板的更新；说不准要哪边时停下来问用户，不要猜',
    '    - 处理好一个就 git add 一个，再运行一次本命令看还剩哪些',
    '    - 都处理完以后运行 pnpm install，再跑一次项目的完整检查',
    '    - 不要自己提交：升级会改到 lint、hooks 这些关键配置，先告诉用户每处冲突选了什么',
  ].join('\n')
}

function describe({ path: file, kind, excerpt = '', keys = [] }: OpenConflict): string[] {
  switch (kind) {
    case 'text': {
      return [`  ${file}  两边改了同一处，文件里写着冲突标记，处理完要删掉`, ...indent(excerpt)]
    }
    case 'package.json': {
      return [
        `  ${file}  两边改了同一个键，现在留着项目的`,
        ...keys.flatMap(({ key = '', base, template, reason }) => [
          `    ${key}：${reason}`,
          ...(base === undefined || template === undefined ? [] : [`      原来的模板是 ${base}`]),
        ]),
      ]
    }
    case 'added': {
      return [
        `  ${file}  模板新加了它，项目里已经有一个内容不同的，现在留着项目的。模板的是：`,
        ...indent(excerpt),
      ]
    }
    case 'deleted': {
      return [`  ${file}  模板删掉了它，项目里改过，现在留着。还要用就 git add，不用了就 git rm`]
    }
    case 'generated': {
      return [`  ${file}  它是工具生成的，不要手工合并：重新生成一次，再 git add`]
    }
    case 'binary': {
      return [
        `  ${file}  两边都改了这个二进制文件，现在留着项目的。要模板的就 git checkout --theirs，再 git add`,
      ]
    }
  }
}

function indent(text: string): string[] {
  return text
    .replace(/\n$/u, '')
    .split('\n')
    .map((line) => (line === '' ? '' : `    ${line}`))
}
