/**
 * 把一次报错（或者只有环境信息）整理成 issue：标题和 Markdown 正文，以及预填好的新建 issue 页面的地址。
 * 只拼字符串，不碰终端和网络；不调用任何 API 自动创建 issue，内容由人看过再提交。
 */

import type { BugRecord, BugEnvironment } from '../../index.ts'

/** 记下的一次报错里用到的部分，内核已经脱敏 */
type ReportedError = Pick<
  BugRecord,
  'time' | 'argv' | 'code' | 'message' | 'stack' | 'plugin' | 'command'
>

export interface Issue {
  title: string
  body: string
}

/** 标题里的报错最多写多少个字：太长的标题列表里看不全 */
const TITLE_LENGTH = 80

export function composeIssue(environment: BugEnvironment, error: ReportedError | undefined): Issue {
  return { title: titleOf(error), body: bodyOf(environment, error) }
}

/** `[UNCAUGHT] ruleo check：报错的第一行`；没有报错时留一个让人改的标题 */
function titleOf(error: ReportedError | undefined): string {
  if (error === undefined) return 'ruleo：（一句话说明遇到的问题）'
  const [firstLine = ''] = error.message.split('\n', 1)
  const message =
    [...firstLine].length > TITLE_LENGTH
      ? `${[...firstLine].slice(0, TITLE_LENGTH - 1).join('')}…`
      : firstLine
  // 旧的记录没有命令的全名：取第一个不是参数的词，子命令就看不出来了
  const command = error.command ?? error.argv.find((word) => !word.startsWith('-'))
  return `[${error.code}] ruleo${command === undefined ? '' : ` ${command}`}：${message}`
}

function bodyOf(environment: BugEnvironment, error: ReportedError | undefined): string {
  const sections = [
    '## 发生了什么\n\n<!-- 你在做什么，期望看到什么，实际看到了什么 -->',
    `## 环境\n\n${environmentTable(environment, error)}`,
  ]
  if (error !== undefined) {
    sections.push(
      `## 命令\n\n${fence(['ruleo', ...error.argv].join(' '), 'sh')}`,
      `## 报错\n\n${fence(`${error.code}：${error.message}`)}`,
      `<details>\n<summary>堆栈</summary>\n\n${fence(error.stack)}\n\n</details>`,
    )
  }
  sections.push('## 复现步骤\n\n1. \n2. \n3. ')
  return `${sections.join('\n\n')}\n`
}

function environmentTable(environment: BugEnvironment, error: ReportedError | undefined): string {
  const rows: [string, string][] = [
    ['ruleo', environment.version],
    ['怎么装的', installText(environment.install)],
    ['Node', environment.node],
    ['系统', environment.os],
  ]
  if (error !== undefined) {
    rows.push(['时间', error.time])
    if (error.plugin !== undefined) rows.push(['出错的命令来自', error.plugin])
  }
  const cell = (text: string): string => text.replaceAll('|', String.raw`\|`)
  return [
    '| 项 | 值 |',
    '| --- | --- |',
    ...rows.map(([name, value]) => `| ${name} | ${cell(value)} |`),
  ].join('\n')
}

function installText(install: BugEnvironment['install']): string {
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
      return '认不出来'
    }
  }
}

/** 代码块的围栏比内容里最长的一串反引号多一个，内容里有 ``` 也不会提前结束 */
function fence(text: string, language = ''): string {
  const runs = Array.from(text.matchAll(/`+/gu), ([ticks]) => ticks.length)
  const longest = Math.max(2, ...runs)
  const ticks = '`'.repeat(longest + 1)
  return `${ticks}${language}\n${text}\n${ticks}`
}

/** 浏览器和服务端对地址长度有限制（常见的约 8000 字符）：超过时只预填标题，正文让人去剪贴板粘贴 */
export const MAX_URL_LENGTH = 8000

/** 预填了什么：`all` 标题和正文，`title` 只有标题（正文太长），`none` 什么都没填（认不出是哪种托管） */
export type Prefilled = 'all' | 'title' | 'none'

export interface NewIssuePage {
  url: string
  prefilled: Prefilled
}

/** 新建 issue 的页面和预填用的参数名 */
const PREFILL = {
  github: { path: '/issues/new', title: 'title', body: 'body' },
  gitlab: { path: '/-/issues/new', title: 'issue[title]', body: 'issue[description]' },
}

/**
 * 新建 issue 的页面。`repository` 是仓库地址（package.json 的 `bugs.url` 去掉 `/issues`）。
 * 按域名认：GitHub 和 GitLab 的预填参数不一样；都不像的只打开 issues 页面，什么都不填。
 * 带上正文太长时只带标题
 */
export function newIssuePage(repository: string, { title, body }: Issue): NewIssuePage {
  const host = hostOf(repository)
  if (host === undefined) return { url: `${repository}/issues`, prefilled: 'none' }
  const names = PREFILL[host]
  const withTitle = `${repository}${names.path}?${query({ [names.title]: title })}`
  const withBody = `${withTitle}&${query({ [names.body]: body })}`
  return withBody.length <= MAX_URL_LENGTH
    ? { url: withBody, prefilled: 'all' }
    : { url: withTitle, prefilled: 'title' }
}

/** 空格写成 %20 而不是 +：两边都认，复制出来也好读 */
function query(parameters: Record<string, string>): string {
  return Object.entries(parameters)
    .map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`)
    .join('&')
}

/** 自建的也认：域名里有 gitlab 就是 GitLab，有 github 就是 GitHub（含 GitHub Enterprise） */
export function hostOf(repository: string): 'github' | 'gitlab' | undefined {
  let hostname: string
  try {
    hostname = new URL(repository).hostname.toLowerCase()
  } catch {
    return undefined
  }
  if (hostname.includes('gitlab')) return 'gitlab'
  if (hostname.includes('github')) return 'github'
  return undefined
}
