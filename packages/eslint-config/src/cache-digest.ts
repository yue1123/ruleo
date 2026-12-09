/**
 * 让 ESLint 的缓存认得「要读其他文件」的规则。
 *
 * ESLint 的缓存按「被检查文件的内容 + 对它生效的配置」判断上次的结果能不能复用。有的规则还要读别的文件：
 * `ruleo/router-view-in-parent-route` 看页面目录里有没有同名的子页面目录，Tailwind 的规则按 CSS 入口和它引入的文件判断类名。
 * 这些文件变了、被检查的文件没变时，缓存会继续给出旧结果（新建子页面后父路由仍然不报错）。
 *
 * 所以把这些文件算成摘要写进对应配置的 `settings`：它们一变，配置的 hash 跟着变，这些文件的缓存就失效了。
 */

import path from 'node:path'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'

/** 约定式路由的页面目录（相对 tsconfigRootDir），与 globs.ts 的 GLOB_VUE_PAGES 对应 */
const PAGE_DIRECTORIES = ['src/pages', 'src/views']

function digestOf(parts: string[]): string {
  return createHash('sha256').update(parts.join('\n')).digest('hex').slice(0, 16)
}

/** 页面目录的结构（所有文件和目录的路径）：规则只看有没有同名目录、目录里有没有页面，不看文件内容 */
export function pagesDigest(tsconfigRootDir: string): string {
  const entries = PAGE_DIRECTORIES.flatMap((directory) => {
    const absolute = path.join(tsconfigRootDir, directory)
    if (!existsSync(absolute)) return []
    return readdirSync(absolute, { recursive: true, encoding: 'utf8' }).map((entry) =>
      path.join(directory, entry),
    )
  })
  return digestOf(entries.toSorted((a, b) => a.localeCompare(b, 'en')))
}

/** CSS 里用相对路径引入的文件：`@import './x.css'`、`@reference "../y.css"`（包名形式的跟着依赖版本变，不用管） */
const RELATIVE_IMPORT = /@(?:import|reference)\s+(?:url\(\s*)?["'](?<file>\.{1,2}\/[^"']+)["']/g

/** Tailwind 的 CSS 入口和它（逐层）用相对路径引入的文件的内容，包括 @ruleo/vite-config 生成的多语言图片 CSS */
export function stylesheetDigest(entryPoint: string): string {
  const parts: string[] = []
  const visited = new Set<string>()
  const base = path.dirname(entryPoint)
  const visit = (file: string): void => {
    if (visited.has(file)) return
    visited.add(file)
    const content = existsSync(file) ? readFileSync(file, 'utf8') : '<missing>'
    parts.push(path.relative(base, file), content)
    for (const match of content.matchAll(RELATIVE_IMPORT)) {
      visit(path.resolve(path.dirname(file), match.groups?.file ?? ''))
    }
  }
  visit(entryPoint)
  return digestOf(parts)
}
