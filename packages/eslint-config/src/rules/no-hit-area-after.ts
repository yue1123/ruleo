/**
 * `ruleo/no-hit-area-after`：同一个元素上不能同时写热区（`hit-*`，来自 @ruleo/tailwind-config）和 `after:` 开头的类。
 *
 * 热区用元素的 `::after` 实现，`after:` 的样式写的也是同一个伪元素，两边的 `position`、`inset`、`content`
 * 互相覆盖，谁生效取决于 Tailwind 生成规则的顺序，结果不是热区失效就是 after: 的内容错位。
 * Tailwind 和 better-tailwindcss 的 no-conflicting-classes 都发现不了（实测），所以单独写一条。
 *
 * 检查的范围：一个元素上写死在代码里的类名字符串。
 * - JSX：`className` / `class` 属性，值里所有的字符串（包括 `cn(...)`、`clsx(...)` 的参数、对象的键、模板字符串的静态部分）
 * - Vue 模板：静态的 `class` 和 `:class` / `v-bind:class` 合在一起看
 * 条件分支里的类也算在同一个元素上，宁可多报：两个分支一个写热区、一个写 after: 的情况很少见。
 */

import type { Rule } from 'eslint'

import { splitVariants, isHitAreaClass } from './class-names.ts'

/** 带 after 的 variant：`after:`，以及任意 variant 写法 `[&::after]:` */
const AFTER_VARIANT = /^after$|::?after\b/

/** 热区工具类：`hit-2`、`hit-x-[10px]`、`md:hit-y-1.5`；`debug-hit`、项目自己的 `hit-count` 不是 */
export function isHitArea(className: string): boolean {
  return isHitAreaClass(className)
}

export function hasAfterVariant(className: string): boolean {
  return splitVariants(className)
    .slice(0, -1)
    .some((variant) => AFTER_VARIANT.test(variant))
}

interface AnyNode {
  type: string
  range?: [number, number]
  [key: string]: unknown
}

function isNode(value: unknown): value is AnyNode {
  return typeof value === 'object' && value !== null && typeof (value as AnyNode).type === 'string'
}

/** 只是包了一层、里面的表达式就是值本身的节点：类型断言、非空断言、可选链、模板和 JSX 的 `{}` */
const unwrap = (node: AnyNode): unknown[] => [node.expression]

/** 每种节点里，哪些子节点处在「类名位置」 */
const CLASS_POSITIONS: Record<string, (node: AnyNode) => unknown[]> = {
  // 字符串、模板字符串的静态部分本身就是类名，`${}` 里的表达式继续往下找
  TemplateLiteral: (node) => [...(node.quasis as AnyNode[]), ...(node.expressions as AnyNode[])],
  // `a ? 'x' : 'y'` 的两个分支
  ConditionalExpression: (node) => [node.consequent, node.alternate],
  // `cond && 'x'` 只看右边，`a || 'x'` / `a ?? 'x'` 两边都看
  LogicalExpression: (node) => (node.operator === '&&' ? [node.right] : [node.left, node.right]),
  // `'a ' + 'b'` 拼接的两边；`===` 等比较的操作数不是类名
  BinaryExpression: (node) => (node.operator === '+' ? [node.left, node.right] : []),
  // `cn(...)` / `clsx(...)` 等调用的参数
  CallExpression: (node) => node.arguments as AnyNode[],
  ArrayExpression: (node) => node.elements as (AnyNode | null)[],
  // 对象写法 `{ 'after:x': active }` 只看键，值是条件
  ObjectExpression: (node) =>
    (node.properties as AnyNode[]).map((property) =>
      property.type === 'SpreadElement'
        ? property
        : property.computed === true
          ? undefined
          : property.key,
    ),
  SpreadElement: (node) => [node.argument],
  ChainExpression: unwrap,
  TSAsExpression: unwrap,
  TSNonNullExpression: unwrap,
  TSSatisfiesExpression: unwrap,
  VExpressionContainer: unwrap,
  JSXExpressionContainer: unwrap,
}

/**
 * 收集写在「类名位置」上的字符串节点，也就是会真的成为元素类名的字符串（位置见 CLASS_POSITIONS）。
 * 比较的操作数（`mode === 'after:x'`）、对象的值、变量都不算：它们不是类名
 */
function collectStringNodes(node: unknown, out: AnyNode[]): AnyNode[] {
  if (!isNode(node)) return out
  if (
    (node.type === 'Literal' && typeof node.value === 'string') ||
    node.type === 'TemplateElement'
  ) {
    out.push(node)
    return out
  }
  const children = CLASS_POSITIONS[node.type]?.(node) ?? []
  for (const child of children) collectStringNodes(child, out)
  return out
}

/** 源码里的一个类名，以及它在整个文件里的位置（只标记这一个类名，而不是整个属性） */
interface ClassToken {
  name: string
  start: number
  end: number
}

/** 把字符串节点拆成类名，算出每个类名在源码里的位置 */
function tokensOf(node: AnyNode, text: string): ClassToken[] {
  const [rangeStart, rangeEnd] = node.range ?? [0, 0]
  const content =
    node.type === 'TemplateElement' ? (node.value as { raw: string }).raw : (node.value as string)
  // 内容通常紧跟在开头的引号（模板字符串是 ` 或 }）后面；没有引号的 Vue 属性值从节点开头算
  let start = rangeStart + 1
  if (text.slice(start, start + content.length) !== content)
    start = text.indexOf(content, rangeStart)
  // 有转义字符时内容和原文对不上：退回到标记整个字符串，不漏报
  const isLocated = start !== -1 && start + content.length <= rangeEnd
  return Array.from(content.matchAll(/\S+/g), (match) => ({
    name: match[0],
    start: isLocated ? start + match.index : rangeStart,
    end: isLocated ? start + match.index + match[0].length : rangeEnd,
  }))
}

interface Conflict {
  hit: ClassToken
  afters: ClassToken[]
}

function findConflict(tokens: ClassToken[]): Conflict | undefined {
  const hit = tokens.find((token) => isHitArea(token.name))
  const afters = tokens.filter((token) => hasAfterVariant(token.name))
  return hit && afters.length > 0 ? { hit, afters } : undefined
}

/** vue-eslint-parser 提供的模板遍历入口；不是 .vue 文件时没有 */
interface VueParserServices {
  defineTemplateBodyVisitor?: (
    templateVisitor: Record<string, (node: AnyNode) => void>,
    scriptVisitor?: Rule.RuleListener,
  ) => Rule.RuleListener
}

/** Vue 模板里 class 属性的字符串节点：静态的 `class="..."` 或 `:class` / `v-bind:class` 里的字符串 */
function vueClassStringNodes(attribute: AnyNode): AnyNode[] | undefined {
  const key = attribute.key as AnyNode
  if (attribute.directive !== true) {
    if ((key.name as string) !== 'class') return undefined
    const value = attribute.value as AnyNode | null
    return value ? [value] : []
  }
  const directiveName = (key.name as AnyNode).name
  const argument = key.argument as AnyNode | null
  if (directiveName !== 'bind' || argument?.type !== 'VIdentifier' || argument.name !== 'class') {
    return undefined
  }
  return collectStringNodes((attribute.value as AnyNode | null)?.expression, [])
}

export const noHitAreaAfter: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Disallow `after:` classes on elements that use the hit-area utilities (`hit-*`), which occupy `::after`',
    },
    schema: [],
    messages: {
      conflict:
        '同一个元素上不能同时写热区 {{hit}} 和 {{after}}：热区占用了 ::after。把 after: 的样式移到内层或外层的元素上，或者改用 before:',
    },
  },
  create(context) {
    const { sourceCode } = context

    /** 一个元素上所有类名字符串节点：有冲突时标记每个 after: 类名 */
    const check = (stringNodes: AnyNode[]): void => {
      const tokens = stringNodes.flatMap((node) => tokensOf(node, sourceCode.text))
      const conflict = findConflict(tokens)
      if (!conflict) return
      for (const after of conflict.afters) {
        context.report({
          loc: {
            start: sourceCode.getLocFromIndex(after.start),
            end: sourceCode.getLocFromIndex(after.end),
          },
          messageId: 'conflict',
          data: { hit: conflict.hit.name, after: after.name },
        })
      }
    }

    const scriptVisitor: Rule.RuleListener = {
      JSXAttribute(node: AnyNode) {
        const name = node.name as AnyNode
        if (
          name.type !== 'JSXIdentifier' ||
          !['class', 'className'].includes(name.name as string)
        ) {
          return
        }
        check(collectStringNodes(node.value, []))
      },
    } as unknown as Rule.RuleListener

    const services = sourceCode.parserServices as VueParserServices | undefined
    if (!services?.defineTemplateBodyVisitor) return scriptVisitor

    return services.defineTemplateBodyVisitor(
      {
        VStartTag(node: AnyNode) {
          const attributes = node.attributes as AnyNode[]
          check(attributes.flatMap((attribute) => vueClassStringNodes(attribute) ?? []))
        },
      },
      scriptVisitor,
    )
  },
}
