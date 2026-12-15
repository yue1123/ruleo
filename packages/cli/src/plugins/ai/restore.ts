/**
 * 把工具里改过的规则还原成团队仓库的写法（rules.ts 的 renderRule 反过来）：推回团队时用。
 *
 * | 格式        | 正文 | 匹配哪些文件                       |
 * | ----------- | ---- | ---------------------------------- |
 * | verbatim    | 能   | 能（原样）                         |
 * | cursor      | 能   | 能（globs、alwaysApply ↔ paths:）  |
 * | copilot     | 能   | 能（applyTo ↔ paths:）             |
 * | antigravity | 能   | 不能：它写成了一句给模型看的说明   |
 *
 * 团队那份 frontmatter 里别的字段、注释、空行原样保留。看不懂的字段不猜，说明到团队仓库里改哪里。
 */

import type { RuleFormat } from './tools.ts'
import type { FrontmatterValue } from './frontmatter.ts'

import { parseRule, renderRule } from './rules.ts'
import { normalize, parseFrontmatter } from './frontmatter.ts'

/** problem 是推不回去的原因，写成一句改法 */
export type Restored = { source: string } | { problem: string }

/** `base` 是团队仓库里对应的原文；新建的规则没有 */
export function restoreRule(format: RuleFormat, text: string, base: string | undefined): Restored {
  const restored =
    format === 'verbatim' ? { source: normalize(text) } : fromTool(format, text, base)
  if (base === undefined || 'problem' in restored) return restored
  // 团队那份用的是 CRLF、带 BOM 的：写回去还是那样，免得整个文件都算改过
  const withBreaks = base.includes('\r\n')
    ? restored.source.replaceAll('\n', '\r\n')
    : restored.source
  return { source: base.startsWith('\u{FEFF}') ? `\u{FEFF}${withBreaks}` : withBreaks }
}

function fromTool(
  format: Exclude<RuleFormat, 'verbatim'>,
  text: string,
  base: string | undefined,
): Restored {
  const { data, body } = parseFrontmatter(text)
  const header = readHeader(format, data)
  if (base === undefined) {
    if ('problem' in header) return header
    return { source: withPaths(`${body}\n`, header.paths) }
  }
  const source = withBody(normalize(base), body)
  const written = renderRule(format, parseRule('rule', base))
  const before = parseFrontmatter(written.content).data
  if (isSame(before, data)) return { source }
  if ('problem' in header) return header
  const previous = readHeader(format, before)
  // 只是写法变了（引号、顺序），匹配的文件没变
  if ('paths' in previous && isSame(previous.paths, header.paths)) return { source }
  return { source: withPaths(source, header.paths) }
}

type Header = { paths: string[] } | { problem: string }

/** 工具的 frontmatter 说的是对哪些文件生效；空的是全部 */
function readHeader(
  format: Exclude<RuleFormat, 'verbatim'>,
  data: Record<string, FrontmatterValue>,
): Header {
  const known = { cursor: ['globs', 'alwaysApply'], copilot: ['applyTo'], antigravity: ['trigger'] }
  // Cursor 的界面会留下空的 description:
  const unknown = Object.keys(data).filter(
    (key) => !known[format].includes(key) && data[key]?.length !== 0,
  )
  if (unknown.length > 0) {
    return {
      problem: `到团队仓库里改 frontmatter：${unknown.join('、')} 没有对应的写法，还原不了。`,
    }
  }
  switch (format) {
    case 'cursor': {
      if (data.alwaysApply === 'true') return { paths: [] }
      const paths = globsOf(data.globs)
      return paths.length > 0
        ? { paths }
        : { problem: '写上 globs 或 alwaysApply: true：别的生效方式在团队规则里没有对应的写法。' }
    }
    case 'copilot': {
      const paths = globsOf(data.applyTo)
      return { paths: paths.includes('**') ? [] : paths }
    }
    case 'antigravity': {
      return data.trigger === undefined || data.trigger === 'always_on'
        ? { paths: [] }
        : { problem: '到团队仓库里改 paths:：Antigravity 的生效方式还原不成匹配哪些文件。' }
    }
  }
}

/** `a, b`：逗号分隔，花括号里的（`*.{ts,tsx}`）不算 */
function globsOf(value: FrontmatterValue | undefined): string[] {
  if (value === undefined) return []
  if (Array.isArray(value)) return value
  const globs: string[] = []
  let current = ''
  let depth = 0
  for (const character of value) {
    if (character === '{') depth += 1
    else if (character === '}') depth -= 1
    if (character === ',' && depth <= 0) {
      globs.push(current)
      current = ''
    } else {
      current += character
    }
  }
  return [...globs, current].map((glob) => glob.trim()).filter((glob) => glob !== '')
}

function isSame(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

const FRONTMATTER = /^---\n([\s\S]*?)\n?---(?:\n|$)/u

/** 换掉正文，frontmatter 和前后的空行不动 */
function withBody(source: string, body: string): string {
  const head = FRONTMATTER.exec(source)?.[0] ?? ''
  const rest = source.slice(head.length)
  const leading = /^\s*/u.exec(rest)?.[0] ?? ''
  const trailing = /\s*$/u.exec(rest.trimStart())?.[0] ?? ''
  return `${head}${leading}${body}${trailing === '' ? '\n' : trailing}`
}

/** 换掉 frontmatter 里的 paths:，别的字段不动；没有 frontmatter 时补上，去掉以后空了就整段去掉 */
function withPaths(source: string, paths: string[]): string {
  const block =
    paths.length === 0 ? [] : ['paths:', ...paths.map((glob) => `  - ${JSON.stringify(glob)}`)]
  const match = FRONTMATTER.exec(source)
  if (match === null) {
    return block.length === 0 ? source : `---\n${block.join('\n')}\n---\n\n${source.trimStart()}`
  }
  const lines = (match[1] ?? '').split('\n')
  const start = lines.findIndex((line) => /^paths\s*:/u.test(line))
  if (start === -1) {
    lines.push(...block)
  } else {
    const after = lines.slice(start + 1)
    const length = after.findIndex((line) => !/^\s+\S/u.test(line))
    lines.splice(start, (length === -1 ? after.length : length) + 1, ...block)
  }
  const rest = source.slice(match[0].length)
  return lines.every((line) => line.trim() === '')
    ? rest.trimStart()
    : `---\n${lines.join('\n')}\n---\n${rest}`
}
