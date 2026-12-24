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
 * 是不是由 Vitest 加载的配置：Vitest 加载配置文件之前设好这个环境变量。
 * 不用 `configureVitest` 钩子判断：它执行时各插件已经生成过文件了
 */
export function isLoadedByVitest(): boolean {
  // eslint-disable-next-line vite-config/no-restricted-syntax -- 不是功能开关；Vitest 文档推荐在配置文件里用它判断
  return process.env.VITEST === 'true'
}

/** Windows 上 Git 检出的文件可能是 CRLF 换行，比较时不算差别 */
function normalizeNewlines(text: string): string {
  return text.replaceAll('\r\n', '\n')
}

/** 提交的生成文件不存在，或者和现在会生成的内容不一致时报错 */
export function assertUpToDate(file: string, content: string): void {
  const committed = existsSync(file) ? readFileSync(file, 'utf8') : undefined
  if (committed !== undefined && normalizeNewlines(committed) === normalizeNewlines(content)) return
  const relative = toPosix(path.relative(process.cwd(), file))
  throw new ConventionsError(
    `生成的文件 ${relative} 不存在或者过期了：运行 pnpm build 重新生成，和这次改动一起提交`,
    ['跑测试时只检查生成的文件，不改写它们'],
  )
}

/**
 * 写生成的文件：内容没变时不写（不会触发多余的热更新），目录不存在时创建；
 * 写入失败时报错，第一行是 `summary`（写明怎么改），系统错误放在后面。返回 `'written'` 或 `'unchanged'`。
 * 跑测试时不写，内容和现有的文件不一致就报错
 */
export function writeGeneratedFile(
  file: string,
  content: string,
  summary: string,
): 'unchanged' | 'written' {
  if (isLoadedByVitest()) {
    assertUpToDate(file, content)
    return 'unchanged'
  }
  if (existsSync(file) && readFileSync(file, 'utf8') === content) return 'unchanged'
  try {
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, content)
  } catch (error) {
    throw new ConventionsError(summary, [String(error)])
  }
  return 'written'
}
