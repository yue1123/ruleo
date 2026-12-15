/**
 * ruleo.config.ts 的 generate.names：项目给生成器的名字加的规则，在列表和生成之前合进生成器的声明。
 * 叠加在模板仓库的规则上，名字两边都要符合（项目只能收紧）；之后的代码只认合并好的 `NameSpec`。
 *
 * 形状内核已经校验过；这里查的是它和模板仓库对不上的地方：写了没有的生成器（规则会悄悄不生效）、
 * 例子不符合规则（agent 照着例子写会被拒绝）。
 */

import type { Manifest } from './manifest.ts'
import type { NameRule } from '../../index.ts'
import type { NameSpec, Generator } from './types.ts'

import { nameProblem } from './names.ts'
import { generateError } from './errors.ts'

/** 没写 names 时原样返回 */
export function withProjectNames(
  manifest: Manifest,
  rules: Readonly<Record<string, NameRule>> | undefined,
): Manifest {
  if (rules === undefined) return manifest
  // Map 而不是对象：生成器名是 constructor 这样的写法时不会找到原型上的东西
  const byGenerator = new Map(Object.entries(rules))
  const known = manifest.generators.map((generator) => generator.generator)
  const unknown = Object.keys(rules).find((key) => !known.includes(key))
  if (unknown !== undefined) {
    throw generateError(
      'CONFIG_INVALID',
      `把 ruleo.config.ts 的 generate.names.${unknown} 换成 ${known.join('、')} 中的一个：模板仓库里没有这个生成器。`,
    )
  }
  return {
    generators: manifest.generators.map((generator) => {
      const rule = byGenerator.get(generator.generator)
      return rule === undefined ? generator : withRule(generator, rule)
    }),
  }
}

/** 项目写了 example 时用它（要符合全部规则），没写时模板的例子要符合项目的规则 */
function withRule(generator: Generator, rule: NameRule): Generator {
  const name: NameSpec = {
    ...generator.name,
    example: rule.example ?? generator.name.example,
    project: { pattern: rule.pattern, description: rule.description },
  }
  const merged = { ...generator, name }
  const problem = nameProblem(merged, name.example)
  if (problem === undefined) return merged
  const where = `ruleo.config.ts 的 generate.names.${generator.generator}`
  throw generateError(
    'CONFIG_INVALID',
    rule.example === undefined
      ? `在 ${where} 里加上 example：模板给的例子 ${name.example} 不符合这条规则（${rule.description}），agent 照着例子写会报错。`
      : `改 ${where}.example：${name.example} ${problem}，照着它写的名字会被拒绝。`,
  )
}
