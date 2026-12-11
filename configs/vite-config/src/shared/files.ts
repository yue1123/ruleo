/**
 * 各功能生成文件时共用的小工具：排序、路径分隔符、只在内容变化时写文件。
 */

import path from 'node:path'
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs'

import { ConventionsError } from './errors.ts'

/** 按码点排序，结果不随系统语言变化：生成的文件在每台机器上都一样 */
export function compareStrings(a: string, b: string): number {
  if (a === b) return 0
  return a < b ? -1 : 1
}

/** 系统路径换成 `/` 分隔，写进生成文件和报错里；`separator` 只在测试里换成 Windows 的 `\` */
export function toPosix(file: string, separator: string = path.sep): string {
  return file.split(separator).join('/')
}

/**
 * 写生成的文件：内容没变时不写（不会触发多余的热更新），目录不存在时创建；
 * 写入失败时报错，第一行是 `summary`（写明怎么改），系统错误放在后面。返回 `'written'` 或 `'unchanged'`
 */
export function writeGeneratedFile(
  file: string,
  content: string,
  summary: string,
): 'unchanged' | 'written' {
  if (existsSync(file) && readFileSync(file, 'utf8') === content) return 'unchanged'
  try {
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, content)
  } catch (error) {
    throw new ConventionsError(summary, [String(error)])
  }
  return 'written'
}
