/**
 * 根据要提交的 `.env*` 文件（不读 `*.local`）生成 `ImportMetaEnv` 的类型声明。
 * 生成的声明要能直接通过使用方的 lint 和依赖检查；带 `// prettier-ignore`，不用模仿 Prettier 的排版。
 */

import path from 'node:path'
import { parseEnv } from 'node:util'
import { existsSync, readdirSync, readFileSync } from 'node:fs'

import type { EnvironmentValue } from './parse.ts'

import { ConventionsError } from '../../shared/errors.ts'
import { toPosix, compareStrings } from '../../shared/files.ts'
import { IDENTIFIER, parseValue, assertVariableName } from './parse.ts'

/** 生成文件的第一行，也用来认出旧的生成文件 */
const HEADER =
  '// 由 @ruleo/vite-config 根据 .env 文件生成，不要手改：改了 .env 后运行 pnpm dev 或 pnpm build 更新'

function unionOf(types: string[]): string {
  return types
    .filter((type, index) => types.indexOf(type) === index)
    .toSorted(compareStrings)
    .join(' | ')
}

/** 值的 TypeScript 类型；对象逐层展开成多行，`indent` 是当前行的缩进 */
function typeOf(value: EnvironmentValue, indent: string): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) {
    if (value.length === 0) return 'readonly never[]'
    const element = unionOf(value.map((item) => typeOf(item, indent)))
    return element.includes(' | ') ? `readonly (${element})[]` : `readonly ${element}[]`
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value).toSorted(([a], [b]) => compareStrings(a, b))
    if (entries.length === 0) return 'Readonly<Record<string, never>>'
    const members = entries.map(([key, item]) => {
      const name = IDENTIFIER.test(key) ? key : JSON.stringify(key)
      return `${indent}  readonly ${name}: ${typeOf(item, `${indent}  `)}`
    })
    return `{\n${members.join('\n')}\n${indent}}`
  }
  return typeof value
}

/** `.env` 文件中每个变量上方紧挨着的 `#` 注释 */
function commentsOf(content: string): Map<string, string[]> {
  const comments = new Map<string, string[]>()
  let pending: string[] = []
  for (const line of content.split(/\r?\n/)) {
    const comment = /^\s*#\s?(.*)$/.exec(line)
    if (comment) {
      pending.push((comment[1] ?? '').trim())
      continue
    }
    const key = /^\s*(?:export\s+)?([\w.-]+)\s*=/.exec(line)?.[1]
    if (key && pending.length > 0) comments.set(key, pending)
    pending = []
  }
  return comments
}

interface Variable {
  types: string[]
  comment?: string[]
}

/** envDir 下要提交的 `.env`、`.env.<mode>` 文件（不含 `*.local`） */
export function committedEnvironmentFiles(directory: string): string[] {
  if (!existsSync(directory)) return []
  return readdirSync(directory)
    .filter((file) => /^\.env(?:\.[\w.-]+)?$/.test(file) && !file.endsWith('.local'))
    .toSorted(compareStrings)
    .map((file) => path.join(directory, file))
}

/** 生成类型文件的内容；没有带前缀的变量时返回 `undefined` */
export function renderDeclaration(files: string[], prefixes: string[]): string | undefined {
  const variables: Record<string, Variable> = {}
  for (const file of files) {
    const content = readFileSync(file, 'utf8')
    const comments = commentsOf(content)
    const parsed = Object.entries(parseEnv(content))
    for (const [key, raw] of parsed) {
      if (raw === undefined || prefixes.every((prefix) => !key.startsWith(prefix))) continue
      assertVariableName(key, path.basename(file))
      const variable = (variables[key] ??= { types: [] })
      variable.types.push(typeOf(parseValue(raw), '  '))
      variable.comment ??= comments.get(key)
    }
  }
  if (Object.keys(variables).length === 0) return undefined
  const members = Object.keys(variables)
    .toSorted(compareStrings)
    .map((key) => {
      const { types, comment } = variables[key] as Variable
      const documentation = comment
        ? comment.length === 1
          ? `  /** ${comment[0]} */\n`
          : `  /**\n${comment.map((line) => `   * ${line}`.trimEnd()).join('\n')}\n   */\n`
        : ''
      return `${documentation}  readonly ${key}: ${unionOf(types)}`
    })
  return [HEADER, '', '// prettier-ignore', 'interface ImportMetaEnv {', ...members, '}', ''].join(
    '\n',
  )
}

/**
 * 没有带前缀的变量了，但旧的生成文件还在时报错，不自动删除（和多语言图片的做法一致）：
 * 它声明的变量运行时已经是 `undefined`，类型检查却照样通过。不是本插件生成的同名文件不管
 */
export function assertNotStale(file: string, root: string): void {
  if (!existsSync(file) || !readFileSync(file, 'utf8').startsWith(HEADER)) return
  const relative = toPosix(path.relative(root, file))
  throw new ConventionsError(
    `.env 文件里已经没有要生成类型的变量，删掉旧的生成文件 ${relative}；还要用的话把变量加回 .env`,
  )
}
