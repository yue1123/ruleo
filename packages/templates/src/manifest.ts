/**
 * 模板仓库根目录的 templates.json：列出模板和每个模板用到的层。
 *
 *   {
 *     "schemaVersion": 1,
 *     "templates": {
 *       "vue-app": { "description": "Vue 应用", "layers": ["base", "eslint"], "starters": ["src/pages"] }
 *     }
 *   }
 *
 * 层在 layers/<层>/，模板自己的文件在 templates/<模板>/。
 */

import path from 'node:path'
import { statSync, lstatSync, existsSync, readFileSync } from 'node:fs'

import { isRecord } from './json.ts'
import { TemplateError } from './errors.ts'

export const MANIFEST_FILE = 'templates.json'

/** 本 CLI 认识的清单格式版本；模板仓库改了结构时加一，旧 CLI 会提示升级而不是生成出错的项目 */
export const SCHEMA_VERSION = 1

export interface Template {
  name: string
  description: string
  /** 按顺序叠加的层，最后叠加 templates/<name>/ */
  layers: string[]
  /** 起始代码：生成以后归项目的文件和目录，路径相对项目根目录。项目动过其中一个，升级就不再碰它们（见 upgrade.ts） */
  starters: string[]
}

export interface Manifest {
  templates: Template[]
}

const TEMPLATE_KEYS = new Set(['description', 'layers', 'starters'])

/** 模板名和层名都是目录名，不能带路径分隔符或 .. */
const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** 读取并校验清单；写错时报错，第一行说明怎么改 */
export function readManifest(root: string): Manifest {
  const file = path.join(root, MANIFEST_FILE)
  // 读了它指向的文件，解析失败的报错里会带出那个文件开头的内容
  if (lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink() === true) {
    throw new TemplateError(
      `${MANIFEST_FILE} 是符号链接，可能指到模板仓库外面，在模板仓库里换成普通文件。`,
    )
  }
  if (!existsSync(file)) {
    throw new TemplateError(`模板仓库根目录没有 ${MANIFEST_FILE}，检查 --source 是否指向模板仓库。`)
  }
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    throw new TemplateError(`${MANIFEST_FILE} 不是合法的 JSON，修正后再运行。\n${String(error)}`)
  }
  if (!isRecord(raw)) throw new TemplateError(`${MANIFEST_FILE} 要写成对象。`)

  const { schemaVersion } = raw
  if (typeof schemaVersion === 'number' && schemaVersion > SCHEMA_VERSION) {
    throw new TemplateError(
      `升级 ruleo 后再运行（ruleo self-update）：模板仓库的 ${MANIFEST_FILE} 是第 ${schemaVersion} 版格式，这个版本只认识第 ${SCHEMA_VERSION} 版。`,
    )
  }
  if (schemaVersion !== SCHEMA_VERSION) {
    throw new TemplateError(`${MANIFEST_FILE} 的 schemaVersion 要写成 ${SCHEMA_VERSION}。`)
  }

  const unknownKeys = Object.keys(raw).filter(
    (key) => key !== 'schemaVersion' && key !== 'templates',
  )
  if (unknownKeys.length > 0) {
    throw new TemplateError(
      `${MANIFEST_FILE} 只能写 schemaVersion 和 templates，去掉 ${unknownKeys.join('、')}。`,
    )
  }
  if (!isRecord(raw.templates) || Object.keys(raw.templates).length === 0) {
    throw new TemplateError(`${MANIFEST_FILE} 的 templates 要写成对象，至少有一个模板。`)
  }

  const templates = Object.entries(raw.templates).map(([name, value]) =>
    readTemplate(root, name, value),
  )
  return { templates }
}

function readTemplate(root: string, name: string, value: unknown): Template {
  const where = `${MANIFEST_FILE} 的 templates.${name}`
  if (!NAME_PATTERN.test(name)) {
    throw new TemplateError(
      `模板名 ${name} 只能用小写字母、数字和 -，它也是 templates/ 下的目录名。`,
    )
  }
  if (!isRecord(value)) {
    throw new TemplateError(`${where} 要写成对象：{ "description": "...", "layers": [...] }。`)
  }
  const unknownKeys = Object.keys(value).filter((key) => !TEMPLATE_KEYS.has(key))
  if (unknownKeys.length > 0) {
    throw new TemplateError(
      `${where} 只能写 description、layers 和 starters，去掉 ${unknownKeys.join('、')}。`,
    )
  }
  if (typeof value.description !== 'string' || value.description === '') {
    throw new TemplateError(`${where}.description 要写一句说明，创建时会显示给使用者。`)
  }
  const { layers } = value
  if (!Array.isArray(layers) || layers.some((layer) => typeof layer !== 'string')) {
    throw new TemplateError(`${where}.layers 要写成层名的数组，如 ["base", "eslint"]。`)
  }
  const duplicated = layers.filter((layer, index) => layers.indexOf(layer) !== index)
  if (duplicated.length > 0) {
    throw new TemplateError(
      `${where}.layers 里 ${duplicated.join('、')} 写了不止一次，去掉重复的。`,
    )
  }
  for (const layer of layers) {
    if (!NAME_PATTERN.test(layer)) {
      throw new TemplateError(
        `${where}.layers 里的 ${layer} 只能用小写字母、数字和 -，它是 layers/ 下的目录名。`,
      )
    }
    if (!isDirectory(path.join(root, 'layers', layer))) {
      throw new TemplateError(
        `${where}.layers 里的 ${layer} 在模板仓库里没有对应的 layers/${layer}/ 目录。`,
      )
    }
  }
  if (!isDirectory(path.join(root, 'templates', name))) {
    throw new TemplateError(`模板 ${name} 在模板仓库里没有对应的 templates/${name}/ 目录。`)
  }
  return { name, description: value.description, layers, starters: readStarters(value, where) }
}

function readStarters({ starters = [] }: Record<string, unknown>, where: string): string[] {
  if (!Array.isArray(starters) || starters.some((item) => typeof item !== 'string')) {
    throw new TemplateError(`${where}.starters 要写成路径的数组，如 ["src/main.ts", "src/pages"]。`)
  }
  const invalid = starters.find(
    (item) =>
      item === '.' ||
      path.posix.normalize(item) !== item ||
      /^(?:\.\.)?\/|^\.\.$|\/$|\\|\*/u.test(item),
  )
  if (invalid !== undefined) {
    throw new TemplateError(
      `${where}.starters 里的 ${JSON.stringify(invalid)} 改成相对项目根目录的文件或目录，如 "src/pages"：不带开头的 ./ 和结尾的 /，也不支持通配符。`,
    )
  }
  return starters
}

function isDirectory(directory: string): boolean {
  return existsSync(directory) && statSync(directory).isDirectory()
}
