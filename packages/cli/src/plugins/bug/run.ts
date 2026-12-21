/** `ruleo bug`：选一次报错（或者只有环境信息），整理成 issue，交给人去提 */

import type { BugOptions, bugArguments } from './index.ts'
import type { Issue, Prefilled, NewIssuePage } from './issue.ts'
import type { Result, Context, Terminal, BugRecord, BugEnvironment } from '../../index.ts'

import { defineRun } from '../../index.ts'
import { newIssuePage, composeIssue } from './issue.ts'
import { openInBrowser, copyToClipboard } from './system.ts'

/** 取消（Esc、Ctrl+C）：和在 shell 里按 Ctrl+C 一样以 130 退出，什么都不输出 */
const CANCELLED: Result = { ok: false, exitCode: 130 }

/** 没配 bugs.url 时的说明：地址是 ruleo 的，使用者改不了，只能把内容交给维护者 */
const NO_REPOSITORY =
  'ruleo 还没有配置提 issue 的仓库（@ruleo/cli 的 package.json 里的 bugs.url）：把上面的内容发给 ruleo 的维护者。'

/** `--json` 的 `data` */
export interface BugData {
  title: string
  body: string
  /** 预填好的新建 issue 页面；没配仓库时没有 */
  url?: string
  /** `url` 预填了什么：`all` 标题和正文，`title` 只有标题（正文太长），`none` 什么都没填（认不出是哪种托管） */
  prefilled?: Prefilled
  /** 用的是哪次报错（记录的 id）；只整理环境信息时没有 */
  record?: string
}

export const run = defineRun<typeof bugArguments, BugOptions | undefined>(async (context) => {
  const { args, mode, bugs, terminal, signal } = context
  const records = await bugs.records()
  const chosen =
    terminal === undefined || records.length === 0 || args.last === true
      ? records[0]
      : await choose(records, { terminal, signal })
  if (chosen === 'cancelled') return CANCELLED
  const environment = chosen ?? (await bugs.environment())
  const issue = composeIssue(describe(environment), chosen)
  const { issues } = await bugs.links()
  const page = issues === undefined ? undefined : newIssuePage(issues, issue)
  const data: BugData = {
    ...issue,
    ...(page !== undefined && { url: page.url, prefilled: page.prefilled }),
    ...(chosen !== undefined && { record: chosen.id }),
  }
  if (mode.json) return { ok: true, data }
  // agent、CI、管道：不开浏览器、不动剪贴板，内容和地址都在输出里
  if (terminal === undefined || !mode.interactive) {
    return { ok: true, data, text: `${render(issue)}\n\n${pageLine(page)}` }
  }
  return { ok: true, data, text: await handOver(context, { issue, page, terminal }) }
})

/** 选一次报错，默认最近的；也可以不带报错只整理环境信息 */
async function choose(
  records: BugRecord[],
  { terminal, signal }: { terminal: Terminal; signal: AbortSignal },
): Promise<BugRecord | 'cancelled' | undefined> {
  const { select, isCancel } = await import('@clack/prompts')
  const none = 'none'
  const answer = await select<BugRecord | typeof none>({
    message: '整理哪一次报错',
    options: [
      ...records.map((record) => ({
        value: record,
        label: `${localTime(record.time)}  [${record.code}] ruleo ${record.argv.join(' ')}`,
        hint: firstLine(record.message),
      })),
      { value: none, label: '不带报错，只整理环境信息' },
    ],
    initialValue: records[0],
    input: terminal.input,
    output: terminal.output,
    signal,
  })
  if (isCancel(answer)) return 'cancelled'
  return answer === none ? undefined : answer
}

const OPENED: Record<Prefilled, string> = {
  all: '在浏览器里打开了预填好的新建 issue 页面：补上「发生了什么」和复现步骤，看过再提交。',
  title: '在浏览器里打开了新建 issue 的页面，只填了标题：内容太长放不进地址，从剪贴板粘贴正文。',
  none: '在浏览器里打开了 issues 页面，认不出是哪种托管、没有预填：新建一个 issue，从剪贴板粘贴内容。',
}

/** 先给人看内容，再复制、开浏览器：内容发出去之前由人自己看过 */
async function handOver(
  {
    log,
    env,
    options,
  }: Pick<Context<typeof bugArguments, BugOptions | undefined>, 'env' | 'log' | 'options'>,
  { issue, page, terminal }: { issue: Issue; page: NewIssuePage | undefined; terminal: Terminal },
): Promise<string> {
  const copy = options?.copy ?? copyToClipboard
  const open = options?.open ?? openInBrowser
  log.info(`${render(issue)}\n`)
  // 只预填了标题时只复制正文，好直接粘贴进正文框；其余时候标题和正文一起
  const copied = await copy(page?.prefilled === 'title' ? issue.body : render(issue), {
    terminal,
    env,
  })
  const lines = [copiedLine(copied, page)]
  if (page === undefined) {
    lines.push(NO_REPOSITORY)
    return lines.join('\n')
  }
  const opened = await open(page.url)
  lines.push(
    opened === 'opened' ? OPENED[page.prefilled] : `打不开浏览器，自己打开这个地址：${page.url}`,
  )
  return lines.join('\n')
}

function copiedLine(
  copied: 'command' | 'terminal' | undefined,
  page: NewIssuePage | undefined,
): string {
  const what = page?.prefilled === 'title' ? '正文' : '上面的内容'
  if (copied === 'command') return `${what}已经复制到剪贴板。`
  if (copied === 'terminal') return `${what}已经交给终端复制（终端不支持的话，从上面手动复制）。`
  return `没能复制到剪贴板，从上面手动复制${what}。`
}

function pageLine(page: NewIssuePage | undefined): string {
  if (page === undefined) return NO_REPOSITORY
  const how = {
    all: '已预填',
    title: '只预填了标题，正文从上面复制',
    none: '没有预填，内容从上面复制',
  }[page.prefilled]
  return `新建 issue（${how}）：${page.url}`
}

/** 给人看、复制的：标题一行，空一行，正文 */
function render({ title, body }: Issue): string {
  return `${title}\n\n${body.trimEnd()}`
}

function describe(environment: BugEnvironment): Parameters<typeof composeIssue>[0] {
  return { ...environment, install: installText(environment.install) }
}

function installText(install: BugEnvironment['install']): string | undefined {
  switch (install?.install) {
    case 'global': {
      return `全局（${install.manager ?? '认不出是哪个包管理器'}）`
    }
    case 'project': {
      return `装在项目里（${install.project}）`
    }
    case 'temporary': {
      return '临时运行（npx、pnpm dlx 等）'
    }
    case 'source': {
      return '直接跑源码（ruleo 自己的仓库）'
    }
    default: {
      return undefined
    }
  }
}

function localTime(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString()
}

function firstLine(text: string): string {
  const [line = ''] = text.split('\n', 1)
  return line
}
