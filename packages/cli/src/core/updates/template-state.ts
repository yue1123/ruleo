/**
 * 项目模板的更新检查记下的东西，和 ruleo 自己的放在一起（state.ts），一样分成前台、后台各写一个文件：
 *
 *   template-state.json    前台的命令写：每个版本上次检查的时间、每个项目上次提示的时间
 *   template-latest.json   检查写：查到的结果
 *
 * 结果按「哪个仓库的哪个 ref，从哪个提交」记（keyOf）：升级了、拉到了同事的升级以后提交就变了，
 * 旧的结果自然对不上，不会把已经升上来的又提示一遍。
 */

import type { TemplateQuery, TemplateStatus } from '../../api/context.ts'

import { DAY, isDue } from './notice.ts'
import { isRecord } from '../../api/guards.ts'
import { read, write, fileOf } from './state.ts'

export interface TemplateState {
  /** keyOf(…) → 上次开始检查的时间（ISO）。检查失败也算 */
  checked: Record<string, string>
  /** 项目根目录 → 上次提示的时间（ISO） */
  notified: Record<string, string>
}

/** 查到的结果留多久：还在用的项目每天都会刷新 */
const KEPT = 30 * DAY

export function keyOf({ source, ref: reference = '', from }: TemplateQuery): string {
  return `${source}#${reference}@${from}`
}

/** 过了一天的不留：和没有记过一样，删掉的项目也就不会一直占着 */
export async function readTemplateState(now: number): Promise<TemplateState> {
  const { checked, notified } = await read(fileOf('template-state'))
  const recent = (times: unknown): Record<string, string> =>
    Object.fromEntries(
      Object.entries(isRecord(times) ? times : {}).filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string' && !isDue(entry[1], now),
      ),
    )
  return { checked: recent(checked), notified: recent(notified) }
}

export async function writeTemplateState(state: TemplateState): Promise<void> {
  await write(fileOf('template-state'), state)
}

/** 上次查到的，没查到过、读不出来时 undefined */
export async function readTemplateStatus(key: string): Promise<TemplateStatus | undefined> {
  const recorded = await read(fileOf('template-latest'))
  const found = recorded[key]
  if (!isRecord(found)) return undefined
  const { from, to, compareUrl } = found
  if (!isVersion(from) || !isVersion(to)) return undefined
  return { from, to, ...(typeof compareUrl === 'string' && { compareUrl }) }
}

export async function recordTemplateStatus(key: string, status: TemplateStatus): Promise<void> {
  const now = Date.now()
  const kept = Object.entries(await read(fileOf('template-latest'))).filter(
    ([, value]) =>
      isRecord(value) && typeof value.at === 'string' && now - Date.parse(value.at) < KEPT,
  )
  await write(fileOf('template-latest'), {
    ...Object.fromEntries(kept),
    [key]: { at: new Date(now).toISOString(), ...status },
  })
}

function isVersion(value: unknown): value is TemplateStatus['to'] {
  return isRecord(value) && typeof value.commit === 'string' && typeof value.name === 'string'
}
