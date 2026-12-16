/**
 * 上下文里的 `updates`：正在运行的 ruleo 是哪个版本、最新的是哪个、改了什么。
 * 版本比较和起子进程用到时才加载，不拖慢每次启动。
 */

import path from 'node:path'
import { readFile } from 'node:fs/promises'
import { existsSync, realpathSync } from 'node:fs'

import type { Io } from '../io.ts'
import type { Updates, InstalledRuleo } from '../../api/context.ts'

import { readState, updateState, recordLatest } from './state.ts'

export interface UpdatesService extends Updates {
  /** 这次的命令查过最新版本或读过更新日志：它自己就在说版本的事，不用再提示 */
  isUsed: () => boolean
}

export function createUpdates(io: Io, cwd: string): UpdatesService {
  const usage = { isUsed: false }
  // 入口是 src/bin.ts 或 dist/bin.mjs，上两级都是包目录
  const directory = path.dirname(path.dirname(io.self.script))
  const current = (): Promise<InstalledRuleo> => readInstalled(io.self.script, directory, cwd)
  return {
    isUsed: () => usage.isUsed,
    current,
    latest: async () => {
      usage.isUsed = true
      const { name } = await current()
      const { queryLatest } = await import('./pnpm.ts')
      const latest = await queryLatest(name, installRoot(directory), io)
      await attempt(() => recordLatest(latest))
      return latest
    },
    isPnpmGlobal: async () => {
      const { name } = await current()
      const { isPnpmGlobal } = await import('./pnpm.ts')
      return isPnpmGlobal(name, directory, io)
    },
    changelog: async (since) => {
      usage.isUsed = true
      const { version } = await current()
      const markdown = await readChangelog(directory)
      if (markdown === undefined) return []
      const { releaseNotes } = await import('./changelog.ts')
      return releaseNotes(markdown, { since, current: version })
    },
    markSeen: async (since) => {
      const { version } = await current()
      const { gt } = await import('semver')
      const { seen } = await readState()
      // 中间隔着没看过的版本时不算：那几个的日志留给下一条命令显示
      if (seen === undefined || (gt(version, seen) && !gt(since, seen))) {
        await attempt(() => updateState({ seen: version }))
      }
    },
  }
}

/** 记不下来（家目录只读、磁盘满了）不影响这次的结果 */
async function attempt(record: () => Promise<void>): Promise<void> {
  try {
    await record()
  } catch {
    // 下次再记
  }
}

/** 没有、读不出来都是 undefined */
async function readChangelog(directory: string): Promise<string | undefined> {
  try {
    return await readFile(path.join(directory, 'CHANGELOG.md'), 'utf8')
  } catch {
    return undefined
  }
}

async function readInstalled(
  script: string,
  directory: string,
  cwd: string,
): Promise<InstalledRuleo> {
  const { name, version } = JSON.parse(
    await readFile(path.join(directory, 'package.json'), 'utf8'),
  ) as {
    name: string
    version: string
  }
  // 发布的产物是 .mjs；.ts 说明是在 ruleo 自己的仓库里直接跑源码
  if (script.endsWith('.ts')) return { name, version, install: 'source' }
  const project = findProject(name, directory, cwd)
  return project === undefined
    ? { name, version, install: 'global' }
    : { name, version, install: 'project', project }
}

/**
 * 从 cwd 往上，哪个项目的 node_modules 里装的就是这一份。都不是就先当成全局安装：
 * 每条命令都可能走到这里，问 pnpm 要多等几百毫秒。真要更新时再由 isPnpmGlobal 确认。
 */
function findProject(name: string, directory: string, cwd: string): string | undefined {
  for (let candidate = cwd; ; candidate = path.dirname(candidate)) {
    const installed = path.join(candidate, 'node_modules', name)
    if (existsSync(installed) && realpathSync(installed) === directory) return candidate
    if (candidate === path.dirname(candidate)) return undefined
  }
}

/** 最外层 node_modules 所在的目录：项目根目录，或 pnpm 的全局目录 */
function installRoot(directory: string): string {
  const [root = directory] = directory.split(`${path.sep}node_modules${path.sep}`, 1)
  return root
}
