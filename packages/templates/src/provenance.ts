/**
 * 生成的项目记下自己从哪个模板来：根目录 `ruleo.config.ts` 的 `template`。
 *
 * `ruleo generate`（没写 --source 时从同一个模板仓库拉生成器）和 `ruleo upgrade-template`（从记下的提交合并到新的模板）都读它。文件由工具生成，之后归项目：
 * 升级时和别的模板文件一样三方合并，只改动 `template` 这一段。
 */

import path from 'node:path'

import type { Template } from './manifest.ts'
import type { SourceOrigin } from './source.ts'

import { TemplateError } from './errors.ts'

/** ruleo 的配置文件，在项目根目录 */
export const PROJECT_CONFIG_FILE = 'ruleo.config.ts'

export interface TemplateProvenance extends SourceOrigin {
  /** 模板名 */
  name: string
}

export function provenanceOf(template: Template, origin: SourceOrigin = {}): TemplateProvenance {
  return { name: template.name, ...origin }
}

/** 单引号的字符串字面量，和 Prettier 的 singleQuote 一致 */
function literal(value: string): string {
  return `'${value.replaceAll('\\', '\\\\').replaceAll("'", String.raw`\'`)}'`
}

/** 只在这台机器上有效的地址：本机的路径、file:// */
function isOnMachine(source: string): boolean {
  return path.isAbsolute(source) || /^file:/iu.test(source)
}

/** `template: { … },` 这一段，缩进两格 */
function templateSection(provenance: TemplateProvenance): string {
  const { source } = provenance
  const { name, ref, commit } = provenance
  const fields = Object.entries({ name, source, ref, commit })
    .filter((field): field is [string, string] => field[1] !== undefined)
    .map(([key, value]) => `    ${key}: ${literal(value)},`)
  return [
    '  // 项目来自哪个模板：ruleo generate 从这里拉生成器，ruleo upgrade-template 升级后更新它',
    ...(source !== undefined && isOnMachine(source)
      ? ['  // source 是本机的目录，只在这台机器上有效：给别人用之前换成模板仓库的 git 地址']
      : []),
    '  template: {',
    ...fields,
    '  },',
  ].join('\n')
}

const CONFIG_START = /export default (?:defineConfig\()?\{/u

/**
 * 项目的 `ruleo.config.ts`。模板自己带了一份（`existing`）时把来源加在最前面；没带时新写一份：
 * 项目装了 `@ruleo/cli` 用 `defineConfig`（有类型），没装就是普通对象，只装了全局 ruleo 也能读
 */
export function projectConfig(
  provenance: TemplateProvenance,
  { existing, hasCli }: { existing?: string | undefined; hasCli: boolean },
): string {
  const section = templateSection(provenance)
  if (existing === undefined) {
    return hasCli
      ? `import { defineConfig } from '@ruleo/cli'\n\nexport default defineConfig({\n${section}\n})\n`
      : `export default {\n${section}\n}\n`
  }
  const start = CONFIG_START.exec(existing)
  if (start === null) {
    throw new TemplateError(
      `在模板仓库里把 ${PROJECT_CONFIG_FILE} 写成 export default defineConfig({ … })：创建项目时要往里加上模板来源。`,
    )
  }
  const end = start.index + start[0].length
  const rest = existing.slice(end)
  return `${existing.slice(0, end)}\n${section}\n${rest.replace(/^[ \t]*\n/u, '')}`
}
