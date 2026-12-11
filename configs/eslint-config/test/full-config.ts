/**
 * 打开所有可选规则集的完整配置：测试、规则类型生成（scripts/typegen.ts）和 `lint:inspect:all` 共用。
 * 只依赖 src/，脚本引用它时不会顺带加载整套测试工具（helpers.ts）。
 */

import path from 'node:path'
import { fileURLToPath } from 'node:url'

import type { Config } from '../src/index.ts'

import { defineConfig } from '../src/index.ts'

export const PKG_ROOT = fileURLToPath(new URL('..', import.meta.url))
export const FIXTURES_DIR = path.join(PKG_ROOT, 'test/fixtures')

/** 打开所有可选的规则集（框架开关、tailwind、TanStack Query），各处造完整配置都用它，新增开关只改这里 */
export const ALL_FEATURES = {
  react: true,
  vue: true,
  // 样例项目的 Tailwind CSS 入口：引入 tailwindcss、@ruleo/tailwind-utilities（热区 hit-*）和多语言图片的生成样例（bg-i18n-banner）
  tailwind: { entryPoint: path.join(FIXTURES_DIR, 'tailwind.css') },
  tanstackQuery: true,
} as const

/** 完整规则集：所有开关都打开，不与 oxlint 分工 */
export function fullConfig(): Config[] {
  return defineConfig({ tsconfigRootDir: PKG_ROOT, ...ALL_FEATURES, oxlint: false })
}
