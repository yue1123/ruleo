/**
 * 模板仓库根目录的 generators.json：声明有哪些生成器、名字和选项怎么写、模板在哪个目录。
 * 在这里一次解析成 `Generator`，之后的代码只认解析好的形状。
 *
 *   {
 *     "schemaVersion": 1,
 *     "generators": {
 *       "page": {
 *         "description": "新建一个页面",
 *         "name": { "description": "页面路径，相对 src/pages/", "example": "users/[id]", "pattern": "[a-z0-9/[\\]-]+" },
 *         "options": { "layout": { "description": "布局", "choices": ["default", "blank"], "default": "default" } },
 *         "frameworks": { "vue": "generators/page/vue", "react": "generators/page/react" }
 *       }
 *     }
 *   }
 *
 * 严格校验，写法照 @ruleo/create 的 templates.json：多余的键、类型不对、目录不存在都报错。
 * 这些都是模板仓库的问题，模板仓库的 CI 跑一遍 generate 就能拦下，所以宁可报错也不猜。
 */

import path from 'node:path'
import { statSync, lstatSync, existsSync, readFileSync } from 'node:fs'

import type { Framework } from '../../index.ts'
import type { NameSpec, Generator, GeneratorOption } from './types.ts'

import { generateError } from './errors.ts'
import { nameProblem, pathProblem, compilePattern } from './names.ts'

export const MANIFEST_FILE = 'generators.json'

/** 本 CLI 认识的格式版本；模板仓库改了结构时加一，旧 CLI 提示升级，而不是生成出错的文件 */
const SCHEMA_VERSION = 1

/** 生成器名写在命令行上，和 @ruleo/create 的模板名同一个写法 */
const GENERATOR_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u
/** 选项名是模板里的变量名 */
const OPTION_NAME = /^[a-z][a-zA-Z0-9]*$/u
/** 内置的变量，选项不能和它们重名 */
const BUILTIN_VARIABLES = new Set(['name', 'path', 'directory'])
const FRAMEWORKS: readonly string[] = ['vue', 'react'] satisfies Framework[]

const TOP_KEYS = ['schemaVersion', 'generators']
const GENERATOR_KEYS = ['description', 'name', 'options', 'files', 'frameworks', 'base']
const NAME_KEYS = ['description', 'example', 'pattern']
const OPTION_KEYS = ['description', 'choices', 'default', 'required']

export interface Manifest {
  /** 按 generators.json 里写的顺序 */
  generators: Generator[]
}

/** 读取并校验；写错时报错，第一句是改法 */
export function readManifest(root: string): Manifest {
  const file = path.join(root, MANIFEST_FILE)
  // 读了它指向的文件，解析失败的报错里会带出那个文件开头的内容
  if (lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink() === true) {
    throw invalid(
      `在模板仓库里把 ${MANIFEST_FILE} 换成普通文件：它是符号链接，可能指到模板仓库外面。`,
    )
  }
  if (!existsSync(file)) {
    throw invalid(
      `检查 generate.source / --source 是不是指向模板仓库，或在模板仓库的根目录加上 ${MANIFEST_FILE}：模板仓库根目录没有这个文件。`,
    )
  }
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    throw invalid(`在模板仓库里修正 ${MANIFEST_FILE}：它不是合法的 JSON。\n${String(error)}`)
  }
  const manifest = record(raw, MANIFEST_FILE, '{ "schemaVersion": 1, "generators": { … } }')
  const { schemaVersion } = manifest
  if (typeof schemaVersion === 'number' && schemaVersion > SCHEMA_VERSION) {
    throw invalid(
      `升级 @ruleo/cli 后再运行：模板仓库的 ${MANIFEST_FILE} 是第 ${String(schemaVersion)} 版格式，这个 CLI 只认识第 ${String(SCHEMA_VERSION)} 版。`,
    )
  }
  if (schemaVersion !== SCHEMA_VERSION) {
    throw invalid(
      `在模板仓库里把 ${MANIFEST_FILE} 的 schemaVersion 写成 ${String(SCHEMA_VERSION)}。`,
    )
  }
  onlyKeys(manifest, TOP_KEYS, MANIFEST_FILE)
  const where = `${MANIFEST_FILE} 的 generators`
  const declared = Object.entries(record(manifest.generators, where, '{ "page": { … } }'))
  if (declared.length === 0) throw invalid(`在模板仓库里给 ${where} 至少加一个生成器。`)
  return { generators: declared.map(([name, value]) => readGenerator(root, name, value)) }
}

function readGenerator(root: string, generator: string, value: unknown): Generator {
  const where = `${MANIFEST_FILE} 的 generators.${generator}`
  if (!GENERATOR_NAME.test(generator)) {
    throw invalid(
      `在模板仓库里把生成器名 ${generator} 改成 kebab-case（小写字母、数字和 -）：它要写在命令行上。`,
    )
  }
  const declared = record(value, where, '{ "description": "…", "name": { … }, "files": "…" }')
  onlyKeys(declared, GENERATOR_KEYS, where)
  const common = {
    generator,
    description: text(declared.description, `${where}.description`, '一句说明，列表里给使用者看'),
    name: readNameSpec(generator, declared.name, `${where}.name`),
    options: readOptions(declared.options, `${where}.options`),
  }
  const base = readBase(declared.base, `${where}.base`)
  if ((declared.files === undefined) === (declared.frameworks === undefined)) {
    throw invalid(
      `在模板仓库里给 ${where} 写 files 和 frameworks 中的一个：files 是不分框架的模板目录，frameworks 是每个框架一个目录。`,
    )
  }
  if (declared.files !== undefined) {
    return { ...common, base, files: directory(root, declared.files, `${where}.files`) }
  }
  if (base === 'root') {
    throw invalid(
      `在模板仓库里把 ${where} 的 frameworks 换成 files，或去掉 "base": "root"：写到仓库根目录的生成器没有框架可选。`,
    )
  }
  return {
    ...common,
    base,
    frameworks: readFrameworks(root, declared.frameworks, `${where}.frameworks`),
  }
}

function readNameSpec(generator: string, value: unknown, where: string): NameSpec {
  const declared = record(value, where, '{ "description": "…", "example": "…" }')
  onlyKeys(declared, NAME_KEYS, where)
  const pattern = optionalString(declared.pattern, `${where}.pattern`)
  if (pattern === '') throw invalid(`在模板仓库里去掉空的 ${where}.pattern，或写上正则。`)
  if (pattern !== undefined) {
    try {
      compilePattern(pattern)
    } catch (error) {
      throw invalid(
        `在模板仓库里修正 ${where}.pattern：它不是合法的正则（按 u 模式解析）。\n${String(error)}`,
      )
    }
  }
  const spec = {
    description: text(declared.description, `${where}.description`, '名字怎么写'),
    example: text(declared.example, `${where}.example`, '一个能直接用的名字，agent 照着写'),
    ...(pattern !== undefined && { pattern }),
  }
  const problem = nameProblem({ generator, name: spec }, spec.example)
  if (problem !== undefined) {
    throw invalid(
      `在模板仓库里改 ${where}.example：${spec.example} ${problem}，照着它写的名字会被拒绝。`,
    )
  }
  return spec
}

function readOptions(value: unknown, where: string): Record<string, GeneratorOption> {
  if (value === undefined) return {}
  const declared = record(value, where, '{ "title": { "description": "…" } }')
  return Object.fromEntries(
    Object.entries(declared).map(([key, option]) => [key, readOption(key, option, where)]),
  )
}

function readOption(key: string, value: unknown, parent: string): GeneratorOption {
  if (!OPTION_NAME.test(key)) {
    throw invalid(
      `在模板仓库里把 ${parent} 的 ${key} 改成 camelCase（字母开头，只有字母和数字）：选项名也是模板里的变量名。`,
    )
  }
  if (BUILTIN_VARIABLES.has(key)) {
    throw invalid(
      `在模板仓库里给 ${parent} 的 ${key} 换个名字：path、name、directory 是内置的变量（整个名字、名字的最后一段、去掉最后一段的部分）。`,
    )
  }
  const where = `${parent}.${key}`
  const declared = record(value, where, '{ "description": "…" }')
  onlyKeys(declared, OPTION_KEYS, where)
  const description = text(declared.description, `${where}.description`, '这个选项是什么')
  const choices = readChoices(declared.choices, `${where}.choices`)
  const fallback = optionalString(declared.default, `${where}.default`)
  const { required } = declared
  if (required !== undefined && typeof required !== 'boolean') {
    throw invalid(`在模板仓库里把 ${where}.required 写成 true 或 false。`)
  }
  if (required === true && fallback !== undefined) {
    throw invalid(`在模板仓库里去掉 ${where} 的 default 或 required：必填的选项用不到默认值。`)
  }
  if (choices !== undefined && fallback === undefined && required !== true) {
    throw invalid(
      `在模板仓库里给 ${where} 加上 default 或 "required": true：有 choices 时两个都没写，不写 --set 就会得到 choices 以外的空值。`,
    )
  }
  if (fallback !== undefined && choices !== undefined && !choices.includes(fallback)) {
    throw invalid(
      `在模板仓库里把 ${where}.default 改成 choices 里的值（${choices.join('、')}），或去掉 default。`,
    )
  }
  return {
    description,
    ...(choices !== undefined && { choices }),
    ...(fallback !== undefined && { default: fallback }),
    ...(required === true && { required }),
  }
}

function readChoices(value: unknown, where: string): string[] | undefined {
  if (value === undefined) return undefined
  const isList =
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((choice) => typeof choice === 'string' && choice !== '')
  if (!isList) {
    throw invalid(`在模板仓库里把 ${where} 写成非空字符串的数组，如 ["default", "blank"]。`)
  }
  const choices = value as string[]
  const repeated = choices.filter((choice, index) => choices.indexOf(choice) !== index)
  if (repeated.length > 0) {
    throw invalid(`在模板仓库里去掉 ${where} 里重复的 ${[...new Set(repeated)].join('、')}。`)
  }
  return choices
}

function readBase(value: unknown, where: string): Generator['base'] {
  if (value === undefined) return 'package'
  if (value === 'package' || value === 'root') return value
  throw invalid(
    `在模板仓库里把 ${where} 写成 "package"（目标包的目录，默认）或 "root"（仓库根目录）。`,
  )
}

function readFrameworks(
  root: string,
  value: unknown,
  where: string,
): Partial<Record<Framework, string>> {
  const declared = Object.entries(record(value, where, '{ "vue": "…", "react": "…" }'))
  if (declared.length === 0) throw invalid(`在模板仓库里给 ${where} 至少写一个框架的模板目录。`)
  const unknown = declared.find(([framework]) => !FRAMEWORKS.includes(framework))
  if (unknown !== undefined) {
    throw invalid(
      `在模板仓库里把 ${where}.${unknown[0]} 改成 ${FRAMEWORKS.join(' 或 ')}：ruleo 只认得出这两个框架。`,
    )
  }
  return Object.fromEntries(
    declared.map(([framework, directoryPath]) => [
      framework,
      directory(root, directoryPath, `${where}.${framework}`),
    ]),
  )
}

/** 模板目录：相对模板仓库根目录，要存在 */
function directory(root: string, value: unknown, where: string): string {
  const relative = text(value, where, '模板目录，相对模板仓库根目录，如 "generators/page/vue"')
  const problem = pathProblem(relative)
  if (problem !== undefined) {
    throw invalid(`在模板仓库里改 ${where}：${relative} ${problem}，要写相对模板仓库根目录的目录。`)
  }
  const absolute = path.join(root, relative)
  if (!existsSync(absolute) || !statSync(absolute).isDirectory()) {
    throw invalid(`在模板仓库里建上 ${relative}/ 目录，或改 ${where}：模板仓库里没有这个目录。`)
  }
  return relative
}

function record(value: unknown, where: string, example: string): Record<string, unknown> {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>
  }
  throw invalid(`在模板仓库里把 ${where} 写成对象：${example}。`)
}

/** 多余的键报错：键名写错（option、framework）时那一段会整个不生效 */
function onlyKeys(value: Record<string, unknown>, allowed: string[], where: string): void {
  const extra = Object.keys(value).filter((key) => !allowed.includes(key))
  if (extra.length > 0) {
    throw invalid(
      `在模板仓库里去掉 ${where} 里的 ${extra.join('、')}：这里只能写 ${allowed.join('、')}。`,
    )
  }
}

/** 必填、非空的字符串 */
function text(value: unknown, where: string, hint: string): string {
  if (typeof value === 'string' && value.trim() !== '') return value
  throw invalid(`在模板仓库里给 ${where} 写上字符串：${hint}。`)
}

/** 可以不写；写了要是字符串（可以是空字符串） */
function optionalString(value: unknown, where: string): string | undefined {
  if (value === undefined || typeof value === 'string') return value
  throw invalid(`在模板仓库里把 ${where} 写成字符串，或去掉它。`)
}

function invalid(message: string): Error {
  return generateError('MANIFEST_INVALID', message)
}
