/**
 * 命令结束以后提示项目的模板有更新：从哪个版本到哪个版本、改了什么的链接、怎么升级。升不升由使用者决定。
 *
 * 节奏和 ruleo 自己的新版本提示（notice.ts）一样：一天在后台查一次、一天最多提示一次，这次只用上次查到的结果。
 */

import path from 'node:path'
import { existsSync } from 'node:fs'
import { styleText } from 'node:util'

import type { Paint } from './box.ts'
import type { ProjectConfig } from '../../api/plugin.ts'
import type { TemplateQuery, TemplateStatus } from '../../api/context.ts'

import { box } from './box.ts'
import { ruleoCommand } from '../../api/ruleo-command.ts'
import {
  keyOf,
  readTemplateState,
  readTemplateStatus,
  writeTemplateState,
} from './template-state.ts'

export interface TemplateNoticeOptions {
  config: ProjectConfig
  /** 项目根目录 */
  root: string
  /** 在后台查一次，不等它 */
  checkInBackground: (query: TemplateQuery) => void
  /** 终端有几列 */
  columns: number | undefined
  isColored: boolean
}

/** 没什么要说时是 undefined */
export async function templateNotice({
  config,
  root,
  checkInBackground,
  columns,
  isColored,
}: TemplateNoticeOptions): Promise<string | undefined> {
  const query = trackedTemplate(config, root)
  if (query === undefined || config.template === undefined) return undefined
  const now = Date.now()
  const time = new Date(now).toISOString()
  const key = keyOf(query)
  const [state, status] = await Promise.all([readTemplateState(now), readTemplateStatus(key)])
  // 过了一天的读出来时已经去掉了，还在的就是没到期
  const isCheckDue = state.checked[key] === undefined
  const isNoticeDue =
    status !== undefined &&
    // 不和 query.from 比：手写的可能是缩短的提交号，查的时候已经换成完整的
    status.from.commit !== status.to.commit &&
    state.notified[root] === undefined
  if (!isCheckDue && !isNoticeDue) return undefined
  const paint: Paint = (color, text) =>
    isColored ? styleText(color, text, { validateStream: false }) : text
  const text = isNoticeDue
    ? box(noticeLines(config.template.name, status, paint), { columns, paint })
    : undefined
  // 记下以后才说、才去查：记不下来时抛错、什么都不做，不然每条命令都会再查一次、再提示一次
  await writeTemplateState({
    checked: { ...state.checked, ...(isCheckDue && { [key]: time }) },
    notified: { ...state.notified, ...(isNoticeDue && { [root]: time }) },
  })
  if (isCheckDue) checkInBackground(query)
  return text
}

/**
 * 查哪个仓库：和 upgrade-template 不写参数时一样，配置里的 generate 优先，其次是创建项目时记下的。
 * 规则在 @ruleo/templates 的 chooseSource，这里不引用它：每条命令都会走到这里，加载它要几十毫秒。
 * 没记下提交（从本地目录创建）时没法比；地址里带着密码的不查：会出现在后台进程的参数里
 */
function trackedTemplate(
  { template, generate }: ProjectConfig,
  root: string,
): TemplateQuery | undefined {
  const from = template?.commit
  const { source, ref } = generate?.source === undefined ? (template ?? {}) : generate
  if (from === undefined || source === undefined || hasPassword(source)) return undefined
  // 后台进程从家目录起，本机的相对路径要先换成绝对路径
  const local = path.resolve(root, source)
  return { source: existsSync(local) ? local : source, from, ...(ref !== undefined && { ref }) }
}

/** `https://token@host/…`、`https://用户:密码@host/…`；`ssh://git@host` 的用户名不是密钥 */
export function hasPassword(source: string): boolean {
  return /^https?:\/\/[^/]+@|^[a-z][a-z\d+.-]*:\/\/[^/@]*:[^/]*@/iu.test(source)
}

/** 用词和颜色照 notice.ts；路径和网址可能很长，各占一行 */
function noticeLines(
  name: string,
  { from, to, compareUrl }: TemplateStatus,
  paint: Paint,
): string[] {
  return [
    `模板 ${name} 有更新！${paint('red', from.name)} → ${paint('green', to.name)}`,
    ...(compareUrl === undefined ? [] : [`改了什么：${compareUrl}`]),
    `升级请运行：${paint('magenta', `${ruleoCommand()} upgrade-template`)}`,
  ]
}
