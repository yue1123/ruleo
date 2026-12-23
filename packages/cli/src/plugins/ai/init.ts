/** `pnpm ruleo ai init <团队仓库>`：接入，不写任何工具的文件 */

import path from 'node:path'
import { homedir } from 'node:os'
import { existsSync } from 'node:fs'
import { rm, rename } from 'node:fs/promises'

import type { Scope } from './tools.ts'
import type { AiConfig } from './state.ts'
import type { initArguments } from './index.ts'

import { withLock } from './lock.ts'
import { readTeam } from './team.ts'
import { redact } from './redact.ts'
import { requireRoles } from './roles.ts'
import { rejectEmpty } from './scopes.ts'
import { settingsResult } from './report.ts'
import { cloneTeamRepository } from './git.ts'
import { defineRun, UsageError, ruleoCommand } from '../../index.ts'
import { locate, readState, readConfig, writeConfig, teamRepositoryOf } from './state.ts'

export const run = defineRun<typeof initArguments>((context) => {
  rejectEmpty('团队仓库的 git 地址或本地路径', context.args.repo)
  return withLock(context, async () => {
    const { args, root, cwd } = context
    const scope: Scope = args.scope ?? (path.resolve(root) === homedir() ? 'user' : 'workspace')
    const location = locate(scope, root)
    const existing = await readConfig(location)
    if (existing !== undefined && args.force !== true) {
      throw new UsageError(
        `要换成 ${redact(args.repo)} 就加上 --force 重新 init；要同步内容运行 ${ruleoCommand()} ai pull：这里已经接入了 ${redact(existing.repo)}。`,
        { code: 'AI_ALREADY_INITIALIZED' },
      )
    }
    const state = await readState(location)
    // 本地路径记成绝对路径：以后从哪个目录 pull 都找得到
    const local = path.resolve(cwd, args.repo)
    const repository = existsSync(local) ? local : args.repo

    const roles = [...new Set(args.role)]
    // 先克隆到旁边、检查过再换上：失败时原来的接入不受影响
    const target = teamRepositoryOf(location)
    const incoming = `${target}.incoming`
    await rm(incoming, { recursive: true, force: true })
    await context.progress('克隆团队仓库', () => cloneTeamRepository(repository, incoming, context))
    try {
      const team = await readTeam(incoming)
      requireRoles(roles, team)
    } catch (error) {
      await rm(incoming, { recursive: true, force: true })
      throw error
    }
    await rm(target, { recursive: true, force: true })
    await rename(incoming, target)

    // 全新的接入：以前单独卸载过哪些工具不再算数
    const tools = args.tool.length === 0 ? undefined : [...new Set(args.tool)]
    const config: AiConfig = {
      version: 1,
      scope,
      repo: repository,
      ...(scope === 'workspace' && { root }),
      tools,
      ...(roles.length > 0 && { roles }),
    }
    await writeConfig(location, config)
    return settingsResult('init', { location, config }, state, context)
  })
})
