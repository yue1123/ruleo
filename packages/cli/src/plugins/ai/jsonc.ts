/** 读、改各工具的 JSON / JSONC 配置文件时共用的（MCP 和 hook） */

import type { ParseError } from 'jsonc-parser'

import { parse, printParseErrorCode } from 'jsonc-parser'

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

/** 沿用原文的缩进和换行符 */
export function detectFormatting(text: string): {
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
