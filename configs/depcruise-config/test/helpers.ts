/**
 * 测试用的临时项目：写入文件、生成配置、真实运行 depcruise，返回违规列表。
 */

import type { ICruiseResult } from 'dependency-cruiser'

import path from 'node:path'
import { tmpdir } from 'node:os'
import { afterAll } from 'vitest'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { rmSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'

import type { Framework, DefineConfigOptions } from '../src/index.ts'

import { defineConfig } from '../src/index.ts'

const PKG_ROOT = fileURLToPath(new URL('..', import.meta.url))
const DEPCRUISE = path.join(PKG_ROOT, 'node_modules/.bin/depcruise')

const temporaryDirectories: string[] = []

afterAll(() => {
  for (const directory of temporaryDirectories) rmSync(directory, { recursive: true, force: true })
})

/** 一个值引用的模块：`import { value } from '<specifier>'` */
export function importValue(specifier: string): string {
  return `import { value } from '${specifier}'\n\nexport const copy = value\n`
}

/** 只引用类型：`import type { Value } from '<specifier>'` */
export function importType(specifier: string): string {
  return `import type { Value } from '${specifier}'\n\nexport type Copy = Value\n`
}

/** 被引用的模块：同时导出值和类型 */
export const MODULE = 'export const value = 1\nexport type Value = number\n'

/**
 * 临时项目里的 package.json 和 node_modules 下的假包：`installed` 都会装上，
 * 其中 `dependencies` / `devDependencies` 写进 package.json，其余的是装了但没声明的包
 */
export function packages({
  dependencies = [],
  devDependencies = [],
  installed = [],
}: {
  dependencies?: string[]
  devDependencies?: string[]
  installed?: string[]
}): Record<string, string> {
  const toVersions = (names: string[]) => Object.fromEntries(names.map((name) => [name, '1.0.0']))
  const files: Record<string, string> = {
    'package.json': JSON.stringify({
      name: 'consumer',
      dependencies: toVersions(dependencies),
      devDependencies: toVersions(devDependencies),
    }),
  }
  for (const name of [...dependencies, ...devDependencies, ...installed]) {
    Object.assign(files, fakePackage('node_modules', name))
  }
  return files
}

/** 装在 `directory`（某个 node_modules）下的假包：值和类型各导出一个 */
function fakePackage(directory: string, name: string): Record<string, string> {
  return {
    [`${directory}/${name}/package.json`]: JSON.stringify({ name, main: 'index.js' }),
    [`${directory}/${name}/index.js`]: 'module.exports = {}\n',
    [`${directory}/${name}/index.d.ts`]:
      'export declare const value: number\nexport type Value = number\n',
  }
}

/**
 * 请求层做成本地 workspace 包（packages/http，包名 @local/http，依赖 ky）的临时项目：
 * pnpm 把 workspace 包装成 node_modules 下指向包目录的符号链接，depcruise 解析到包的真实路径 packages/http/src/index.ts
 */
const HTTP_PACKAGE: Record<string, string> = {
  ...packages({ dependencies: ['ky'] }),
  'packages/http/package.json': JSON.stringify({
    name: '@local/http',
    exports: { '.': './src/index.ts' },
    dependencies: { ky: '1.0.0' },
  }),
  'packages/http/src/index.ts': `import ky from 'ky'\n\n${MODULE}export const client = ky\n`,
  ...fakePackage('packages/http/node_modules', 'ky'),
}

/**
 * 在有请求包的临时项目里运行 depcruise，默认写了 `httpPackage: 'packages/http'`（要测没写的情况，传 `httpPackage: undefined`）
 */
export function cruiseWithHttpPackage(
  files: Record<string, string>,
  options: Partial<DefineConfigOptions<Framework, string>> = {},
): string[] {
  return cruise(
    { ...HTTP_PACKAGE, ...files },
    { httpPackage: 'packages/http', ...options },
    { 'node_modules/@local/http': 'packages/http' },
  )
}

/** `.vue` 单文件组件，`script` 是 `<script setup lang="ts">` 的内容 */
export function vueComponent(script: string): string {
  return `<script setup lang="ts">\n${script}</script>\n\n<template>\n  <div />\n</template>\n`
}

/**
 * 在临时目录写入文件（键是相对路径），运行 depcruise，
 * 返回排好序的违规 `from -> to (规则名)`。
 * `links` 是要建的目录符号链接（键是链接的位置，值是指向的目录，都相对临时目录），如 pnpm 装的 workspace 包
 */
export function cruise(
  files: Record<string, string>,
  // 自定义规则名放宽成 string：测试里会用 forbidden 追加或替换规则
  options: Partial<DefineConfigOptions<Framework, string>> = {},
  links: Record<string, string> = {},
): string[] {
  const directory = mkdtempSync(path.join(tmpdir(), 'depcruise-config-'))
  temporaryDirectories.push(directory)
  const sourceDirectory = options.sourceDirectory ?? 'src'
  const config = defineConfig({ framework: 'vue', ...options })
  const allFiles: Record<string, string> = {
    // 根目录的 env.d.ts 保证 tsconfig 总有输入：只有 .vue 没有 .ts 时 TypeScript 会报 TS18003，depcruise 随之退出
    'env.d.ts': 'export {}\n',
    'tsconfig.json': JSON.stringify({
      compilerOptions: { paths: { '@/*': [`./${sourceDirectory}/*`] } },
      include: ['env.d.ts', `${sourceDirectory}/**/*`],
    }),
    '.dependency-cruiser.json': JSON.stringify(config),
    ...files,
  }
  for (const [file, content] of Object.entries(allFiles)) {
    mkdirSync(path.dirname(path.join(directory, file)), { recursive: true })
    writeFileSync(path.join(directory, file), content)
  }
  for (const [link, target] of Object.entries(links)) {
    const location = path.join(directory, link)
    mkdirSync(path.dirname(location), { recursive: true })
    symlinkSync(
      path.relative(path.dirname(location), path.join(directory, target)),
      location,
      'dir',
    )
  }
  const result = spawnSync(
    DEPCRUISE,
    [sourceDirectory, '--config', '.dependency-cruiser.json', '--output-type', 'json'],
    { cwd: directory, encoding: 'utf8' },
  )
  let parsed: ICruiseResult
  try {
    parsed = JSON.parse(result.stdout) as ICruiseResult
  } catch {
    throw new Error(`depcruise 没有输出结果：\n${result.stdout}${result.stderr}`)
  }
  const { summary } = parsed
  return summary.violations
    .map(({ from, to, rule }) => `${from} -> ${to} (${rule.name})`)
    .toSorted((a, b) => a.localeCompare(b))
}
