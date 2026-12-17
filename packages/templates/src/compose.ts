/**
 * 按层组合出一个模板的全部文件：依次叠加 layers/<层>/，最后叠加 templates/<模板>/。
 *
 * - package.json（包括 monorepo 子包的）出现在多个层里时深合并：对象逐个键合并，数组合并去重，同一个键写了不同的值时报错
 * - 其他文件出现在多个层里时报错：静默覆盖会把层之间的冲突藏起来
 * - 写入时会撞上的路径也在这里报错，免得写到一半才失败：只差大小写（不区分大小写的文件系统上互相覆盖）、
 *   一处是文件另一处是同名目录
 */

import path from 'node:path'
import { lstatSync, readdirSync, readFileSync } from 'node:fs'

import type { Template } from './manifest.ts'

import { isRecord } from './json.ts'
import { TemplateError } from './errors.ts'

export const PACKAGE_JSON = 'package.json'

export interface ComposedTemplate {
  /** 除 package.json 以外的文件，键是相对项目根目录的路径（用 / 分隔） */
  files: Map<string, Buffer>
  /** 合并后的各个 package.json，键同上（根目录的是 `package.json`） */
  packageJsons: Map<string, Record<string, unknown>>
}

/**
 * `includedFiles`：只读这些文件（相对模板仓库根目录，用 / 分隔），没给时读目录下的所有文件。
 * 直接读本地 git 仓库的工作区时由 source.ts 按 .gitignore 列出，和按 git 拉取的结果一致
 */
export function composeTemplate(
  root: string,
  template: Template,
  includedFiles?: ReadonlySet<string>,
): ComposedTemplate {
  const sources = [
    ...template.layers.map((layer) => ({ label: `层 ${layer}`, prefix: `layers/${layer}` })),
    { label: `模板 ${template.name}`, prefix: `templates/${template.name}` },
  ]
  const files = new Map<string, Buffer>()
  const packageJsons = new Map<string, Record<string, unknown>>()
  const merger = new JsonMerger()
  const paths = new PathRegistry()

  for (const { label, prefix } of sources) {
    const directory = path.join(root, prefix)
    for (const file of listTemplateFiles(root, prefix, label, includedFiles)) {
      const previous = paths.add(file, label)
      const content = readFileSync(path.join(directory, file))
      if (path.posix.basename(file) === PACKAGE_JSON) {
        const parsed = parsePackageJson(content, `${label} 的 ${file}`)
        packageJsons.set(file, merger.merge(packageJsons.get(file) ?? {}, parsed, { file, label }))
        continue
      }
      if (previous !== undefined) {
        throw new TemplateError(
          `${file} 同时出现在${previous} 和${label} 里，只能放在其中一处（只有 ${PACKAGE_JSON} 会合并）。`,
        )
      }
      files.set(file, content)
    }
  }
  return { files, packageJsons }
}

interface PathEntry {
  /** 第一次出现时的写法 */
  path: string
  label: string
  kind: '文件' | '目录'
}

/** 记下每个文件和它的各级目录来自哪一处，查出写入时会撞上的路径 */
export class PathRegistry {
  /** 键是转成小写的路径 */
  private readonly entries = new Map<string, PathEntry>()

  /** 记下一个文件；同一个文件之前出现过时返回它第一次出现在哪一处（package.json 合并，其他文件由调用方报错） */
  add(file: string, label: string): string | undefined {
    let previous: string | undefined
    const segments = file.split('/')
    for (let index = 1; index <= segments.length; index++) {
      const current = segments.slice(0, index).join('/')
      const kind = index === segments.length ? '文件' : '目录'
      const key = current.toLowerCase()
      const existing = this.entries.get(key)
      if (existing === undefined) {
        this.entries.set(key, { path: current, label, kind })
      } else if (existing.path !== current) {
        throw new TemplateError(
          `${current}（${label}）和 ${existing.path}（${existing.label}）只差大小写，在不区分大小写的文件系统上会互相覆盖，把其中一个改名。`,
        )
      } else if (existing.kind !== kind) {
        throw new TemplateError(
          `${current} 在${existing.label} 里是${existing.kind}，在${label} 里是${kind}，生成时两者放不进同一个位置，把其中一个改名。`,
        )
      } else if (kind === '文件') {
        previous = existing.label
      }
    }
    return previous
  }
}

/**
 * 不进入生成项目的文件和目录：系统、编辑器、依赖安装留下的杂物。
 * 直接读本地工作区时它们可能混在模板目录里，按 git 拉取时一般不会有，跳过它们两种方式的结果才一致。
 */
const SKIPPED_NAMES = new Set(['.DS_Store', 'Thumbs.db', 'node_modules', '.git'])

/**
 * 模板仓库的 `prefix` 目录下的模板文件，路径相对这个目录（用 / 分隔），按码点排序：跳过杂物，
 * 只要 `includedFiles` 里有的（含义见 composeTemplate），遇到符号链接报错（`label` 说明是哪一处的），
 * 目录自己和它的上级也算：指到模板仓库外面时，会把使用者机器上的文件复制进项目
 */
export function listTemplateFiles(
  root: string,
  prefix: string,
  label: string,
  includedFiles?: ReadonlySet<string>,
): string[] {
  const link = symbolicLinkIn(root, prefix)
  if (link !== undefined) {
    throw new TemplateError(
      `${label} 的目录 ${link} 是符号链接，可能指到模板仓库外面，换成真正的目录。`,
    )
  }
  // git 输出的文件名是 NFC，macOS 上 readdir 读到的可能是 NFD，统一成 NFC 再比较
  const included = includedFiles && new Set([...includedFiles].map((file) => file.normalize('NFC')))
  return listFiles(path.join(root, prefix), label)
    .filter((file) => included?.has(`${prefix}/${file}`.normalize('NFC')) ?? true)
    .toSorted(compareStrings)
}

/** `relative`（用 / 分隔）从外到内的每一级里第一个符号链接；`root` 自己经过符号链接不算，那是使用者给的位置 */
function symbolicLinkIn(root: string, relative: string): string | undefined {
  const segments = relative.split('/')
  return segments
    .map((_, index) => segments.slice(0, index + 1).join('/'))
    .find((directory) => lstatSync(path.join(root, directory)).isSymbolicLink())
}

/** 目录下所有文件的相对路径（用 / 分隔），不排序；遇到符号链接报错 */
function listFiles(directory: string, label: string, prefix = ''): string[] {
  const files: string[] = []
  const entries = readdirSync(path.join(directory, prefix), { withFileTypes: true })
  for (const entry of entries) {
    if (SKIPPED_NAMES.has(entry.name)) continue
    const relative = prefix === '' ? entry.name : `${prefix}/${entry.name}`
    if (entry.isSymbolicLink()) {
      throw new TemplateError(
        `${label} 里的 ${relative} 是符号链接，生成项目时不会复制符号链接，换成普通文件。`,
      )
    }
    if (entry.isDirectory()) files.push(...listFiles(directory, label, relative))
    else if (entry.isFile()) files.push(relative)
  }
  return files
}

function parsePackageJson(content: Buffer, where: string): Record<string, unknown> {
  let parsed: unknown
  try {
    parsed = JSON.parse(content.toString('utf8'))
  } catch (error) {
    throw new TemplateError(`${where} 不是合法的 JSON，修正后再运行。\n${String(error)}`)
  }
  if (!isRecord(parsed)) throw new TemplateError(`${where} 要写成对象。`)
  return parsed
}

/** 深合并，并记住每个值来自哪一层，冲突时报出两边 */
class JsonMerger {
  private readonly origins = new Map<string, string>()

  merge(
    target: Record<string, unknown>,
    source: Record<string, unknown>,
    origin: { file: string; label: string },
    keyPath = '',
  ): Record<string, unknown> {
    // 不带原型的对象：constructor 这类键不会读到原型链上的值，__proto__ 键也只是普通的键
    const result: Record<string, unknown> = Object.assign(Object.create(null), target)
    const { file, label } = origin
    for (const [key, value] of Object.entries(source)) {
      const childPath = keyPath === '' ? key : `${keyPath}.${key}`
      const originKey = `${file}#${childPath}`
      const existing = result[key]
      if (!Object.hasOwn(result, key)) {
        // 嵌套对象也逐个键记下来源，后面的层改其中某个键时才能报出是哪一层写的
        result[key] = isRecord(value) ? this.merge({}, value, origin, childPath) : value
        this.origins.set(originKey, label)
      } else if (isRecord(existing) && isRecord(value)) {
        result[key] = this.merge(existing, value, origin, childPath)
      } else if (Array.isArray(existing) && Array.isArray(value)) {
        result[key] = mergeArrays(existing, value)
      } else if (JSON.stringify(existing) !== JSON.stringify(value)) {
        const previous = this.origins.get(originKey) ?? '前面的层'
        throw new TemplateError(
          `${file} 的 ${childPath} 在${previous} 和${label} 里写了不同的值，只在其中一处写它。`,
        )
      }
    }
    return result
  }
}

function mergeArrays(existing: unknown[], value: unknown[]): unknown[] {
  const seen = new Set(existing.map((item) => JSON.stringify(item)))
  return [...existing, ...value.filter((item) => !seen.has(JSON.stringify(item)))]
}

export function compareStrings(a: string, b: string): number {
  if (a === b) return 0
  return a < b ? -1 : 1
}
