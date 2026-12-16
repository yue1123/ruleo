/** `ruleo self-update`：更新交给 `pnpm add -g`，更新日志由装好的新版本自己给出 */

import { gt } from 'semver'
import { homedir } from 'node:os'

import type { selfUpdateArguments } from './index.ts'
import type { Result, Context } from '../../index.ts'

import { defineRun, UsageError } from '../../index.ts'

type UpdateContext = Context<typeof selfUpdateArguments>

export const run = defineRun<typeof selfUpdateArguments>(async (context) => {
  const { args, mode, self, updates } = context
  const installed = await updates.current()
  const { name, version, install } = installed
  if (args.check !== true && mode.json) {
    throw new UsageError('--json 只和 --check 一起用；要更新就去掉 --json。', {
      code: 'SELF_UPDATE_JSON',
    })
  }
  if (install === 'source') {
    throw new UsageError('在 ruleo 的仓库里用 git pull 更新：现在运行的是源码，不是安装的版本。', {
      code: 'SELF_UPDATE_SOURCE',
    })
  }

  const latest = await updates.latest()
  const data = { current: version, latest, install }
  if (!gt(latest, version)) return { ok: true, data, text: `${version} 已经是最新版本。` }
  if (args.check === true) return { ok: true, data, text: `有新版本：${version} → ${latest}` }
  if (installed.install === 'project') {
    // 版本写在项目的 package.json 和 lockfile 里，改了影响整个团队，不代替使用者改
    throw new UsageError(
      `在 ${installed.project} 里运行 pnpm update ${name}@${latest}：ruleo 装在这个项目里，更新会改它的 package.json 和 lockfile。`,
      { code: 'SELF_UPDATE_IN_PROJECT' },
    )
  }
  if (!(await updates.isPnpmGlobal())) {
    throw new UsageError(
      `用当初安装它的方式更新，如 npm install -g ${name}@${latest}：正在运行的 ruleo 不是 pnpm 全局安装的（${self.script}），用 pnpm 更新会另装一份。`,
      { code: 'SELF_UPDATE_NOT_PNPM' },
    )
  }
  return updateGlobal(context, { name, from: version, to: latest })
})

/**
 * 都从家目录起：在项目里运行时，pnpm 会换成项目 `packageManager` 写的版本，全局目录可能就不是同一个了。
 * 装完以后旧版本的文件可能已经删掉，后面不能再动态加载自己的模块。
 */
async function updateGlobal(
  { log, foreground }: UpdateContext,
  { name, from, to }: { name: string; from: string; to: string },
): Promise<Result> {
  const cwd = homedir()
  const parameters = ['add', '--global', `${name}@${to}`]
  log.info(`$ pnpm ${parameters.join(' ')}`)
  const code = await foreground('pnpm', parameters, { cwd })
  if (code !== 0) {
    // 发布时间的限制是使用者自己设的安全设置，不代替他绕过
    log.warn(
      `没有更新，原因见上面 pnpm 的输出。如果是因为刚发布不久（minimumReleaseAge），过了你设的时间再运行，或把 ${name} 加进 minimumReleaseAgeExclude。`,
    )
    return { ok: false, exitCode: code }
  }
  log.info(`\nruleo 已更新：${from} → ${to}\n`)
  // 日志显示不出来不算更新失败
  try {
    await foreground('ruleo', ['changelog', '--since', from], { cwd })
  } catch {
    log.warn('PATH 里找不到 ruleo，看不到更新日志：运行 pnpm setup 再打开一个新终端。')
  }
  return { ok: true, exitCode: 0 }
}
