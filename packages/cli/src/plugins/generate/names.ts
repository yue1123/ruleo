/**
 * 名字和路径的写法。名字（`users/[id]`）、generators.json 里的模板目录、渲染出的输出路径都是相对路径，
 * 用同一套规则：拼到基准目录后面一定还在基准目录里，不会写到别处。
 */

import type { NameSpec } from './types.ts'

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

/** 名字哪里写得不对：先按相对路径查，再对整个名字匹配 pattern；没问题时是 undefined */
export function nameProblem(spec: NameSpec, name: string): string | undefined {
  const problem = pathProblem(name)
  if (problem !== undefined) return problem
  if (spec.pattern !== undefined && !wholeMatch(spec.pattern).test(name)) {
    return `不符合写法 ${spec.pattern}`
  }
  return undefined
}

/** pattern 对整个名字匹配：写了 ^ $ 也不影响。写错时 new RegExp 抛 SyntaxError */
export function wholeMatch(pattern: string): RegExp {
  return new RegExp(`^(?:${pattern})$`, 'u')
}
