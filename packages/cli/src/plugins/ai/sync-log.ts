/**
 * 自动同步的记录：上次什么时候拉取过（隔多久再拉），以及 `~/.ruleo/ai/auto-sync.log`——后台运行没有地方输出，
 * 做了什么、为什么没做都写在这里。
 */

import path from 'node:path'
import { readFile, appendFile } from 'node:fs/promises'

import type { ScopeLocation } from './state.ts'

import { aiHome } from './state.ts'
import { writeJson, tryReadJson, writeFileSafely } from './files.ts'

/** 拉取成功后多久之内不再拉，失败后多久之内不重试（毫秒） */
const FRESH = 10 * 60 * 1000
const BACKOFF = 60 * 1000
/** 日志超过 MAX_LINES 行时只留最后 KEPT_LINES 行 */
const MAX_LINES = 400
const KEPT_LINES = 200

interface LastSync {
  at: number
  isOk: boolean
}

function lastSyncFile({ directory }: ScopeLocation): string {
  return path.join(directory, 'last-sync.json')
}

export async function recordSync(location: ScopeLocation, isOk: boolean): Promise<void> {
  await writeJson(lastSyncFile(location), { at: Date.now(), isOk })
}

/** 刚拉取过、或者刚失败过：这次不用拉 */
export async function isRecentlySynced(location: ScopeLocation): Promise<boolean> {
  // 没拉取过，或者文件坏了：当作没拉取过
  const last = (await tryReadJson(lastSyncFile(location))) as LastSync | undefined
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
  const time = new Date().toISOString()
  const added = messages.map((message) => `${time}  ${message.replaceAll(/\s*\n\s*/gu, ' | ')}`)
  // git 的报错里可能有团队仓库的地址：只给自己看。写日志时没有拿锁，几个会话会同时写：接在末尾，谁的都不会盖掉
  await appendFile(logFile(), `${added.join('\n')}\n`, { mode: 0o600 })
  const content = await readFile(logFile(), 'utf8')
  const lines = content.split('\n').filter((line) => line !== '')
  if (lines.length <= MAX_LINES) return
  await writeFileSafely(logFile(), `${lines.slice(-KEPT_LINES).join('\n')}\n`)
}
