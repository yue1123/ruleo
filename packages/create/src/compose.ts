/**
 * 按层组合出一个模板的全部文件：依次叠加 layers/<层>/，最后叠加 templates/<模板>/。
 *
 * - package.json（包括 monorepo 子包的）出现在多个层里时深合并：对象逐个键合并，数组合并去重，同一个键写了不同的值时报错
 * - 其他文件出现在多个层里时报错：静默覆盖会把层之间的冲突藏起来
 */

import path from 'node:path'
import { readdirSync, readFileSync } from 'node:fs'

import type { Template } from './manifest.ts'

import { isRecord } from './json.ts'
import { CreateError } from './errors.ts'

export const PACKAGE_JSON = 'package.json'

export interface ComposedTemplate {
  /** 除 package.json 以外的文件，键是相对项目根目录的路径（用 / 分隔） */
  files: Map<string, Buffer>
  /** 合并后的各个 package.json，键同上（根目录的是 `package.json`） */
  packageJsons: Map<string, Record<string, unknown>>
}

export function composeTemplate(root: string, template: Template): ComposedTemplate {
  const sources = [
    ...template.layers.map((layer) => ({
      label: `层 ${layer}`,
      directory: path.join(root, 'layers', layer),
    })),
    { label: `模板 ${template.name}`, directory: path.join(root, 'templates', template.name) },
  ]
  const files = new Map<string, Buffer>()
  const fileOrigins = new Map<string, string>()
  const packageJsons = new Map<string, Record<string, unknown>>()
  const merger = new JsonMerger()

  for (const { label, directory } of sources) {
    for (const file of listFiles(directory, label)) {
      const content = readFileSync(path.join(directory, file))
      if (path.posix.basename(file) === PACKAGE_JSON) {
        const parsed = parsePackageJson(content, `${label} 的 ${file}`)
        packageJsons.set(file, merger.merge(packageJsons.get(file) ?? {}, parsed, { file, label }))
        continue
      }
      const previous = fileOrigins.get(file)
      if (previous !== undefined) {
        throw new CreateError(
          `${file} 同时出现在${previous} 和${label} 里，只能放在其中一处（只有 ${PACKAGE_JSON} 会合并）。`,
        )
      }
      fileOrigins.set(file, label)
      files.set(file, content)
    }
  }
  return { files, packageJsons }
}

/**
 * 不进入生成项目的文件和目录：系统、编辑器、依赖安装留下的杂物。
 * 直接读本地工作区时它们可能混在模板目录里，按 git 拉取时一般不会有，跳过它们两种方式的结果才一致。
 */
const SKIPPED_NAMES = new Set(['.DS_Store', 'Thumbs.db', 'node_modules', '.git'])

/** 目录下所有文件的相对路径（用 / 分隔），按路径排序；遇到符号链接报错 */
function listFiles(directory: string, label: string, prefix = ''): string[] {
  const files: string[] = []
  const entries = readdirSync(path.join(directory, prefix), { withFileTypes: true })
  for (const entry of entries) {
    if (SKIPPED_NAMES.has(entry.name)) continue
    const relative = prefix === '' ? entry.name : `${prefix}/${entry.name}`
    if (entry.isSymbolicLink()) {
      throw new CreateError(
        `${label} 里的 ${relative} 是符号链接，生成项目时不会复制符号链接，换成普通文件。`,
      )
    }
    if (entry.isDirectory()) files.push(...listFiles(directory, label, relative))
    else if (entry.isFile()) files.push(relative)
  }
  return files.toSorted(compareStrings)
}

function parsePackageJson(content: Buffer, where: string): Record<string, unknown> {
  let parsed: unknown
  try {
    parsed = JSON.parse(content.toString('utf8'))
  } catch (error) {
    throw new CreateError(`${where} 不是合法的 JSON，修正后再运行。\n${String(error)}`)
  }
  if (!isRecord(parsed)) throw new CreateError(`${where} 要写成对象。`)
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
    const result: Record<string, unknown> = { ...target }
    for (const [key, value] of Object.entries(source)) {
      const childPath = keyPath === '' ? key : `${keyPath}.${key}`
      const { file, label } = origin
      const originKey = `${file}#${childPath}`
      const existing = result[key]
      if (existing === undefined) {
        // 嵌套对象也逐个键记下来源，后面的层改其中某个键时才能报出是哪一层写的
        result[key] = isRecord(value) ? this.merge({}, value, origin, childPath) : value
        this.origins.set(originKey, label)
      } else if (isRecord(existing) && isRecord(value)) {
        result[key] = this.merge(existing, value, origin, childPath)
      } else if (Array.isArray(existing) && Array.isArray(value)) {
        result[key] = mergeArrays(existing, value)
      } else if (JSON.stringify(existing) !== JSON.stringify(value)) {
        const previous = this.origins.get(originKey) ?? '前面的层'
        throw new CreateError(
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
