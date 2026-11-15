/**
 * 环境变量带类型：值解析成布尔值、数字、JSON，并根据 `.env*` 文件生成 `ImportMetaEnv` 的类型。
 *
 * - 解析后的值通过 `define` 交给 Vite：`import.meta.env.X` 和整个 `import.meta.env`
 *   在 dev / build / Vitest 里都是解析后的值
 * - 类型文件只读要提交的 `.env*`（不读 `*.local`），能直接通过 lint 和依赖检查；
 *   带 `// prettier-ignore`，不论使用方的 Prettier 怎么配置都不会被改写。内容没变时不写文件，写失败直接报错
 */

import type { Plugin, UserConfig } from 'vite'

import path from 'node:path'
import { parseEnv } from 'node:util'
import { loadEnv, resolveEnvPrefix } from 'vite'
import { mkdirSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'

import { ConventionsError } from '../errors.ts'
import { projectRoot, missingDefaults } from '../defaults.ts'

export interface EnvironmentOptions {
  /**
   * 生成类型文件的位置（相对项目根目录），`false` 不生成
   * @default 'src/environment.d.ts'
   */
  dts?: false | string
}

type EnvironmentValue =
  | EnvironmentValue[]
  | boolean
  | number
  | string
  | null
  | {
      [key: string]: EnvironmentValue
    }

/**
 * 把环境变量的字符串值解析成对应的类型：
 * `true` / `false` → 布尔值；转回字符串后不变的数字 → 数字（`1.10`、`0123` 保持字符串）；
 * 以 `{` 或 `[` 开头且是合法 JSON → JSON；其余保持字符串。不对值求值。
 */
function parseValue(raw: string): EnvironmentValue {
  if (raw === 'true') return true
  if (raw === 'false') return false
  const number = Number(raw)
  if (raw.trim() !== '' && String(number) === raw) return number
  if (/^\s*[[{]/.test(raw)) {
    try {
      return JSON.parse(raw) as EnvironmentValue
    } catch {
      return raw
    }
  }
  return raw
}

/** 解析后不是字符串的值，作为 `define` 的缺省值：字符串 Vite 自己就会替换，用户写了的同名 define 优先 */
function defineDefaults(config: UserConfig, mode: string): Partial<UserConfig> | undefined {
  if (config.envDir === false) return undefined
  const environmentDirectory = path.resolve(projectRoot(config), config.envDir ?? '')
  const loaded = loadEnv(mode, environmentDirectory, resolveEnvPrefix(config))
  const define: Record<string, string> = {}
  for (const [key, raw] of Object.entries(loaded)) {
    const value = parseValue(raw)
    if (typeof value !== 'string') define[`import.meta.env.${key}`] = JSON.stringify(value)
  }
  return missingDefaults(config, { define })
}

const IDENTIFIER = /^[A-Z_a-z$][\w$]*$/

/** 按码点排序，结果不随系统语言变化 */
function compareStrings(a: string, b: string): number {
  if (a === b) return 0
  return a < b ? -1 : 1
}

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
function committedEnvironmentFiles(directory: string): string[] {
  if (!existsSync(directory)) return []
  return readdirSync(directory)
    .filter((file) => /^\.env(?:\.[\w.-]+)?$/.test(file) && !file.endsWith('.local'))
    .toSorted(compareStrings)
    .map((file) => path.join(directory, file))
}

/** 生成类型文件的内容；没有带前缀的变量时返回 `undefined` */
function renderDeclaration(files: string[], prefixes: string[]): string | undefined {
  const variables: Record<string, Variable> = {}
  for (const file of files) {
    const content = readFileSync(file, 'utf8')
    const comments = commentsOf(content)
    const parsed = Object.entries(parseEnv(content))
    for (const [key, raw] of parsed) {
      if (raw === undefined || prefixes.every((prefix) => !key.startsWith(prefix))) continue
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
  return [
    '// 由 @ruleo/vite-config 根据 .env 文件生成，不要手改：改了 .env 后运行 pnpm dev 或 pnpm build 更新',
    '',
    '// prettier-ignore',
    'interface ImportMetaEnv {',
    ...members,
    '}',
    '',
  ].join('\n')
}

function writeDeclaration(file: string, content: string): void {
  if (existsSync(file) && readFileSync(file, 'utf8') === content) return
  try {
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, content)
  } catch (error) {
    throw new ConventionsError(
      `无法写入环境变量的类型文件 ${file}：检查路径和权限，或用 conventions({ env: { dts: '...' } }) 换个位置`,
      [String(error)],
    )
  }
}

export function environmentPlugin(options: EnvironmentOptions): Plugin {
  const { dts = 'src/environment.d.ts' } = options
  return {
    name: 'ruleo:env',
    config(config, { mode }) {
      return defineDefaults(config, mode)
    },
    configResolved(config) {
      if (dts === false || config.envDir === false) return
      const content = renderDeclaration(
        committedEnvironmentFiles(config.envDir),
        resolveEnvPrefix({ envPrefix: config.envPrefix }),
      )
      if (content !== undefined) writeDeclaration(path.resolve(config.root, dts), content)
    },
  }
}
