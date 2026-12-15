/**
 * 自动同步的记录：上次什么时候拉取过（隔多久再拉），以及 `~/.ruleo/ai/auto-sync.log`——后台运行没有地方输出，
 * 做了什么、为什么没做都写在这里。
 */

import path from 'node:path'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

import type { ScopeLocation } from './state.ts'

import { aiHome } from './state.ts'

/** 拉取成功后多久之内不再拉，失败后多久之内不重试（毫秒） */
const FRESH = 10 * 60 * 1000
const BACKOFF = 60 * 1000
/** 日志只留最后这些行 */
const MAX_LINES = 200

interface LastSync {
  at: number
  isOk: boolean
}

function lastSyncFile({ directory }: ScopeLocation): string {
  return path.join(directory, 'last-sync.json')
}

async function readLastSync(location: ScopeLocation): Promise<LastSync | undefined> {
  try {
    return JSON.parse(await readFile(lastSyncFile(location), 'utf8')) as LastSync
  } catch {
    // 没拉取过，或者文件坏了：当作没拉取过
    return undefined
  }
}

export async function recordSync(location: ScopeLocation, isOk: boolean): Promise<void> {
  await mkdir(location.directory, { recursive: true })
  await writeFile(lastSyncFile(location), `${JSON.stringify({ at: Date.now(), isOk })}\n`)
}

/** 刚拉取过、或者刚失败过：这次不用拉 */
export async function isRecentlySynced(location: ScopeLocation): Promise<boolean> {
  const last = await readLastSync(location)
  if (last === undefined) return false
  const elapsed = Date.now() - last.at
  // 时钟往回调过时 elapsed 是负的：照常拉
  return elapsed >= 0 && elapsed < (last.isOk ? FRESH : BACKOFF)
}

export function logFile(): string {
  return path.join(aiHome(), 'auto-sync.log')
}

export async function appendLog(messages: string[]): Promise<void> {
  if (messages.length === 0) return
  const before = existsSync(logFile()) ? await readFile(logFile(), 'utf8') : ''
  const time = new Date().toISOString()
  const added = messages.map((message) => `${time}  ${message.replaceAll(/\s*\n\s*/gu, ' | ')}`)
  const lines = [...before.split('\n').filter((line) => line !== ''), ...added]
  // git 的报错里可能有团队仓库的地址：只给自己看
  await writeFile(logFile(), `${lines.slice(-MAX_LINES).join('\n')}\n`, { mode: 0o600 })
}
