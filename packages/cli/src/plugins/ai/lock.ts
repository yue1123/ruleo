/**
 * `~/.ruleo/ai/lock`：会写文件的子命令同一时间只跑一个（几个会话同时启动，或者自动同步时你正好在手动 pull）。
 * 几个范围共用一把：hook 的脚本目录、主检出里的 hook 配置是几个范围共用的。
 *
 * 持有的人每隔几秒更新一次锁的修改时间，很久没更新就是进程已经没了，可以回收；
 * 不看进程号，进程号会被别的进程重用。
 */

import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { rm, stat, mkdir, rename, utimes, writeFile } from 'node:fs/promises'

import type { AiContext } from './scopes.ts'

import { aiHome } from './state.ts'
import { tryReadText } from './files.ts'
import { UsageError } from '../../index.ts'

/** 持有的人多久更新一次，多久没更新算已经没了（毫秒） */
const HEARTBEAT = 2000
const STALE = 15_000
/** 最多等多久、多久看一次（毫秒） */
const WAIT = 30_000
const RETRY = 100

function lockFile(): string {
  return path.join(aiHome(), 'lock')
}

/** 拿着锁执行；别人拿着时等一会儿，还等不到就报错 */
export async function withLock<Value>(
  { progress }: Pick<AiContext, 'progress'>,
  execute: () => Promise<Value>,
): Promise<Value> {
  const deadline = Date.now() + WAIT
  const token =
    (await acquire()) ??
    (await progress('等另一个 ruleo ai 结束', () => waitForLock(deadline), { waiting: true }))
  const heartbeat = setInterval(() => void touch(), HEARTBEAT)
  heartbeat.unref()
  try {
    return await execute()
  } finally {
    clearInterval(heartbeat)
    if ((await tryReadText(lockFile())) === token) await rm(lockFile(), { force: true })
  }
}

async function waitForLock(deadline: number): Promise<string> {
  let token: string | undefined
  while (token === undefined) {
    if (Date.now() > deadline) {
      throw new UsageError(
        `等另一个 ruleo ai 结束后重试：它已经运行了半分钟以上（确定没有别的在运行，就删掉 ${lockFile()}）。`,
        { code: 'AI_BUSY' },
      )
    }
    await sleep(RETRY)
    token = await acquire()
  }
  return token
}

async function touch(): Promise<void> {
  try {
    const now = new Date()
    await utimes(lockFile(), now, now)
  } catch {
    // 锁被人手动删了：照常做完，不为它失败
  }
}

async function acquire(): Promise<string | undefined> {
  const token = randomUUID()
  // 团队仓库的地址里可能有 token，团队的内容也不一定能给这台机器上的别人看
  await mkdir(aiHome(), { recursive: true, mode: 0o700 })
  if (await isPlaced(token)) return token
  if (!(await isStale(lockFile()))) return undefined
  await reclaim()
  return (await isPlaced(token)) ? token : undefined
}

async function isPlaced(token: string): Promise<boolean> {
  try {
    // eslint-disable-next-line cli/ai-no-write-file -- 占锁靠 wx：已经有这个文件就失败，先写旁边再改名会盖掉别人的锁
    await writeFile(lockFile(), token, { flag: 'wx' })
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false
    throw error
  }
}

async function isStale(file: string): Promise<boolean> {
  try {
    const { mtimeMs } = await stat(file)
    return Date.now() - mtimeMs > STALE
  } catch {
    return false
  }
}

/** 两个人同时发现锁过期时，只挪走过期的那一把：挪错了（别人刚放上的）就放回去 */
async function reclaim(): Promise<void> {
  const moved = `${lockFile()}.stale-${randomUUID()}`
  try {
    await rename(lockFile(), moved)
  } catch {
    return
  }
  const token = await tryReadText(moved)
  if (token !== undefined && !(await isStale(moved))) await isPlaced(token)
  await rm(moved, { force: true })
}
