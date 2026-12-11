/**
 * Vite 只对 tsconfig 的 `include` / `files` 覆盖到的文件应用 `paths`。`"src"`、`"src/**\/*"`
 * 这类不写扩展名的模式只匹配 TypeScript 文件，不包括 `.vue`；漏写时 `.vue` 里的 `@/` 导入
 * 在开发、测试、构建时都解析不到，而 vue-tsc 的类型检查照常通过，很难查。
 *
 * 不自己实现 include 的匹配规则，而是让 Vite 实际解析一次：用同一个别名，分别从同目录下
 * （不存在的）`.ts` 和 `.vue` 文件导入，`.ts` 能解析而 `.vue` 不能，就是 include 漏了 `.vue`。
 * 看不出该用哪个别名试（比如 `paths` 写在被 extends 的文件里）时不检查。
 */

import path from 'node:path'
import { readdirSync } from 'node:fs'

import { toPosix } from '../../shared/files.ts'
import { tsconfigPathsEntries } from './tsconfig.ts'
import { ConventionsError } from '../../shared/errors.ts'

/** 单文件组件插件 → 它处理的扩展名 */
const SFC_PLUGINS: Record<string, string> = { 'vite:vue': '.vue' }

/** 解析导入；解析不到时返回 null / undefined */
export type ResolveImport = (source: string, importer: string) => Promise<unknown>

interface Probe {
  /** 用来试的导入，如 `@/main.ts` */
  specifier: string
  /** 别名指向的目录，假想的导入方放在这里 */
  directory: string
  tsconfigPath: string
}

function firstFile(directory: string): string | undefined {
  try {
    return readdirSync(directory, { withFileTypes: true }).find(
      (entry) => entry.isFile() && !entry.name.startsWith('.'),
    )?.name
  } catch {
    return undefined
  }
}

/** 找一个形如 `"@/*": ["./src/*"]` 的别名，拼出一个能解析到真实文件的导入 */
function findProbe(root: string): Probe | undefined {
  for (const { key, targets, tsconfigPath } of tsconfigPathsEntries(root)) {
    const prefix = key.slice(0, -1)
    if (prefix === '' || !key.endsWith('*') || prefix.includes('*')) continue
    for (const target of targets) {
      if (!target.endsWith('/*')) continue
      const directory = path.resolve(path.dirname(tsconfigPath), target.slice(0, -1))
      const file = firstFile(directory)
      if (file) return { specifier: `${prefix}${file}`, directory, tsconfigPath }
    }
  }
  return undefined
}

export async function checkSfcInclude(
  root: string,
  pluginNames: readonly string[],
  resolve: ResolveImport,
): Promise<void> {
  const extension = pluginNames.map((name) => SFC_PLUGINS[name]).find(Boolean)
  if (extension === undefined) return
  const probe = findProbe(root)
  if (!probe) return
  const importer = (extname: string): string =>
    path.join(probe.directory, `__conventions_probe__${extname}`)
  // .vue 能解析就没问题；.ts 也解析不到说明没猜对别名的含义，不下结论
  if (
    (await resolve(probe.specifier, importer(extension))) ||
    !(await resolve(probe.specifier, importer('.ts')))
  )
    return

  const tsconfigDirectory = path.dirname(probe.tsconfigPath)
  const relative = toPosix(path.relative(tsconfigDirectory, probe.directory))
  const pattern = relative === '' ? `**/*${extension}` : `${relative}/**/*${extension}`
  const tsconfigName = toPosix(path.relative(root, probe.tsconfigPath))
  throw new ConventionsError(
    `${extension} 文件里的路径别名解析不到：在 ${tsconfigName} 的 include 里加上 "${pattern}"`,
    [
      `Vite 只对 tsconfig 的 include / files 覆盖到的文件应用 paths；"src"、"src/**/*" 这类不写扩展名的模式只匹配 .ts / .tsx 等 TypeScript 文件，不包括 ${extension}。`,
      `类型检查（vue-tsc）不受影响，所以这个问题只在开发、测试、构建时出现。`,
    ],
  )
}
