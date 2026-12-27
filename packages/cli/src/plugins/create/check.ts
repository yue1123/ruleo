/**
 * `ruleo upgrade-template --check`：只查模板有没有更新，不改文件。内核每天在后台运行一次的也是它：
 * 那时从家目录起，仓库、ref、提交都写在参数里，不读项目配置。
 */

import path from 'node:path'
import { existsSync } from 'node:fs'

import { chooseSource } from '@ruleo/templates'

import type { upgradeArguments } from './index.ts'
import type { Result, Context, TemplateStatus } from '../../index.ts'

import { ruleoCommand, unreachableHint } from '../../index.ts'
import { rethrowAs, createError, unreachableLead } from './errors.ts'

export async function checkTemplate(
  { args, config, cwd, root, updates, progress }: Context<typeof upgradeArguments>,
  from: string,
): Promise<Result> {
  const chosen = chooseSource(args, {
    configured: config.generate,
    recorded: config.template,
    cwd,
    root,
  })
  if (chosen.source === undefined) {
    throw createError(
      'NO_SOURCE',
      '加上 --source <模板仓库的 git 地址或本地目录>：ruleo.config.ts 的 template 里没有 source。',
    )
  }
  const local = path.resolve(chosen.base, chosen.source)
  const source = existsSync(local) ? local : chosen.source
  const status = await progress('查询模板仓库的最新版本', () =>
    query(() => updates.latestTemplate({ source, ref: chosen.ref, from })),
  )
  return { ok: true, data: status, text: describe(status) }
}

async function query(ask: () => Promise<TemplateStatus>): Promise<TemplateStatus> {
  try {
    return await ask()
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      const hint = unreachableHint('', { isTimedOut: true, target: '模板仓库' })
      throw createError(
        'FETCH_FAILED',
        `${hint ?? '检查网络后重试。'}\n等了半分钟没有回应。`,
        error,
      )
    }
    rethrowAs('FETCH_FAILED', error, unreachableLead(error))
  }
}

function describe({ from, to, compareUrl }: TemplateStatus): string {
  if (from.commit === to.commit) return `  已经是最新的模板了（${to.name}）`
  return [
    `  模板有更新：${from.name} → ${to.name}`,
    ...(compareUrl === undefined ? [] : [`  改了什么：${compareUrl}`]),
    `  升级请运行：${ruleoCommand()} upgrade-template`,
  ].join('\n')
}
