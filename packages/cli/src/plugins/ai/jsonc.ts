/** 读、改各工具的 JSON / JSONC 配置文件时共用的（MCP 和 hook） */

import type { Node, ParseError } from 'jsonc-parser'

import {
  parse,
  modify,
  parseTree,
  applyEdits,
  createScanner,
  findNodeAtLocation,
  printParseErrorCode,
} from 'jsonc-parser'

import { isRecord } from '../../index.ts'

/** 文件读不出来：格式坏了、形状不对、位置被占着。message 是原因；不改这个文件，报给使用者去修 */
export class UnreadableError extends Error {}

/** 顶层要是对象，读不出来时抛 UnreadableError */
export function parseObject(text: string): Record<string, unknown> {
  const errors: ParseError[] = []
  const parsed: unknown = parse(text, errors, { allowTrailingComma: true })
  if (errors.length > 0 || !isRecord(parsed)) {
    const reason = errors[0] === undefined ? '顶层不是对象' : printParseErrorCode(errors[0].error)
    throw new UnreadableError(reason)
  }
  return parsed
}

/** 改 `location` 上的值，`value` 是 undefined 时删掉；别的内容和注释不动。改完读不出来就抛 UnreadableError，不给出坏的 */
export function editJson(text: string, location: (number | string)[], value: unknown): string {
  const formattingOptions = detectFormatting(text)
  const next =
    value === undefined
      ? removeItem(text, location)
      : applyEdits(text, modify(text, location, value, { formattingOptions }))
  parseObject(next)
  return next
}

/**
 * 删掉对象的一个键、数组的一项。不用 modify 删：只剩一项时它留下后面的逗号，写成一行的数组删最后一项时
 * 它少删一个括号，两种都会弄坏文件；它还会把前后的内容重排一遍
 */
function removeItem(text: string, location: (number | string)[]): string {
  const tree = parseTree(text, [], { allowTrailingComma: true })
  const value = tree && findNodeAtLocation(tree, location)
  const item = value?.parent?.type === 'property' ? value.parent : value
  const container = item?.parent
  if (item === undefined || container === undefined) return text
  const { children: siblings = [] } = container
  const index = siblings.indexOf(item)
  const previous = siblings[index - 1]
  const end = endOf(item)
  const comma = commaAfter(text, item)
  // 这一项和它后面的逗号之间可能有注释，留着
  const rest = text.slice(end, comma ?? end)
  const after = comma === undefined ? end : comma + 1
  if (index < siblings.length - 1) {
    return text.slice(0, item.offset) + rest + text.slice(after).trimStart()
  }
  if (previous !== undefined) {
    // 最后一项：它后面没有逗号时，前一项后面的也不能留
    const separator = commaAfter(text, previous) ?? endOf(previous)
    const gap = text.slice(separator + 1, item.offset)
    const head = text.slice(0, comma === undefined ? separator : separator + 1)
    return head + unlessBlank(gap) + rest + text.slice(after)
  }
  const [open, close] = [container.offset + 1, endOf(container) - 1]
  const inside = text.slice(open, item.offset) + rest + text.slice(after, close)
  return text.slice(0, open) + unlessBlank(inside) + text.slice(close)
}

/** 只剩空白就不要了；有注释时原样留着，行注释后面的换行也不能少 */
function unlessBlank(text: string): string {
  return text.trim() === '' ? '' : text
}

function endOf({ offset, length }: Node): number {
  return offset + length
}

/** 紧跟在这一项后面的逗号在哪，中间可以有注释 */
function commaAfter(text: string, node: Node): number | undefined {
  const scanner = createScanner(text, true)
  scanner.setPosition(endOf(node))
  scanner.scan()
  const offset = scanner.getTokenOffset()
  return text.charAt(offset) === ',' ? offset : undefined
}

/** 沿用原文的缩进和换行符 */
function detectFormatting(text: string): {
  insertSpaces: boolean
  tabSize: number
  eol: string
} {
  const indent = /\n([\t ]+)\S/u.exec(text)?.[1] ?? '  '
  return {
    insertSpaces: !indent.startsWith('\t'),
    tabSize: indent.startsWith('\t') ? 1 : indent.length,
    eol: text.includes('\r\n') ? '\r\n' : '\n',
  }
}
