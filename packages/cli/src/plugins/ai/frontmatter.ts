/**
 * Markdown 开头的 frontmatter：只认用得到的那一小部分 YAML（`键: 值`、带引号的字符串、`[a, b]`、`- a` 列表），
 * 不引入 YAML 库。和 teamai 一样按文本切出 frontmatter；`paths: **\/*.ts` 这种没加引号的 glob 照原样当字符串。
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

function parseData(block: string): Record<string, FrontmatterValue> {
  const data: Record<string, FrontmatterValue> = {}
  let listKey: string | undefined
  for (const line of block.split('\n')) {
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue
    const item = /^\s+-\s*(.*)$/u.exec(line)
    if (item !== null && listKey !== undefined) {
      const list = data[listKey]
      const value = unquote(item[1] ?? '')
      data[listKey] = Array.isArray(list) ? [...list, value] : [value]
      continue
    }
    const entry = /^([\w-]+)\s*:\s*(.*)$/u.exec(line)
    if (entry === null) {
      listKey = undefined
      continue
    }
    const [, key = '', raw = ''] = entry
    const value = raw.trim()
    listKey = value === '' ? key : undefined
    data[key] = value === '' ? [] : parseValue(value)
  }
  return data
}

function parseValue(value: string): FrontmatterValue {
  if (value.startsWith('[') && value.endsWith(']')) {
    return splitList(value.slice(1, -1))
  }
  return unquote(value)
}

/** `a, "b, c"`：逗号分隔，引号里的逗号不算 */
function splitList(text: string): string[] {
  const items: string[] = []
  let current = ''
  let quote: string | undefined
  for (const character of text) {
    if (quote === undefined && (character === '"' || character === "'")) quote = character
    else if (character === quote) quote = undefined
    if (character === ',' && quote === undefined) {
      items.push(current)
      current = ''
    } else {
      current += character
    }
  }
  items.push(current)
  return items.map((item) => unquote(item.trim())).filter((item) => item !== '')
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
