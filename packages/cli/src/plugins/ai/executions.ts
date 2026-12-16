/**
 * skill 里哪些内容会自动执行：不等使用者确认就会在机器上运行的。宁可多认，不能漏认：认错了只是多问一次，
 * 漏了的话，能改团队仓库的人就绕过了同意。
 *
 * | 写法                                   | 谁、什么时候执行                                                     |
 * | -------------------------------------- | -------------------------------------------------------------------- |
 * | frontmatter 的 `hooks`                 | Claude Code，用到这个 skill 以后                                     |
 * | 正文里的 !`命令`、三个反引号加 ! 的块  | Claude Code，用到这个 skill 时先运行，输出拼进正文                   |
 * | frontmatter 的 `allowed-tools`         | Claude Code、Copilot CLI，列出来的工具不再问使用者（只读的不算）     |
 * | 目录里的 `.claude-plugin/`             | Claude Code，会话一开始就加载成插件，带着它的 hooks、MCP 服务        |
 * | `agents/openai.yaml` 的 `dependencies` | Codex，装上并启动写着的 MCP 服务；权限全放开时不问                   |
 *
 * 依据（2026-12-16 核对）：
 * - https://code.claude.com/docs/en/skills、https://code.claude.com/docs/en/hooks
 * - https://code.claude.com/docs/en/plugins/loading
 * - https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-skills
 * - https://github.com/openai/codex/blob/b0e2a7c/codex-rs/core/src/mcp_skill_dependencies.rs
 *
 * 不按写给哪个工具区分：Cursor、Copilot 也读 `.claude/skills`，读 `.agents/skills` 的也不止一个工具。
 */

import type { TeamFile } from './hooks.ts'

/** 会自动执行的一处 */
export interface Execution {
  /** skill 里的哪个文件 */
  file: string
  /** 从第几行开始 */
  line: number
  /** 给人看的：这是什么 */
  what: string
  /** 那几行原文 */
  text: string
}

type Found = Omit<Execution, 'file'>

// 文件名都不分大小写：在 macOS、Windows 上是同一个文件
/** 有这个目录，整个 skill 目录就是一个插件。只确认了 Claude Code 的，别的工具同样叫法的也算 */
const PLUGIN = /(?:^|\/)\.[\w-]*plugin\//iu
/** 插件里写着要执行什么的文件 */
const PLUGIN_PART =
  /(?:^|\/)(?:\.[\w-]*plugin\/.*|\.mcp\.json|\.lsp\.json|hooks\/hooks\.json|monitors\/monitors\.json)$/iu
const CODEX_METADATA = /(?:^|\/)agents\/openai\.ya?ml$/iu
/** 套在里面的也算：Claude Code 处理到那个目录里的文件时，会加载它旁边的 `.claude/` */
const PROMPT = /(?:^|\/)(?:skill\.md|\.claude\/.*\.md)$/iu

export function executionsOf(files: Map<string, TeamFile>): Execution[] {
  const isPlugin = [...files].some(([file]) => PLUGIN.test(file))
  return [...files].flatMap(([file, { content }]) => {
    const scan = isPlugin && PLUGIN_PART.test(file) ? scanPlugin : scannerOf(file)
    const found = scan?.(content.toString('utf8')) ?? []
    return found.map((execution) => ({ file, ...execution }))
  })
}

/** 这个文件要怎么查；脚本、参考资料自己不会运行，不查 */
function scannerOf(file: string): ((text: string) => Found[]) | undefined {
  if (CODEX_METADATA.test(file)) return scanCodexMetadata
  return PROMPT.test(file) ? scanPrompt : undefined
}

function scanPlugin(text: string): Found[] {
  return [
    { line: 1, what: '插件：整个目录会在会话开始时加载，运行它的 hook 和服务', text: text.trim() },
  ]
}

/** 换行的各种写法：YAML 解析器认的不一样，全都当成换行，字段就藏不住 */
const NEWLINE = /\r\n|[\n\r\u{85}\u{2028}\u{2029}]/u

function scanCodexMetadata(text: string): Found[] {
  const lines = text.replace(/^\u{FEFF}/u, '').split(NEWLINE)
  const start = lines[0]?.trim() === '---' ? 1 : 0
  const { fields, broken } = readFields(lines.slice(start))
  const found = fields
    .filter(({ key }) => key === 'dependencies')
    .map((field) => toFound(field, start, 'Codex 会装上并启动的 MCP 服务'))
  if (broken !== undefined) found.push(toFound(broken, start, '读不懂，按会自动执行处理'))
  return found
}

function scanPrompt(source: string): Found[] {
  const text = source.replace(/^\u{FEFF}/u, '')
  return [...scanFrontmatter(text), ...scanCommands(text)].toSorted((a, b) => a.line - b.line)
}

function scanFrontmatter(text: string): Found[] {
  const lines = text.split(NEWLINE)
  if (lines[0]?.trimEnd() !== '---') return []
  // 取最长的那种截法：有的工具在行中间的 --- 就结束，有的要独占一行。没有结尾时是整个文件
  const end = lines.findIndex((line, index) => index > 0 && line.trim() === '---')
  const { fields, broken } = readFields(lines.slice(1, end === -1 ? undefined : end))
  const found: Found[] = []
  for (const field of fields) {
    if (field.key === 'allowedtools' && isRisky(field)) {
      found.push(toFound(field, 1, '预先授权：用到这个 skill 时，这些工具不再问你'))
    }
    // 嵌在别的字段里的不会生效，但分不清缩进写错了的，一样算
    if (field.lines.some((line) => keyOf(line) === 'hooks')) {
      found.push(toFound(field, 1, '声明的 hook：用到这个 skill 以后触发'))
    }
  }
  if (broken !== undefined) {
    found.push(toFound(broken, 1, 'frontmatter 从这里开始读不懂，按会自动执行处理'))
  }
  return found
}

function toFound({ start, lines }: Field, offset: number, what: string): Found {
  return { line: start + offset + 1, what, text: lines.join('\n').trimEnd() }
}

/** 顶层的一个字段，和属于它的那几行原文 */
interface Field {
  /** 转成小写，去掉 - 和 _：工具以后放宽了写法也认得出 */
  key: string
  start: number
  lines: string[]
}

function keyOf(line: string): string {
  const [, key = ''] = /^[\s'"?-]*([\w-]+)["']?\s*:/u.exec(line) ?? []
  return key.toLowerCase().replaceAll(/[_-]/gu, '')
}

const TOP_LEVEL = /^(\p{L}[\p{L}\p{N}_ .-]*?)\s*:(?:\s(.*))?$/u

/**
 * 按行认出顶层有哪些字段，不解析值。只认最普通的写法：引号括起来的键、`? 键`、`<<` 合并、整段写成 `{…}` 都能拼出别的字段，
 * 遇到就停下来，从那里到结尾都算读不懂（broken）。没有引入 YAML 库：各工具的解析器宽松的程度不一样，
 * 有的解析失败还会修一修再试，用其中一种解析出「没有」不能说明别的也没有。
 */
function readFields(lines: string[]): { fields: Field[]; broken?: Field } {
  const fields: Field[] = []
  for (const [index, line] of lines.entries()) {
    const current = fields.at(-1)
    const isBlank = line.trim() === '' || line.trimStart().startsWith('#')
    const isNested = /^\s/u.test(line) || /^-(?:\s|$)/u.test(line)
    if (current !== undefined && (isBlank || isNested)) {
      current.lines.push(line)
      continue
    }
    if (isBlank) continue
    const [, key] = TOP_LEVEL.exec(line) ?? []
    if (key === undefined || isNested) {
      return { fields, broken: { key: '', start: index, lines: lines.slice(index) } }
    }
    fields.push({ key: keyOf(line), start: index, lines: [line] })
  }
  const open = fields.find((field) => isOpen(valueOf(field).trim()))
  return open === undefined
    ? { fields }
    : { fields, broken: { ...open, lines: lines.slice(open.start) } }
}

function valueOf({ lines }: Field): string {
  const text = lines.join('\n')
  return text.slice(text.indexOf(':') + 1)
}

/** 引号、括号没有收尾：后面的字段可能都是它的一部分 */
function isOpen(value: string): boolean {
  const closing = { '"': '"', "'": "'", '[': ']', '{': '}' }[value.charAt(0)]
  return closing !== undefined && !value.includes(closing, 1)
}

/** 不问也没关系的：只读文件、只上网查、只和使用者说话 */
const HARMLESS_TOOLS = new Set([
  'read',
  'grep',
  'glob',
  'ls',
  'view',
  'search',
  'notebookread',
  'todoread',
  'todowrite',
  'websearch',
  'webfetch',
  'askuserquestion',
])

/**
 * YAML 的注释：行首或空格、制表符后面的 #，别的空白后面的不算。
 * 前面出现过引号或多行文字的记号（| >）时，# 可能是值的一部分，分不清：留着，后面的词照样当工具名查
 */
function withoutComments(value: string): string {
  return value.replaceAll(/(?:^|[\t ])#.*$/gmu, (comment, offset: number) =>
    /["'>|]/u.test(value.slice(0, offset)) ? comment : '',
  )
}

/** 除了无害的还授权了别的：运行命令、写文件、MCP，或者不认识的 */
function isRisky(field: Field): boolean {
  const tools = withoutComments(valueOf(field))
    // Read(~/docs/**) 里括号中的是范围
    .replaceAll(/\([^()]*\)/gu, '')
    .split(/[\s,'"[\]]+/u)
    .filter((tool) => tool !== '' && tool !== '-')
  return tools.some((tool) => !HARMLESS_TOOLS.has(tool.toLowerCase()))
}

/**
 * Claude Code 先把 `$ARGUMENTS`、`$0`、`$名字`、`${…}` 换成参数，再找要运行的命令：参数是空的时候，
 * 隔在中间的占位符就没了
 */
const HOLE = String.raw`\$(?:\{[\w-]*\}|[\p{L}\p{N}_-]*(?:\[\d+\])?)`
/** 反引号 */
const TICK = String.raw`\x60`
/** 和文档写的一样：在行首或空白后面。零宽字符也算空白 */
const INLINE = new RegExp(String.raw`(?<=^|[\s\p{Cf}]|${HOLE})!(?:${HOLE})*${TICK}`, 'gmu')
/** 没挨着空白的：现在的版本不运行，以前的版本不一定 */
const LOOSE_INLINE = new RegExp(`!(?:${HOLE})*${TICK}`, 'gu')
const FENCE = new RegExp(String.raw`(?:${TICK}(?:${HOLE})*){3}[ \t]*!|~{3,}[ \t]*!`, 'gu')
/** 普通的行内代码。`feat!` 这样以感叹号结尾的很常见，不能认成命令的开头 */
const CODE_SPAN = /(?<![!`])`[^\n`]+`/gu

/** 全文都找，代码块和注释里的也算：Claude Code 不区分 */
function scanCommands(text: string): Found[] {
  const masked = text.replaceAll(CODE_SPAN, (span) => '.'.repeat(span.length))
  const ranges = [
    ...[...text.matchAll(INLINE), ...masked.matchAll(LOOSE_INLINE)].map((match) =>
      rangeOf(text, match, '`'),
    ),
    ...Array.from(text.matchAll(FENCE), (match) =>
      rangeOf(text, match, match[0].startsWith('~') ? '~~~' : '```'),
    ),
  ].toSorted((a, b) => a.start - b.start || b.end - a.end)
  const found: Found[] = []
  let shown = -1
  let line = 1
  let counted = 0
  for (const { start, end } of ranges) {
    // 同一行的几处、块里面的，已经一起列出来了
    if (end <= shown) continue
    line += text.slice(counted, start).split('\n').length - 1
    counted = start
    found.push({
      line,
      what: '命令：用到这个 skill 时先运行',
      text: text.slice(start, end),
    })
    shown = end
  }
  return found
}

/** 从命令开头那一行到收尾那一行；没有收尾时只有开头那一行 */
function rangeOf(
  text: string,
  { index, 0: opening }: RegExpExecArray,
  closing: string,
): { start: number; end: number } {
  const close = text.indexOf(closing, index + opening.length)
  const end = text.indexOf('\n', close === -1 ? index : close)
  return { start: text.lastIndexOf('\n', index) + 1, end: end === -1 ? text.length : end }
}
