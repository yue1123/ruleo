/**
 * 生成的项目记下自己从哪个模板来：根目录 package.json 的 `ruleo.template`。
 *
 * 只由工具写，给 `ruleo generate`（没写 --source 时从同一个模板仓库拉生成器）和以后的「加一层」「对照模板升级」读。
 * 写在 package.json 而不是 ruleo.config.ts：JSON 不会被 Knip、tsc、ESLint 当成代码，也不用往模板里加配置。
 */

import path from 'node:path'
import { readFileSync } from 'node:fs'

import type { Template } from './manifest.ts'
import type { SourceOrigin } from './source.ts'

import { isRecord } from './json.ts'
import { TemplateError } from './errors.ts'

/** package.json 里放这些信息的键：`ruleo.template` */
export const PROVENANCE_KEY = 'ruleo'

export interface TemplateProvenance extends SourceOrigin {
  /** 模板名 */
  name: string
  /** 模板用到的层，按组合的顺序 */
  layers: string[]
}

export function provenanceOf(template: Template, origin: SourceOrigin): TemplateProvenance {
  return { name: template.name, layers: [...template.layers], ...origin }
}

/**
 * 读项目根目录 package.json 里记下的模板来源。没有 package.json、没记过时是 undefined；
 * 记了但写坏了时报错：照着坏掉的地址拉取，报错会更难懂
 */
export function readProvenance(directory: string): TemplateProvenance | undefined {
  const file = path.join(directory, 'package.json')
  let packageJson: unknown
  try {
    packageJson = JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return undefined
  }
  if (!isRecord(packageJson)) return undefined
  const section = packageJson[PROVENANCE_KEY]
  const recorded = isRecord(section) ? section.template : undefined
  if (recorded === undefined) return undefined
  const where = `${file} 的 ${PROVENANCE_KEY}.template`
  if (
    !isRecord(recorded) ||
    typeof recorded.name !== 'string' ||
    !Array.isArray(recorded.layers) ||
    recorded.layers.some((layer) => typeof layer !== 'string')
  ) {
    throw new TemplateError(
      `删掉 ${where}，或改回创建时写入的样子：它要有 name（字符串）和 layers（字符串数组）。`,
    )
  }
  const provenance: TemplateProvenance = { name: recorded.name, layers: recorded.layers }
  for (const key of ['source', 'ref', 'commit'] as const) {
    const value = recorded[key]
    if (value === undefined) continue
    if (typeof value !== 'string') {
      throw new TemplateError(`把 ${where}.${key} 改成字符串，或删掉它。`)
    }
    provenance[key] = value
  }
  return provenance
}
