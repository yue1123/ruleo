/**
 * 根据要提交的 `.env*` 文件（不读 `*.local`）生成 `ImportMetaEnv` 的类型声明，按模式合并并展开 `${VAR}`。
 * 生成的声明要能直接通过使用方的 lint 和依赖检查；带 `// prettier-ignore`，不用模仿 Prettier 的排版。
 */

import path from 'node:path'
import { parseEnv } from 'node:util'
import { expand } from 'dotenv-expand'
import { existsSync, readdirSync, readFileSync } from 'node:fs'

import type { EnvironmentValue } from './parse.ts'

import { ConventionsError } from '../../shared/errors.ts'
import { toPosix, compareStrings } from '../../shared/files.ts'
import { IDENTIFIER, parseValue, assertVariableName } from './parse.ts'

/** 生成文件的第一行，也用来认出旧的生成文件（`assertNotStale`）：不要改这句话，改了以后已有项目里的旧文件就认不出来了 */
const HEADER =
  '// 由 @ruleo/vite-config 根据 .env 文件生成，不要手改：改了 .env 后运行 pnpm dev 或 pnpm build 更新'

/**
 * 属性名是 .env 里的变量名和 JSON 值的键名（如 `VITE_apiUrl`、`base_url`），注释也是照抄的（`# * 一项` 会成为 ` * * 一项`），
 * 都不由这个文件决定，所以在文件里关掉查它们的两条规则，文件叫什么名字、放在哪里都管用。
 * 前提是项目的 ESLint 加载了 typescript-eslint 和 jsdoc 两个插件（`@ruleo/eslint-config` 都带着）：行内设置点名一条
 * 没加载的规则时 ESLint 会报「找不到规则定义」，所以 `@ruleo/eslint-config` 给这两条规则改名、换插件时这里要跟着改。
 * 写成规则设置（`eslint 规则: "off"`）而不是 `eslint-disable`：没有可拦的报错时，禁用注释自己会被报成多余的
 */
const LINT_SETTINGS =
  '/* eslint @typescript-eslint/naming-convention: "off", jsdoc/no-multi-asterisks: "off" -- 属性名和注释照 .env 里的原样写 */'

/**
 * Vite 默认把没声明的变量当成 `any`，名字写错了类型检查照样通过。声明这个选项后只认写出来的名字，见 Vite 文档「IntelliSense for TypeScript」。
 * 不在 .env 里的变量（只由 CI、`*.local` 给的）要由项目自己在另一个 .d.ts 里补进 ImportMetaEnv
 */
const STRICT_NAMES = [
  '// 只认上面写出来的变量，名字写错时类型检查报错。不在 .env 里的变量，在自己的 .d.ts 里补进 ImportMetaEnv',
  '// prettier-ignore',
  'interface ViteTypeOptions {',
  '  strictImportMetaEnv: unknown',
  '}',
]

function unionOf(types: string[]): string {
  return [...new Set(types)].toSorted(compareStrings).join(' | ')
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

// 注释要写进文档注释里：里面的 `*/`（glob、路径里很常见，如 `src/**/*.ts`）会让文档注释提前结束，后面的字变成代码。
// 按 JSDoc 的惯例写成 `*\/`，编辑器的悬浮提示里照样显示成 `*/`
function escapeComment(text: string): string {
  return text.replaceAll('*/', String.raw`*\/`)
}

/** `.env` 文件中每个变量上方紧挨着的 `#` 注释 */
function commentsOf(content: string): Map<string, string[]> {
  const comments = new Map<string, string[]>()
  let pending: string[] = []
  for (const line of content.split(/\r?\n/)) {
    const comment = /^\s*#\s?(.*)$/.exec(line)
    if (comment) {
      pending.push(escapeComment((comment[1] ?? '').trim()))
      continue
    }
    const key = /^\s*(?:export\s+)?([\w.-]+)\s*=/.exec(line)?.[1]
    if (key && pending.length > 0) comments.set(key, pending)
    pending = []
  }
  return comments
}

/** envDir 下要提交的 `.env`、`.env.<mode>` 文件（不含 `*.local`） */
export function committedEnvironmentFiles(directory: string): string[] {
  if (!existsSync(directory)) return []
  return readdirSync(directory)
    .filter((file) => /^\.env(?:\.[\w.-]+)?$/.test(file) && !file.endsWith('.local'))
    .toSorted(compareStrings)
    .map((file) => path.join(directory, file))
}

interface EnvironmentFile {
  name: string
  values: Record<string, string>
  comments: Map<string, string[]>
}

function readEnvironmentFile(file: string, prefixes: string[]): EnvironmentFile {
  const name = path.basename(file)
  const content = readFileSync(file, 'utf8')
  const entries = Object.entries(parseEnv(content))
  const values: Record<string, string> = {}
  for (const [key, raw] of entries) {
    if (raw === undefined) continue
    if (prefixes.some((prefix) => key.startsWith(prefix))) assertVariableName(key, name)
    values[key] = raw
  }
  return { name, values, comments: commentsOf(content) }
}

/**
 * 每个模式最后得到的变量，和 Vite 的 `loadEnv` 一样：`.env` 在前、`.env.<mode>` 在后，后面的覆盖前面的，
 * 合并后展开 `${VAR}`（同一个 dotenv-expand）。只用要提交的文件、不读 `process.env`：
 * 生成的类型要提交，不能随本机的 `*.local` 和 shell 环境变化。
 * 只有 `.env` 时也算一个模式（没有自己文件的模式，如 development）
 */
function modeEnvironments(files: EnvironmentFile[]): Record<string, string>[] {
  const base = files.find(({ name }) => name === '.env')
  const modes = files.filter((file) => file !== base)
  const combinations = base
    ? [[base], ...modes.map((mode) => [base, mode])]
    : modes.map((mode) => [mode])
  return combinations.map((combination) => {
    const parsed: Record<string, string> = Object.assign(
      {},
      ...combination.map(({ values }) => values),
    )
    expand({ parsed, processEnv: {} })
    return parsed
  })
}

/** 生成类型文件的内容；没有带前缀的变量时返回 `undefined` */
export function renderDeclaration(files: string[], prefixes: string[]): string | undefined {
  const loaded = files.map((file) => readEnvironmentFile(file, prefixes))
  const variables = new Map<string, string[]>()
  for (const environment of modeEnvironments(loaded)) {
    for (const [key, value] of Object.entries(environment)) {
      if (prefixes.every((prefix) => !key.startsWith(prefix))) continue
      const types = variables.get(key) ?? []
      variables.set(key, types)
      types.push(typeOf(parseValue(value), '  '))
    }
  }
  if (variables.size === 0) return undefined
  const members = [...variables]
    .toSorted(([a], [b]) => compareStrings(a, b))
    .map(([key, types]) => {
      // 注释取第一个写了这个变量的文件里的
      const comment = loaded.find(({ comments }) => comments.has(key))?.comments.get(key)
      const documentation = comment
        ? comment.length === 1
          ? `  /** ${comment[0]} */\n`
          : `  /**\n${comment.map((line) => `   * ${line}`.trimEnd()).join('\n')}\n   */\n`
        : ''
      return `${documentation}  readonly ${key}: ${unionOf(types)}`
    })
  return [
    HEADER,
    LINT_SETTINGS,
    '',
    '// prettier-ignore',
    'interface ImportMetaEnv {',
    ...members,
    '}',
    '',
    ...STRICT_NAMES,
    '',
  ].join('\n')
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
