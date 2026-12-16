/** 名字写错时找一个最像的，拼进报错：内核和插件用同一套标准 */

/** 编辑距离，相邻两个字母写反算一步（`tga` → `tag`）。名字都很短，直接算整张表 */
function distance(from: string, to: string): number {
  const source = [...from]
  const target = [...to]
  let beforePrevious: number[] = []
  let previous = Array.from({ length: target.length + 1 }, (_, index) => index)
  for (const [row, character] of source.entries()) {
    const current = [row + 1]
    for (const [column, other] of target.entries()) {
      const substitution = (previous[column] ?? 0) + (character === other ? 0 : 1)
      const insertion = (current[column] ?? 0) + 1
      const deletion = (previous[column + 1] ?? 0) + 1
      const isSwapped = character === target[column - 1] && other === source[row - 1]
      const transposition = isSwapped ? (beforePrevious[column - 1] ?? 0) + 1 : Infinity
      current.push(Math.min(substitution, insertion, deletion, transposition))
    }
    beforePrevious = previous
    previous = current
  }
  return previous.at(-1) ?? 0
}

/** 最像的一个；差得太远（超过长度的三分之一）时不猜。只写了开头时，唯一以它开头的也算 */
export function closest(input: string, candidates: Iterable<string>): string | undefined {
  const names = [...new Set(candidates)]
  let best: { name: string; score: number } | undefined
  for (const name of names) {
    const score = distance(input, name)
    const limit = Math.max(1, Math.floor(Math.max(input.length, name.length) / 3))
    if (score <= limit && (best === undefined || score < best.score)) best = { name, score }
  }
  if (best !== undefined) return best.name
  const prefixed = names.filter((name) => input.length >= 2 && name.startsWith(input))
  return prefixed.length === 1 ? prefixed[0] : undefined
}

/** 拼进报错里的那半句，没有相近的名字时是空字符串 */
export function suggestion(
  input: string,
  candidates: Iterable<string>,
  format: (name: string) => string = (name) => name,
): string {
  const name = closest(input, candidates)
  return name === undefined ? '' : `，你是不是想写 ${format(name)}`
}
