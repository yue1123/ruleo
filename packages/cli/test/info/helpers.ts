/**
 * info 的用例共用：建一个装了 @ruleo/depcruise-config 的临时项目。
 * 链接的是本仓库里的那个包（本包的 devDependency），和使用方装了它一样：
 * 项目的 .dependency-cruiser.ts 和 CLI 都从项目的 node_modules 里找到它。
 */

import path from 'node:path'
import { createRequire } from 'node:module'
import { mkdirSync, existsSync, symlinkSync } from 'node:fs'

import { project, PACKAGE_ROOT } from '../helpers.ts'

const require = createRequire(path.join(PACKAGE_ROOT, 'package.json'))

/** 本仓库里 @ruleo/depcruise-config 的根目录：从入口往上找到 package.json（它的 exports 没有开放 package.json） */
export function sharedPackageDirectory(): string {
  let directory = path.dirname(require.resolve('@ruleo/depcruise-config'))
  while (!existsSync(path.join(directory, 'package.json'))) directory = path.dirname(directory)
  return directory
}

/** `.dependency-cruiser.ts` 的内容：`options` 是传给 defineConfig 的对象（源码） */
export function depcruiseConfig(options: string): string {
  return `import { defineConfig } from '@ruleo/depcruise-config'\n\nexport default defineConfig(${options})\n`
}

/** 空的源码文件：只为把目录建出来 */
export const EMPTY = 'export {}\n'

/**
 * 建临时项目（`files` 的键是相对路径），并在 `installIn` 的每个目录下装上 @ruleo/depcruise-config。
 * 返回项目根目录的真实路径
 */
export function projectWithDepcruise(files: Record<string, string>, installIn = ['.']): string {
  const root = project(files)
  for (const directory of installIn) {
    const scope = path.join(root, directory, 'node_modules/@ruleo')
    mkdirSync(scope, { recursive: true })
    symlinkSync(sharedPackageDirectory(), path.join(scope, 'depcruise-config'))
  }
  return root
}

/** 装在临时项目里的假 @ruleo/depcruise-config：`source` 是入口的源码 */
export function fakeSharedPackage(source: string): Record<string, string> {
  const directory = 'node_modules/@ruleo/depcruise-config'
  return {
    [`${directory}/package.json`]: JSON.stringify({
      name: '@ruleo/depcruise-config',
      type: 'module',
      exports: './index.js',
    }),
    [`${directory}/index.js`]: source,
  }
}

/** 终端里占几格：汉字和全角标点两格。和实现分开写的一份，用例拿它量输出的宽度 */
export function displayWidth(line: string): number {
  let width = 0
  for (const character of line) {
    width += /[\u{2E80}-\u{9FFF}\u{F900}-\u{FAFF}\u{FF00}-\u{FF60}\u{FFE0}-\u{FFE6}]/u.test(
      character,
    )
      ? 2
      : 1
  }
  return width
}
