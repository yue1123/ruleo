/**
 * Vitest 里替换 `import.meta.env.X`。Vitest 不按 define 替换 `import.meta.env.*`，而是：
 *
 * - 把这些 define 从配置里挪进 `process.env`，值都变成字符串（`false` → `"false"`，对象 → `"[object Object]"`）
 * - 把代码里的 `import.meta.env` 改写成 `Object.assign(globalThis.__vitest_worker__?.metaEnv ?? import.meta.env)`，
 *   运行时从 `process.env` 取值
 *
 * 所以在所有插件之后（代码已经是 JS）找到 `import.meta.env.X` 和改写后的 `….X`，换成解析后的字面量，和构建结果一致。
 * 只换读取，赋值、`delete` 的目标不动；只换同一行里的一段，行号不变，沿用之前的 source map。
 */

import type { ESTree, Rolldown } from 'vite'

import { Visitor, parseSync, isCSSRequest } from 'vite'

/** `import.meta.env` */
function isImportMetaEnvironment(node: ESTree.Node): boolean {
  return (
    node.type === 'MemberExpression' &&
    !node.computed &&
    node.property.type === 'Identifier' &&
    node.property.name === 'env' &&
    node.object.type === 'MetaProperty' &&
    node.object.meta.name === 'import' &&
    node.object.property.name === 'meta'
  )
}

/** Vitest 改写后的 `Object.assign(globalThis.__vitest_worker__?.metaEnv ?? import.meta.env)` */
function isVitestMetaEnvironment(node: ESTree.Node): boolean {
  if (node.type !== 'CallExpression' || node.arguments.length !== 1) return false
  const [argument] = node.arguments
  return (
    argument?.type === 'LogicalExpression' &&
    argument.operator === '??' &&
    isImportMetaEnvironment(argument.right)
  )
}

/** 代码里读取了 `defines` 中某个 `import.meta.env.X` 时，换成字面量；没有要换的返回 `undefined` */
export function replaceEnvironmentDefines(
  code: string,
  id: string,
  defines: Record<string, string>,
): Rolldown.TransformResult {
  if (isCSSRequest(id)) return undefined
  // 先按变量名粗筛，没有用到要换的变量时不解析整个模块
  const names = Object.keys(defines).map((key) => key.slice('import.meta.env.'.length))
  if (names.every((name) => !code.includes(name))) return undefined
  const { program, errors } = parseSync(id, code, { lang: 'js', sourceType: 'module' })
  if (errors.length > 0) return undefined

  const replacements: { start: number; end: number; value: string }[] = []
  /** 赋值、自增、`delete` 的目标：换成字面量会是语法错误 */
  const targets = new Set<number>()
  new Visitor({
    AssignmentExpression(node) {
      targets.add(node.left.start)
    },
    UpdateExpression(node) {
      targets.add(node.argument.start)
    },
    UnaryExpression(node) {
      if (node.operator === 'delete') targets.add(node.argument.start)
    },
    MemberExpression(node) {
      if (node.computed || node.property.type !== 'Identifier') return
      const value = defines[`import.meta.env.${node.property.name}`]
      if (value === undefined) return
      if (!isImportMetaEnvironment(node.object) && !isVitestMetaEnvironment(node.object)) return
      replacements.push({ start: node.start, end: node.end, value: `(${value})` })
    },
  }).visit(program)

  const reads = replacements
    .filter(({ start }) => !targets.has(start))
    .toSorted((a, b) => a.start - b.start)
  if (reads.length === 0) return undefined
  let result = ''
  let cursor = 0
  for (const { start, end, value } of reads) {
    result += code.slice(cursor, start) + value
    cursor = end
  }
  // eslint-disable-next-line unicorn/no-null -- Rollup 的约定：map 为 null 表示沿用之前的 source map
  return { code: result + code.slice(cursor), map: null }
}
