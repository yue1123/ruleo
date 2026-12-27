/**
 * 命令结束以后在结果后面补一段：刚更新过就给出更新日志，有新版本就提示怎么更新。
 *
 * 照 pnpm 的节奏，一天查一次、一天最多提示一次。和 pnpm 不同的是查询放在后台进程里，这次只用上次查到的结果：
 * ruleo 的命令大多几十毫秒就结束，查一次要一秒左右，等它的话每天总有一条命令突然变慢。
 */

import { styleText } from 'node:util'

import type { Paint } from './box.ts'
import type { UpdateState } from './state.ts'
import type { Updates, InstalledRuleo } from '../../api/context.ts'

import { box } from './box.ts'
import { readState, readLatest, updateState } from './state.ts'

export const DAY = 24 * 60 * 60 * 1000

export interface NoticeOptions {
  updates: Updates
  /** 在后台查一次最新版本，不等它 */
  checkInBackground: () => void
  /** 终端有几列 */
  columns: number | undefined
  isColored: boolean
}

/** 没什么要说时是 undefined */
export async function updateNotice({
  updates,
  checkInBackground,
  columns,
  isColored,
}: NoticeOptions): Promise<string | undefined> {
  const [installed, { checkedAt, notifiedAt, seen }] = await Promise.all([
    updates.current(),
    readState(),
  ])
  // 源码 git pull 更新；临时运行的下次写上版本就是新的，都不用提示
  if (installed.install === 'source' || installed.install === 'temporary') return undefined
  const now = Date.now()
  const time = new Date(now).toISOString()
  const isCheckDue = isDue(checkedAt, now)
  const isUpdated = seen !== undefined && (await isNewer(installed.version, seen))
  const latest = isUpdated ? undefined : await readLatest()
  const isNoticeDue =
    latest !== undefined && isDue(notifiedAt, now) && (await isNewer(latest, installed.version))
  const paint: Paint = (color, text) =>
    isColored ? styleText(color, text, { validateStream: false }) : text

  // 先备好要说的再记下：中途出错时不能已经记成说过了
  const text = isUpdated
    ? await updatedText(seen, installed.version, updates)
    : isNoticeDue
      ? box(await availableLines(installed, latest, { updates, paint }), { columns, paint })
      : undefined

  const changes: UpdateState = {
    ...(isCheckDue && { checkedAt: time }),
    ...(isNoticeDue && { notifiedAt: time }),
    // 第一次运行：只记下版本，不算更新
    ...((isUpdated || seen === undefined) && { seen: installed.version }),
  }
  // 记下以后才说、才去查：记不下来时抛错、什么都不做，不然每条命令都会再查一次、再提示一次
  if (Object.keys(changes).length > 0) await updateState(changes)
  if (isCheckDue) checkInBackground()
  return text
}

/** 时间读不出来、比现在还晚（改过系统时间）都算到期 */
export function isDue(last: string | undefined, now: number): boolean {
  const elapsed = now - Date.parse(last ?? '')
  return !(elapsed >= 0 && elapsed < DAY)
}

/** 绝大多数时候两个版本一样，不用为此加载 semver：每条命令都会走到这里，加载它要 2 毫秒 */
async function isNewer(version: string, other: string): Promise<boolean> {
  if (version === other) return false
  const { default: gt } = await import('semver/functions/gt.js')
  return gt(version, other)
}

async function updatedText(from: string, to: string, updates: Updates): Promise<string> {
  const notes = await updates.changelog(from)
  return [`ruleo 已更新：${from} → ${to}`, ...notes.map(({ text }) => text)].join('\n\n')
}

/** 用词和颜色照 pnpm：旧版本红、新版本绿、命令洋红 */
async function availableLines(
  installed: InstalledRuleo,
  latest: string,
  { updates, paint }: { updates: Updates; paint: Paint },
): Promise<string[]> {
  const title = `ruleo 有新版本！${paint('red', installed.version)} → ${paint('green', latest)}`
  if (installed.install === 'project') {
    // 路径可能很长，命令单独一行
    const command = `pnpm update ${installed.name}@${latest}`
    return [title, `更新请在 ${installed.project} 里运行：`, paint('magenta', command)]
  }
  // 别的包管理器装的，给出它自己的命令；pnpm 装的、认不出来的交给 self-update，它会再问 pnpm，更新或说明怎么办
  const command = (await updates.updateCommand(latest)) ?? 'ruleo self-update'
  return [title, `更新请运行：${paint('magenta', command)}`]
}
