/**
 * 测试工具：用本包的配置真实运行 stylelint（Node API，不落盘），文件名决定走哪套语法和规则。
 */

import type { Config, Warning } from 'stylelint'

import stylelint from 'stylelint'
import { fileURLToPath } from 'node:url'

import { defineConfig } from '../src/index.ts'

const PKG_ROOT = fileURLToPath(new URL('..', import.meta.url))

/**
 * 每类文件的代表文件（不需要真实存在，只用来匹配 overrides）。
 * 新增按文件类型区分的设置时，在这里加一个代表文件
 */
export const REPRESENTATIVE_FILES = {
  css: 'src/a.css',
  scss: 'src/a.scss',
  vue: 'src/a.vue',
  html: 'src/a.html',
} as const

/**
 * 本包自己写的配置对象：`config`、它 `extends` 里的对象（写成路径的官方预设不算）和每一层的 `overrides`。
 * 检查「本包的配置里写了什么」时用，不展开官方预设
 */
export function ownConfigs(config: Config): Config[] {
  const nested = [config.extends ?? [], config.overrides ?? []]
    .flat()
    .filter((entry) => typeof entry === 'object')
  return [config, ...nested.flatMap((entry) => ownConfigs(entry))]
}

export interface LintResult {
  /** `行号 规则名`，按行号排序 */
  warnings: string[]
  /** 完整的报错，用于检查报错文字 */
  raw: Warning[]
  /** --fix 之后的代码（不修复时为原文） */
  output: string
}

/** 用 `config`（默认是 `defineConfig()`）检查一段代码，`filename` 决定语法 */
export async function lint(
  code: string,
  filename: string,
  { fix = false, config = defineConfig() }: { fix?: boolean; config?: Config } = {},
): Promise<LintResult> {
  const { results, code: output } = await stylelint.lint({
    code,
    codeFilename: `${PKG_ROOT}${filename}`,
    config,
    fix,
  })
  const [result] = results
  if (!result) throw new Error('stylelint 没有返回结果')
  const raw = [...result.warnings, ...result.parseErrors.map((error) => toWarning(error))]
  return {
    warnings: raw
      .toSorted((a, b) => a.line - b.line || a.column - b.column)
      .map((warning) => `${warning.line} ${warning.rule}`),
    raw,
    output: output ?? code,
  }
}

function toWarning(error: { line?: number; column?: number; text: string }): Warning {
  return {
    line: error.line ?? 0,
    column: error.column ?? 0,
    rule: 'parse-error',
    severity: 'error',
    text: error.text,
  }
}

/** 某个文件实际生效的规则（`resolveConfig` 合并 extends / overrides 后的结果） */
export async function resolvedRules(filename: string): Promise<Record<string, unknown>> {
  const resolved = await stylelint.resolveConfig(`${PKG_ROOT}${filename}`, {
    config: defineConfig(),
  })
  if (!resolved) throw new Error(`没有解析出 ${filename} 的配置`)
  return resolved.rules ?? {}
}
