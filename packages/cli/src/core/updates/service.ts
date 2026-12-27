/**
 * 上下文里的 `updates`：正在运行的 ruleo 是哪个版本、最新的是哪个、改了什么。
 * 版本比较和起子进程用到时才加载，不拖慢每次启动。
 */

import path from 'node:path'
import { readFile } from 'node:fs/promises'
import { arch, release, platform } from 'node:os'
import { existsSync, realpathSync } from 'node:fs'

import type { Io } from '../io.ts'
import type { Updates, InstallKind, InstalledRuleo, BugEnvironment } from '../../api/context.ts'

import { ownPackage } from './package.ts'
import { readState, updateState, recordLatest } from './state.ts'
import { latestQueries, globalInstall, globalUpdateCommand } from './install.ts'

export interface UpdatesService extends Updates {
  /** 这次的命令查过最新版本或读过更新日志：它自己就在说版本的事，不用再提示 */
  isUsed: () => boolean
}

export function createUpdates(io: Io, cwd: string): UpdatesService {
  const usage = { isUsed: false }
  // 入口是 src/bin.ts 或 dist/bin.mjs，上两级都是包目录
  const directory = path.dirname(path.dirname(io.self.script))
  // 一次运行里不会变：每个方法都要用，只读一次 package.json、只往上找一次项目
  let installed: Promise<InstalledRuleo> | undefined
  const current = (): Promise<InstalledRuleo> => {
    installed ??= readInstalledLater(io.self.script, cwd)
    return installed
  }
  return {
    isUsed: () => usage.isUsed,
    current,
    latest: async () => {
      usage.isUsed = true
      const { name } = await current()
      const { queryLatest } = await import('./latest.ts')
      const latest = await queryLatest(latestQueries(directory, name), installRoot(directory), io)
      await attempt(() => recordLatest(latest))
      return latest
    },
    latestTemplate: async (query) => {
      usage.isUsed = true
      const { queryTemplate } = await import('./template.ts')
      return queryTemplate(query, io)
    },
    updateCommand: async (version) => {
      const { name, install } = await current()
      return install === 'global' ? globalUpdateCommand(directory, { name, version }) : undefined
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

/** 读出错时是一个 rejected 的 Promise。不用 Promise.try：Node 22 和 TS 的 lib 里还没有 */
async function readInstalledLater(script: string, cwd: string): Promise<InstalledRuleo> {
  await Promise.resolve()
  return readInstalled(script, cwd)
}

function readInstalled(script: string, cwd: string): InstalledRuleo {
  // 和报错的文档链接共用一次读取
  const { name, version } = ownPackage(script)
  return { name, version, ...detectInstall(script, cwd, name) }
}

/**
 * 整理 issue 用的环境信息（还没脱敏）：记下报错和 `ruleo bug` 共用。
 * 同步就能拿到：没接住的异常报完进程马上退出，等不了异步。认不出怎么装的时没有 `install`
 */
export function bugEnvironment(script: string, cwd: string): BugEnvironment {
  const { name, version } = ownPackage(script)
  const system = { version, node: process.version, os: `${platform()} ${release()} ${arch()}` }
  try {
    return { ...system, install: detectInstall(script, realpathSync(cwd), name) }
  } catch {
    return system
  }
}

/**
 * 怎么装的。只看路径，同步就能认出：内核记报错时也用它，那时进程马上要退出，等不了异步。
 * `script` 是入口脚本（`self.script`），`name` 是包名
 */
function detectInstall(script: string, cwd: string, name: string): InstallKind {
  // 发布的产物是 .mjs；.ts 说明是在 ruleo 自己的仓库里直接跑源码
  if (script.endsWith('.ts')) return { install: 'source' }
  // 入口是 src/bin.ts 或 dist/bin.mjs，上两级都是包目录
  const directory = path.dirname(path.dirname(script))
  const global = globalInstall(directory)
  // 认不出的全局安装，可能是在项目外面直接运行了项目里装的那一份（node_modules/.bin/ruleo）
  const project =
    findProject(name, directory, cwd) ??
    (global.install === 'global' && global.manager === undefined
      ? ownerProject(name, directory)
      : undefined)
  return project === undefined ? global : { install: 'project', project }
}

/** 包目录所在的项目：最外层 node_modules 的上一级有 package.json，它的 node_modules 里装的就是这一份 */
function ownerProject(name: string, directory: string): string | undefined {
  const root = installRoot(directory)
  if (root === directory || !existsSync(path.join(root, 'package.json'))) return undefined
  return isInstalledAt(root, name, directory) ? root : undefined
}

function isInstalledAt(root: string, name: string, directory: string): boolean {
  const installed = path.join(root, 'node_modules', name)
  return existsSync(installed) && realpathSync(installed) === directory
}

/**
 * 从 cwd 往上，哪个项目的 node_modules 里装的就是这一份。都不是就是全局安装（或临时运行），
 * 是哪个包管理器装的按路径认（install.ts）。
 */
function findProject(name: string, directory: string, cwd: string): string | undefined {
  for (let candidate = cwd; ; candidate = path.dirname(candidate)) {
    if (isInstalledAt(candidate, name, directory)) return candidate
    if (candidate === path.dirname(candidate)) return undefined
  }
}

/** 最外层 node_modules 所在的目录：项目根目录，或 pnpm 的全局目录 */
function installRoot(directory: string): string {
  const [root = directory] = directory.split(`${path.sep}node_modules${path.sep}`, 1)
  return root
}
