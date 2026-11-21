/**
 * 生成规则的类型声明 src/generated/rule-options.d.ts：使用方在 defineConfig 里手写 rules 时，
 * 规则名有补全，选项有类型检查。
 *
 * 类型来自本包实际加载的插件（各规则 meta.schema），所以升级插件或新增插件后要重新生成：
 * `pnpm --filter @ruleo/eslint-config typegen`。typegen.test.ts 会检查生成结果是否过期、能否通过类型检查。
 */
import type { Rule, ESLint } from 'eslint'

import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { format, resolveConfig } from 'prettier'
import { builtinRules } from 'eslint/use-at-your-own-risk'
import { pluginsToRulesDTS, flatConfigsToPlugins } from 'eslint-typegen/core'

import { defineConfig } from '../src/index.ts'

export const TYPEGEN_PATH = fileURLToPath(
  new URL('../src/generated/rule-options.d.ts', import.meta.url),
)

/**
 * 同时有 `properties` 和 `patternProperties` 的对象 schema，转成 TS 后索引签名的类型
 * 容不下具体属性的类型（TS2411，如 vitest/valid-title），使用方关闭 skipLibCheck 时会报错。
 * 这种对象的模式属性放宽为 `unknown`：具体属性照常有类型，模式匹配的属性不检查。
 */
function relaxPatternProperties(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map((item) => relaxPatternProperties(item))
  if (typeof schema !== 'object' || schema === null) return schema
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(schema)) result[key] = relaxPatternProperties(value)
  if ('properties' in result && 'patternProperties' in result) {
    delete result.patternProperties
    result.additionalProperties = true
  }
  return result
}

/**
 * 复制插件，去掉格式类规则并处理规则的 schema，不改动原插件对象。
 *
 * 格式类规则（`meta.type: 'layout'`）不生成类型：格式交给 Prettier，本包不启用它们。
 */
function prepareForTypegen(plugin: ESLint.Plugin): ESLint.Plugin {
  const entries = Object.entries(plugin.rules ?? {}) as [string, Rule.RuleModule][]
  const rules = entries
    .filter(([, module]) => module.meta?.type !== 'layout')
    .map(([name, module]) => {
      const schema = relaxPatternProperties(module.meta?.schema) as NonNullable<
        Rule.RuleMetaData['schema']
      >
      return [name, { ...module, meta: { ...module.meta, schema } }]
    })
  return { ...plugin, rules: Object.fromEntries(rules) as ESLint.Plugin['rules'] }
}

/** 生成 rule-options.d.ts 的内容（已用 Prettier 格式化） */
export async function generateRuleTypes(): Promise<string> {
  const configs = [
    // ESLint 核心规则不属于任何插件，用空前缀的插件把它们带上
    { plugins: { '': { rules: Object.fromEntries(builtinRules) } as ESLint.Plugin } },
    // 打开所有可选的规则集，类型才完整；oxlint 分工与类型无关
    ...defineConfig({
      tsconfigRootDir: fileURLToPath(new URL('..', import.meta.url)),
      react: true,
      vue: true,
      tailwind: {
        entryPoint: fileURLToPath(new URL('../test/fixtures/tailwind.css', import.meta.url)),
      },
      oxlint: false,
    }),
  ]
  const plugins = await flatConfigsToPlugins(configs)
  const relaxed = Object.fromEntries(
    Object.entries(plugins).map(([name, plugin]) => [name, prepareForTypegen(plugin)]),
  )
  const dts = await pluginsToRulesDTS(relaxed, {
    includeAugmentation: false,
    includeIgnoreComments: false,
  })
  const header = '// 由 scripts/typegen.ts 生成，不要手改\n'
  const prettierConfig = await resolveConfig(TYPEGEN_PATH)
  return format(header + dts, { ...prettierConfig, filepath: TYPEGEN_PATH })
}

if (import.meta.main) {
  // eslint-plugin-vue 的 vue/key-spacing、vue/quote-props 等规则会去找 @stylistic/eslint-plugin，
  // 找到就包装它的规则（选项结构不同）。pnpm 的 bin 包装脚本（如 vitest）会把 node_modules/.pnpm/node_modules
  // 加进 NODE_PATH，让它能找到间接依赖的 @stylistic，生成结果就随运行方式变化。所以只在没有 NODE_PATH 时生成。
  if (process.env.NODE_PATH) {
    throw new Error(
      'scripts/typegen.ts 需要在没有 NODE_PATH 的环境下运行（否则生成结果不稳定），用 pnpm typegen',
    )
  }
  const content = await generateRuleTypes()
  // --stdout：只输出不写入，供 typegen.test.ts 检查文件是否过期
  if (process.argv.includes('--stdout')) process.stdout.write(content)
  else writeFileSync(TYPEGEN_PATH, content)
}
