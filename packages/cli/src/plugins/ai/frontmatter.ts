/**
 * Markdown 开头的 frontmatter：只认用得到的那一小部分 YAML（`键: 值`、带引号的字符串、`[a, b]`、`- a` 列表、
 * `# 注释`），不引入 YAML 库。和 teamai 一样按文本切出 frontmatter；`paths: **\/*.ts` 这种没加引号的 glob 照原样当字符串。
 */

export type FrontmatterValue = string | string[]

export interface Parsed {
  data: Record<string, FrontmatterValue>
  /** frontmatter 之后的正文，去掉了开头的空行和末尾的空白 */
  body: string
}

/** 开头的一段，包括前后的 `---`；第一组是里面的内容。先用 normalize 去掉 BOM 和 CRLF */
export const FRONTMATTER = /^---\n([\s\S]*?)\n?---(?:\n|$)/u

/** 开头的 BOM 去掉、CRLF 换成 LF：Windows 上编辑过的文件也认得出 frontmatter */
export function normalize(text: string): string {
  return text.replace(/^\u{FEFF}/u, '').replaceAll('\r\n', '\n')
}

export function parseFrontmatter(source: string): Parsed {
  const text = normalize(source)
  const match = FRONTMATTER.exec(text)
  if (match === null) return { data: {}, body: text.trim() }
  return { data: parseData(match[1] ?? ''), body: text.slice(match[0].length).trim() }
}

/** `- a`：列表里的一项，可以和键一样顶格写。第一组是值 */
const LIST_ITEM = /^(?:\s+-\s*|-(?:\s+|$))(.*)$/u

/** 这一行还属于上面那个键：缩进的，或者顶格的列表项 */
function isNestedLine(line: string): boolean {
  return /^\s+\S/u.test(line) || LIST_ITEM.test(line)
}

function isBlankOrComment(line: string): boolean {
  return line.trim() === '' || line.trimStart().startsWith('#')
}

/** 键后面有几行是它的值：中间的空行和注释也算，末尾的不算 */
export function nestedLength(after: string[]): number {
  const end = after.findIndex((line) => !isNestedLine(line) && !isBlankOrComment(line))
  const block = end === -1 ? after : after.slice(0, end)
  return block.findLastIndex((line) => isNestedLine(line)) + 1
}

function parseData(block: string): Record<string, FrontmatterValue> {
  const data: Record<string, FrontmatterValue> = {}
  /** 正在读的列表：键后面没有写值，接下来的 - 都是它的 */
  let list: string[] | undefined
  for (const line of block.split('\n')) {
    if (isBlankOrComment(line)) continue
    const item = LIST_ITEM.exec(line)
    if (item !== null && list !== undefined) {
      list.push(unquote(withoutComment(item[1] ?? '')))
      continue
    }
    const entry = /^([\w-]+)\s*:\s*(.*)$/u.exec(line)
    if (entry === null) {
      list = undefined
      continue
    }
    const [, key = '', raw = ''] = entry
    const value = withoutComment(raw).trim()
    list = value === '' ? [] : undefined
    data[key] = list ?? parseValue(value)
  }
  return data
}

/** 引号外面的字符。引号只有在值的开头才是引号（`it's` 里的不是） */
function outsideQuotes(text: string): { character: string; index: number }[] {
  const found: { character: string; index: number }[] = []
  let quote: string | undefined
  let isStart = true
  for (let index = 0; index < text.length; index += 1) {
    const character = text.charAt(index)
    if (quote !== undefined) {
      if (quote === '"' && character === '\\') index += 1
      else if (character === quote) quote = undefined
      continue
    }
    if (isStart && (character === '"' || character === "'")) quote = character
    else found.push({ character, index })
    if (!/\s/u.test(character)) isStart = character === '[' || character === ','
  }
  return found
}

/** 去掉行尾的注释：前面是空白的 #，引号里的不算 */
function withoutComment(text: string): string {
  for (const { character, index } of outsideQuotes(text)) {
    if (character === '#' && (index === 0 || /\s/u.test(text.charAt(index - 1)))) {
      return text.slice(0, index)
    }
  }
  return text
}

function parseValue(value: string): FrontmatterValue {
  if (value.startsWith('[') && value.endsWith(']')) {
    return splitList(value.slice(1, -1))
  }
  return unquote(value)
}

/** `a, "b, c"`：逗号分隔，引号和花括号（`*.{ts,tsx}`）里的逗号不算 */
export function splitList(text: string): string[] {
  const items: string[] = []
  let start = 0
  let depth = 0
  for (const { character, index } of outsideQuotes(text)) {
    if (character === '{') depth += 1
    else if (character === '}') depth -= 1
    if (character !== ',' || depth > 0) continue
    items.push(text.slice(start, index))
    start = index + 1
  }
  items.push(text.slice(start))
  return items.map((item) => unquote(item)).filter((item) => item !== '')
}

function unquote(value: string): string {
  const trimmed = value.trim()
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      return JSON.parse(trimmed) as string
    } catch {
      return trimmed.slice(1, -1)
    }
  }
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replaceAll("''", "'")
  }
  return trimmed
}

/** 规则的 `paths:`：可以是列表，也可以是逗号分隔的一个字符串 */
export function pathsOf(data: Record<string, FrontmatterValue>): string[] {
  const value = data.paths
  if (value === undefined) return []
  const list = Array.isArray(value) ? value : splitList(value)
  return list.map((item) => item.trim()).filter((item) => item !== '')
}
