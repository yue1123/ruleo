/**
 * 名字和路径的写法。名字（`users/[id]`）、generators.json 里的模板目录、渲染出的输出路径都是相对路径，
 * 用同一套规则：拼到基准目录后面一定还在基准目录里，不会写到别处。
 */

import type { Generator } from './types.ts'

/** 相对路径（用 / 分隔）哪里写得不对，接在路径后面念：「x 里不能有 \」；没问题时是 undefined */
export function pathProblem(text: string): string | undefined {
  if (text === '') return '是空的'
  if (text.includes('\\')) return String.raw`里不能有 \，路径用 / 分隔`
  if (text.startsWith('/') || /^[A-Za-z]:/u.test(text)) return '不能是绝对路径'
  // 换行、制表符这些会弄坏 --patch 输出的文件头
  if ([...text].some((character) => (character.codePointAt(0) ?? 0) < 0x20))
    return '里不能有控制字符'
  const segments = text.split('/')
  if (segments.includes('')) return '里不能有空的段（连着写的 /，或以 / 结尾）'
  if (segments.some((segment) => segment === '.' || segment === '..')) {
    return '里不能有 . 或 .. 这样的段'
  }
  return undefined
}

/**
 * 名字哪里写得不对，依次查：相对路径的写法 → 模板仓库的 pattern → 项目的规则（都对整个名字匹配）；
 * 没问题时是 undefined
 */
export function nameProblem(
  { generator, name: spec }: Pick<Generator, 'generator' | 'name'>,
  name: string,
): string | undefined {
  const problem = pathProblem(name)
  if (problem !== undefined) return problem
  if (spec.pattern !== undefined && !wholeMatch(spec.pattern).test(name)) {
    return `不符合写法 ${spec.pattern}`
  }
  const { project } = spec
  if (project !== undefined && !wholeMatch(project.pattern).test(name)) {
    return `不符合项目的规则（${project.description}，${project.pattern}，写在 ruleo.config.ts 的 generate.names.${generator}）`
  }
  return undefined
}

/**
 * 检查 pattern 合不合法，不合法时抛 SyntaxError。单独编译：括号不配对的 `a)|(?:b` 套进 wholeMatch 的写法里
 * 反而合法，意思却变成「以 a 开头，或以 b 结尾」
 */
export function compilePattern(pattern: string): RegExp {
  return new RegExp(pattern, 'u')
}

/** pattern 对整个名字匹配：写了 ^ $ 也不影响 */
function wholeMatch(pattern: string): RegExp {
  return new RegExp(`^(?:${pattern})$`, 'u')
}
