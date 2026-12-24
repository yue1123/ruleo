/**
 * 团队的 hook：团队仓库里一个 hook 一个目录，`hooks/<名字>/hook.json` 和它要运行的脚本放在一起。
 *
 *   { "description", "event", "matcher": { "claude": "Bash", "cursor": "Shell" }, "command", "timeout", "tools" }
 *
 * - 脚本整个目录复制到 `~/.ruleo/ai/hooks/<名字>.<版本>/`，版本由全部内容算出来：内容变了目录就变，同一个目录的内容永远不变，
 *   所以几个 worktree、几个项目共用一份也不会互相影响。命令里用 `${RULEO_HOOK_DIR}` 取这个目录
 * - 成员同意过的版本才写进工具（approvals.ts）；新版本还没同意时，工具里留着同意过的旧版本
 * - matcher 按工具分别写：同样是执行命令，Claude Code 叫 Bash，Cursor 叫 Shell，照抄过去会悄悄不生效
 */

import path from 'node:path'
import { existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { rm, mkdir, rename, readdir, writeFile } from 'node:fs/promises'

import type { AiState } from './state.ts'
import type { ToolId, HookEvent } from './tools.ts'

import { aiHome } from './state.ts'
import { hasHidden } from './visible.ts'
import { isRecord, compareStrings } from '../../index.ts'
import { isToolId, TOOL_IDS, HOOK_EVENTS } from './tools.ts'

/** 团队仓库里原样复制的一个文件（skill、hook 的脚本） */
export interface TeamFile {
  content: Buffer
  isExecutable: boolean
}

export interface TeamHook {
  name: string
  /** 在团队仓库里的位置：`hooks/<名字>`、`roles/<角色>/hooks/<名字>` */
  origin: string
  description: string
  event: HookEvent
  /** 工具 → 匹配哪些工具调用；不写时全部匹配 */
  matcher?: Partial<Record<ToolId, string>>
  command: string
  /** 秒 */
  timeout?: number
  /** 只发给这些工具；不写时发给全部 */
  tools?: ToolId[]
  /** 目录里的全部文件（包括 hook.json）：相对路径 → 内容 */
  files: Map<string, TeamFile>
  /** 由全部内容算出来的哈希：同意的是它，脚本目录的名字里也是它 */
  version: string
}

const HOOK_NAME = /^[a-z\d][a-z\d-]*$/u
const FIELDS = new Set(['description', 'event', 'matcher', 'command', 'timeout', 'tools'])
/** 有 matcher 的事件：只有工具调用前后要区分是哪个工具 */
const TOOL_EVENTS = new Set<unknown>(['PreToolUse', 'PostToolUse'])

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''

/** 每条检查：写错时返回改法 */
const CHECKS: ((item: Record<string, unknown>) => string | undefined)[] = [
  (item) => {
    const unknown = Object.keys(item).find((key) => !FIELDS.has(key))
    return unknown === undefined ? undefined : `去掉 ${unknown}：只认 ${[...FIELDS].join('、')}`
  },
  (item) => (isText(item.description) ? undefined : 'description 写清楚它做什么'),
  (item) =>
    (HOOK_EVENTS as readonly unknown[]).includes(item.event)
      ? undefined
      : `event 写 ${HOOK_EVENTS.join('、')}`,
  (item) =>
    // 能在终端里把命令的一部分藏起来的字符不行：同意之前看到的就不是真的内容
    isText(item.command) && !hasHidden(item.command)
      ? undefined
      : 'command 写成一行命令（不能有换行、制表符和看不见的字符），复杂的放进脚本',
  (item) =>
    item.timeout === undefined || (typeof item.timeout === 'number' && item.timeout > 0)
      ? undefined
      : 'timeout 写成正数（秒）',
  (item) =>
    item.tools === undefined ||
    (Array.isArray(item.tools) && item.tools.every((tool) => isToolName(tool)))
      ? undefined
      : `tools 只能写 ${TOOL_IDS.join('、')}`,
  checkMatcher,
]

function isToolName(value: unknown): boolean {
  return typeof value === 'string' && isToolId(value)
}

function checkMatcher({ matcher, event }: Record<string, unknown>): string | undefined {
  if (matcher === undefined) return undefined
  if (!TOOL_EVENTS.has(event)) return '去掉 matcher：只有 PreToolUse、PostToolUse 用得到'
  const isValid =
    isRecord(matcher) &&
    Object.entries(matcher).every(
      ([tool, value]) => isToolName(tool) && isText(value) && !hasHidden(value),
    )
  return isValid
    ? undefined
    : 'matcher 按工具分别写，如 { "claude": "Bash", "cursor": "Shell" }：各工具里的名字不一样'
}

/** 解析一个 hook 目录；写错时把改法加进 problems，返回 undefined */
export function parseHook(
  name: string,
  origin: string,
  files: Map<string, TeamFile>,
  problems: string[],
): TeamHook | undefined {
  if (!HOOK_NAME.test(name)) {
    problems.push(`${origin}：目录名只能用小写字母、数字和 -`)
    return undefined
  }
  const source = files.get('hook.json')
  if (source === undefined) {
    problems.push(`${origin}/hook.json：每个 hook 目录里要有 hook.json`)
    return undefined
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(source.content.toString('utf8'))
  } catch (error) {
    problems.push(`${origin}/hook.json：不是合法的 JSON（${(error as Error).message}）`)
    return undefined
  }
  if (!isRecord(parsed)) {
    problems.push(`${origin}/hook.json：写成对象`)
    return undefined
  }
  const item = parsed
  const found = CHECKS.map((check) => check(item)).filter((problem) => problem !== undefined)
  if (found.length > 0) {
    problems.push(...found.map((problem) => `${origin}/hook.json：${problem}`))
    return undefined
  }
  return {
    ...(item as unknown as Omit<TeamHook, 'files' | 'name' | 'origin' | 'version'>),
    name,
    origin,
    files,
    version: versionOf(files),
  }
}

/** 由全部文件的名字、内容和可执行权限算出来的版本：hook 和 skill 共用 */
export function versionOf(files: Map<string, TeamFile>): string {
  const hash = createHash('sha256')
  const sorted = [...files].toSorted(([a], [b]) => compareStrings(a, b))
  for (const [file, { content, isExecutable }] of sorted) {
    // 写上长度：不同的文件名和内容拼不出同一串
    hash.update(`${JSON.stringify([file, isExecutable, content.length])}\n`)
    hash.update(content)
  }
  // 128 位：再短的话，有人能造出一好一坏两份版本相同的内容，同意了好的就等于同意坏的
  return hash.digest('hex').slice(0, 32)
}

function hooksHome(): string {
  return path.join(aiHome(), 'hooks')
}

/** 一个版本的脚本目录 */
export function hookDirectory(name: string, version: string): string {
  return path.join(hooksHome(), `${name}.${version}`)
}

/** 放好脚本：已经有了就不动（同一个目录的内容不会变），先写到旁边再改名，读的人看不到写了一半的 */
export async function deliverScripts(hooks: Iterable<TeamHook>): Promise<void> {
  for (const { name, version, files } of hooks) {
    const directory = hookDirectory(name, version)
    if (existsSync(directory)) continue
    const incoming = `${directory}.incoming`
    await rm(incoming, { recursive: true, force: true })
    for (const [relative, { content, isExecutable }] of files) {
      const file = path.join(incoming, ...relative.split('/'))
      await mkdir(path.dirname(file), { recursive: true })
      // eslint-disable-next-line cli/ai-no-write-file -- 写在 .incoming 目录里，写完整个目录改名：读的人看不到写了一半的
      await writeFile(file, content, { mode: isExecutable ? 0o755 : 0o644 })
    }
    await rename(incoming, directory)
  }
}

/** 删掉哪个账本都不再用的脚本目录 */
export async function pruneScripts(states: AiState[]): Promise<void> {
  if (!existsSync(hooksHome())) return
  const used = new Set(
    states.flatMap(({ hooks }) =>
      Object.values(hooks).flatMap((records) =>
        Object.entries(records).map(([name, { version }]) => `${name}.${version}`),
      ),
    ),
  )
  const names = await readdir(hooksHome())
  for (const name of names) {
    if (!used.has(name)) await rm(path.join(hooksHome(), name), { recursive: true, force: true })
  }
  if (names.every((name) => !used.has(name)))
    await rm(hooksHome(), { recursive: true, force: true })
}
