/**
 * ESLint 的缓存看不到的两种变化：规则读到的其他文件变了，规则自己的实现变了。
 *
 * ESLint 的缓存按「被检查文件的内容 + 对它生效的配置」判断上次的结果能不能复用。有的规则还要读别的文件：
 * `ruleo/router-view-in-parent-route` 看页面目录里有没有同名的子页面目录，`ruleo/component-directory` 看组件目录里有没有 `index.vue`，Tailwind 的规则按 CSS 入口和它引入的文件判断类名。
 * 这些文件变了、被检查的文件没变时，缓存会继续给出旧结果（新建子页面后父路由仍然不报错）。
 *
 * 所以把这些文件算成摘要写进对应配置的 `settings`：它们一变，配置的 hash 跟着变，这些文件的缓存就失效了。
 *
 * 规则自己的实现也一样：只改了判断逻辑或报错文字，配置没变，缓存照样给旧结果。ESLint 把插件和 processor 的
 * `meta.version` 算进配置的 hash，所以本包的插件和 processor 都用本包代码的摘要（PACKAGE_DIGEST）当版本号。
 */

import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { existsSync, readdirSync, readFileSync } from 'node:fs'

/** 约定式路由的页面目录（相对 tsconfigRootDir），与 globs.ts 的 GLOB_VUE_PAGES 对应 */
const PAGE_DIRECTORIES = ['src/pages', 'src/views']

/** 组件所在的源码目录（相对 tsconfigRootDir），与 globs.ts 的 GLOB_VUE_COMPONENTS 对应 */
const SOURCE_DIRECTORY = 'src'

function digestOf(parts: string[]): string {
  return createHash('sha256').update(parts.join('\n')).digest('hex').slice(0, 16)
}

/** 目录下所有代码文件的路径和内容；类型声明不算（不影响运行结果，生成的规则类型有两万多行） */
export function sourceDigest(directory: string): string {
  const files = readdirSync(directory, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.[cm]?[jt]s$/.test(file) && !/\.d\.[cm]?ts$/.test(file))
    .toSorted((a, b) => a.localeCompare(b, 'en'))
  return digestOf(files.flatMap((file) => [file, readFileSync(path.join(directory, file), 'utf8')]))
}

/**
 * 本包代码的摘要：仓库里是 `src/`，发布后是打包出来的 `dist/`（这个文件在两处都位于第一层）。
 * 本包自己的插件（rules/index.ts、包了一层的 better-tailwindcss）和 processor（oxlint.ts）拿它当 `meta.version`
 */
export const PACKAGE_DIGEST = sourceDigest(fileURLToPath(new URL('.', import.meta.url)))

/** 页面目录的结构（所有文件和目录的路径）：规则只看有没有同名目录、目录里有没有页面，不看文件内容 */
export function pagesDigest(tsconfigRootDir: string): string {
  return structureDigest(
    PAGE_DIRECTORIES.flatMap((directory) => listEntries(tsconfigRootDir, directory)),
  )
}

/** 所有组件目录的结构：规则只看有没有 `index.vue`，不看文件内容 */
export function componentsDigest(tsconfigRootDir: string): string {
  return structureDigest(
    listEntries(tsconfigRootDir, SOURCE_DIRECTORY).filter((entry) =>
      entry.split(path.sep).includes('components'),
    ),
  )
}

/** 目录下所有文件和目录的路径（相对 `root`），目录不存在时是空的 */
function listEntries(root: string, directory: string): string[] {
  const absolute = path.join(root, directory)
  if (!existsSync(absolute)) return []
  return readdirSync(absolute, { recursive: true, encoding: 'utf8' }).map((entry) =>
    path.join(directory, entry),
  )
}

function structureDigest(entries: string[]): string {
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
