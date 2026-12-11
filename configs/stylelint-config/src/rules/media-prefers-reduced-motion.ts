/**
 * `ruleo/media-prefers-reduced-motion`：用了过渡或动画的选择器，要在 `@media (prefers-reduced-motion: reduce)` 里关掉，
 * 照顾在系统里开启了「减弱动态效果」的用户（前庭障碍用户看到大面积动画会头晕）。
 *
 * 按「过渡」（`transition*`）和「动画」（`animation*`）两类判断，简写和分开写的属性都算，`-webkit-` 前缀的写法也算；
 * 每条规则每类最多报一次。时长都不超过 10ms 的视为没有动画（`transition: color 0s`、全局重置常用的 `0.01ms`），
 * 简写里每一项只有第一个时间是时长，第二个是延迟（`transition: visibility 0s 1s` 不动）。
 *
 * 一条动画声明算作已关掉，满足其一即可：
 * - reduce 媒体查询里有同一选择器的规则，把这类动画关掉（设为 `none`，或时长不超过 10ms），并且按层叠规则盖得过它：
 *   写在它后面，或者它不带 `!important` 而关掉的声明带。选择器相同、优先级就相同，所以只看这两点。
 *   选择器展开嵌套后比较（`.a { &:hover {} }` 与 `.a:hover` 相同），组合符两边的空格不影响
 * - 规则里直接嵌套 reduce 媒体查询（CSS 嵌套 / SCSS），在动画声明后面关掉
 * - 同一文件的 reduce 媒体查询里有带 `!important` 的全局重置（顶层的 `*`、`*::before` 等）关掉了这类动画，
 *   而动画声明不带 `!important`：`*` 的优先级最低，不带 `!important` 的重置压不过类选择器
 *
 * 不检查的声明：写在 `prefers-reduced-motion: no-preference`（或 `not (prefers-reduced-motion: reduce)`）里的，
 * 以及 `@keyframes`、`@mixin`、`@function` 里的（不对应具体元素）。写在 reduce 媒体查询里的动画单独报错：那是在给要求减弱的用户加动画。
 *
 * 规则只能看到当前文件：全局重置写在另一个文件里时，所有元素都已覆盖，直接关闭本规则。
 * 自动修复：在规则后面补一段 `@media (prefers-reduced-motion: reduce)`，同一规则缺的合并到同一段里；
 * 原声明带 `!important` 时，补的 `none` 也带，否则压不过它。
 *
 * @see https://web.dev/articles/prefers-reduced-motion
 */

import type { Rule as StylelintRule } from 'stylelint'
import type { Node, Container, Declaration, Rule as PostcssRule } from 'postcss'

import stylelint from 'stylelint'
import { list, AtRule } from 'postcss'
import selectorParser from 'postcss-selector-parser'
import {
  isMediaNot,
  isMediaFeature,
  isMediaFeaturePlain,
  isMediaQueryWithType,
  parse as parseMediaQueryList,
} from '@csstools/media-query-list-parser'

const {
  createPlugin,
  utils: { report, ruleMessages, validateOptions },
} = stylelint

export const ruleName = 'ruleo/media-prefers-reduced-motion'

/** 两类动画；修复时写入 `${kind}: none` */
type MotionKind = 'animation' | 'transition'

/**
 * 参与判断的属性 → 所属的类。`-webkit-` 前缀的写法在现代浏览器里是标准属性的别名，
 * 无前缀的 `none` 能关掉它，反过来也一样
 */
const MOTION_PROPERTIES: Record<string, MotionKind> = Object.fromEntries(
  Object.entries({
    transition: 'transition',
    'transition-duration': 'transition',
    animation: 'animation',
    'animation-name': 'animation',
    'animation-duration': 'animation',
  } as const).flatMap(([property, kind]) => [
    [property, kind],
    [`-webkit-${property}`, kind],
  ]),
)

/** 声明参与判断时所属的类，不参与时返回 undefined */
function motionKindOf(declaration: Declaration): MotionKind | undefined {
  return MOTION_PROPERTIES[declaration.prop.toLowerCase()]
}

/** 不超过这个时长（毫秒）视为没有动画 */
const MAX_STILL_DURATION_MS = 10

const REDUCE_MEDIA = '(prefers-reduced-motion: reduce)'

/** 这些 at-rule 里的声明不对应具体元素，不检查（`@include` 的内容块会作用到外层选择器，要检查） */
const SKIPPED_AT_RULES = new Set(['function', 'keyframes', 'mixin'])

/** 全局重置用的选择器：`*`，可以带伪元素 / 伪类，如 `*::before` */
const UNIVERSAL_SELECTOR = /^\*(?:::?[\w-]+)*$/

const messages = ruleMessages(ruleName, {
  expected: (property: string, selector: string, kind: string) =>
    `"${selector}" 的 ${property} 在开启了「减弱动态效果」的系统里仍会播放：` +
    `在 @media ${REDUCE_MEDIA} 里为同一选择器加上 ${kind}: none，` +
    `或把它写进 @media (prefers-reduced-motion: no-preference)`,
  insideReduce: (property: string, selector: string) =>
    `"${selector}" 的 ${property} 写在 @media ${REDUCE_MEDIA} 里，是在给要求减弱动态效果的用户加动画：` +
    `这里应当设为 none，动画移到 @media (prefers-reduced-motion: no-preference) 里`,
})

const meta = {
  url: 'https://web.dev/articles/prefers-reduced-motion',
  fixable: true,
}

type MediaKind = 'no-preference' | 'reduce'

/** 值里的时长，值已转成小写 */
const DURATION = /(?<![\w.-])(\d*\.?\d+)(ms|s)\b/g
/** 行尾的缩进（最后一个换行之后的空白） */
const TRAILING_INDENT = /[^\S\n]*$/

/** 每个 @media 只解析一次 */
const mediaKindCache = new WeakMap<AtRule, MediaKind | undefined>()

/**
 * 媒体查询对应哪种偏好：不带值的 `(prefers-reduced-motion)` 等同 `reduce`。
 * 用 stylelint 同款的媒体查询解析器，`not` 只作用于它否定的那部分：
 * `not (prefers-reduced-motion: reduce)` 取反，`(prefers-reduced-motion: reduce) and (not (hover))` 不取反。
 * 查询列表里第一个提到该特性的查询为准；与偏好无关（或解析不了，如 SCSS 插值）时返回 undefined
 */
function mediaKind(node: Node | undefined): MediaKind | undefined {
  if (node?.type !== 'atrule' || (node as AtRule).name.toLowerCase() !== 'media') return undefined
  const atRule = node as AtRule
  if (mediaKindCache.has(atRule)) return mediaKindCache.get(atRule)
  let found: MediaKind | undefined
  for (const query of parseMediaQueryList(atRule.params)) {
    // `not screen and (…)` 这类写法，`not` 是整个查询的修饰符
    const queryNegated =
      isMediaQueryWithType(query) &&
      query.modifier.some((token) => String(token[1]).toLowerCase() === 'not')
    query.walk(
      ({ node: item, state }) => {
        if (found || !state) return false
        if (isMediaNot(item)) {
          // state 只往下传给子节点，取反只影响被 not 包住的部分
          state.negated = !state.negated
          return
        }
        if (!isMediaFeature(item) || item.getName().toLowerCase() !== 'prefers-reduced-motion') {
          return
        }
        const value = isMediaFeaturePlain(item.feature)
          ? item.feature.value.toString().trim().toLowerCase()
          : 'reduce'
        if (value !== 'reduce' && value !== 'no-preference') return
        const isReduce = value === 'reduce'
        // 被 not 包住时取反
        found = isReduce === state.negated ? 'no-preference' : 'reduce'
        return false
      },
      { negated: queryNegated },
    )
    if (found) break
  }
  mediaKindCache.set(atRule, found)
  return found
}

function normalizeSelector(selector: string): string {
  return selector.replaceAll(/\s+/g, ' ').trim()
}

/**
 * 比较用的规范写法：去掉注释，组合符两边统一一个空格（`.a>.b` 与 `.a > .b` 相同）。
 * 只用作比较的 key，不输出给用户；解析不了时退回空白归一
 */
const canonicalizer = selectorParser((root) => {
  root.walkComments((comment) => {
    comment.remove()
  })
  root.walkCombinators((combinator) => {
    const isDescendant = combinator.value.trim() === ''
    if (isDescendant) combinator.value = ' '
    const space = isDescendant ? '' : ' '
    combinator.spaces.before = space
    combinator.spaces.after = space
    combinator.rawSpaceBefore = space
    combinator.rawSpaceAfter = space
  })
})

function canonicalSelector(selector: string): string {
  try {
    return normalizeSelector(canonicalizer.processSync(selector))
  } catch {
    return normalizeSelector(selector)
  }
}

/** 值里的时间（毫秒），`value` 已转成小写 */
function times(value: string): number[] {
  return Array.from(
    value.matchAll(DURATION),
    ([, amount, unit]) => Number(amount) * (unit === 's' ? 1000 : 1),
  )
}

/**
 * 这条声明会不会产生动画：
 * - `*-duration`：有超过 10ms 的时长
 * - `animation-name`：不是 `none`
 * - 简写：不是 `none`，且不是「写了时长并且都不超过 10ms」。逗号分隔的每一项里，第一个时间是时长，第二个是延迟
 */
function isMotion(declaration: Declaration): boolean {
  const property = declaration.prop.toLowerCase()
  const value = declaration.value.trim().toLowerCase()
  if (property.endsWith('-duration')) {
    return times(value).some((time) => time > MAX_STILL_DURATION_MS)
  }
  if (value === 'none') return false
  if (property.endsWith('-name')) return true
  const durations = list.comma(value).flatMap((item) => times(item).slice(0, 1))
  return durations.length === 0 || durations.some((time) => time > MAX_STILL_DURATION_MS)
}

/** 选择器里有预处理器插值（`#{}`、`@{}`）或是 SCSS 占位符，无法按原文比较 */
function isNonStandardSelector(selector: string): boolean {
  return selector.includes('#{') || selector.includes('@{') || selector.trimStart().startsWith('%')
}

function ancestors(node: Node): Container[] {
  const result: Container[] = []
  for (let current = node.parent; current; current = current.parent) {
    result.push(current as Container)
  }
  return result
}

/** 每条规则展开后的选择器只算一次 */
const resolvedCache = new WeakMap<PostcssRule, string[]>()

/**
 * 规则展开成平铺写法后的选择器（每项一个，已规范化），按 Sass 的方式展开嵌套：
 * 有 `&` 时把 `&` 替换成父选择器（`&:hover`、`&__icon` 都对），没有时在前面加父选择器和空格；
 * 父选择器是列表时逐项组合。`.a { &:hover {} }` 与平铺的 `.a:hover {}` 得到同样的结果
 */
function resolvedSelectors(rule: PostcssRule): string[] {
  const cached = resolvedCache.get(rule)
  if (cached) return cached
  const parent = ancestors(rule).find((node): node is PostcssRule => node.type === 'rule')
  const parents = parent ? resolvedSelectors(parent) : undefined
  const resolved = list
    .comma(rule.selector)
    .filter(Boolean)
    .flatMap((item) => {
      if (!parents) return [item]
      return parents.map((outer) =>
        item.includes('&') ? item.split('&').join(outer) : `${outer} ${item}`,
      )
    })
    .map((item) => canonicalSelector(item))
  resolvedCache.set(rule, resolved)
  return resolved
}

/** 一条动画声明所在的上下文，只遍历一次祖先 */
interface MotionContext {
  /** 最近的祖先规则（声明可能嵌在规则里的 @media、@include 中） */
  owner: PostcssRule | undefined
  /** 在 no-preference 媒体查询或 @keyframes / @mixin / @function 里，不检查 */
  skipped: boolean
  /** 在 reduce 媒体查询里 */
  inReduce: boolean
}

function contextOf(declaration: Declaration): MotionContext {
  const context: MotionContext = { owner: undefined, skipped: false, inReduce: false }
  for (const node of ancestors(declaration)) {
    if (node.type === 'rule') context.owner ??= node as PostcssRule
    if (node.type !== 'atrule') continue
    const kind = mediaKind(node)
    if (kind === 'no-preference' || SKIPPED_AT_RULES.has((node as AtRule).name.toLowerCase())) {
      context.skipped = true
    }
    if (kind === 'reduce') context.inReduce = true
  }
  return context
}

/** 声明前的缩进；一行写完的规则（声明前没有换行）返回 undefined */
function lineIndent(raw: string | undefined): string | undefined {
  if (!raw?.includes('\n')) return undefined
  return TRAILING_INDENT.exec(raw)?.[0]
}

/** 修复：在规则后面找到（或新建）本规则的 reduce 媒体查询，补上 `kind: none`（`isImportant` 时带 `!important`） */
function addReducedMotionOverride(rule: PostcssRule, kind: MotionKind, isImportant: boolean): void {
  const next = rule.next()
  const existing =
    mediaKind(next) === 'reduce'
      ? (next as AtRule).nodes?.find(
          (child): child is PostcssRule =>
            child.type === 'rule' &&
            normalizeSelector(child.selector) === normalizeSelector(rule.selector),
        )
      : undefined
  if (existing) {
    const alreadyStill = existing.nodes.some(
      (child) =>
        child.type === 'decl' &&
        motionKindOf(child) === kind &&
        !isMotion(child) &&
        (child.important || !isImportant),
    )
    // 新声明的缩进由 postcss 照着第一个子节点补上
    if (!alreadyStill) existing.append({ prop: kind, value: 'none', important: isImportant })
    return
  }
  // 照着原规则的缩进排版（之后 Prettier 还会再格式化一遍，这里只求直接 --fix 的结果也可读）；
  // 一行写完的规则没有可参照的缩进，用两个空格
  const indent = TRAILING_INDENT.exec(rule.raws.before ?? '')?.[0] ?? ''
  const firstDeclaration = rule.nodes.find((child) => child.type === 'decl')
  const step = lineIndent(firstDeclaration?.raws.before)?.slice(indent.length) || '  '
  const inner = `${indent}${step}`
  const override = rule.clone({
    nodes: [],
    raws: { before: `\n${inner}`, between: ' ', after: `\n${inner}`, semicolon: true },
  })
  override.append({
    prop: kind,
    value: 'none',
    important: isImportant,
    raws: { before: `\n${inner}${step}`, between: ': ' },
  })
  const media = new AtRule({
    name: 'media',
    params: REDUCE_MEDIA,
    raws: { before: `\n\n${indent}`, between: ' ', afterName: ' ', after: `\n${indent}` },
  })
  media.append(override)
  rule.after(media)
}

function addTo<K, V>(map: Map<K, Set<V>>, key: K, value: V): void {
  const values = map.get(key) ?? new Set<V>()
  values.add(value)
  map.set(key, values)
}

/** 声明在源码里的先后（遍历顺序）和是否带 `!important`，用来判断层叠时谁生效 */
interface Cascade {
  order: number
  important: boolean
}

/**
 * 选择器相同（优先级相同）的两条声明，`still` 能否盖过 `motion`：
 * 只有一条带 `!important` 时它生效，否则后写的生效
 */
function canOverride(still: Cascade, motion: Cascade): boolean {
  if (still.important !== motion.important) return still.important
  return still.order > motion.order
}

interface MotionDeclaration extends Cascade {
  declaration: Declaration
  kind: MotionKind
  owner: PostcssRule
  inReduce: boolean
}

const rule: StylelintRule<boolean> = (primary) => (root, result) => {
  if (!primary || !validateOptions(result, ruleName, { actual: primary })) return

  // 一次遍历：收集要检查的动画声明，以及 reduce 媒体查询里已经关掉的动画
  // （reduce 可能写在动画前后，所以全部收集完再判断；walkDecls 按源码顺序遍历，计数就是先后）
  const motions: MotionDeclaration[] = []
  /** `类 选择器` → reduce 里关掉这类动画的声明 */
  const stillBySelector = new Map<string, Cascade[]>()
  /** reduce 里带 `!important` 的全局重置（顶层 `*`、`*::before` 等）关掉的动画 */
  const stillGlobally = new Set<MotionKind>()
  let order = 0

  root.walkDecls((declaration) => {
    const kind = motionKindOf(declaration)
    if (!kind) return
    const { owner, skipped, inReduce } = contextOf(declaration)
    if (skipped || !owner) return
    const selectors = resolvedSelectors(owner)
    if (selectors.some((selector) => isNonStandardSelector(selector))) return
    const cascade: Cascade = { order: order++, important: declaration.important ?? false }
    if (isMotion(declaration)) {
      motions.push({ ...cascade, declaration, kind, owner, inReduce })
      return
    }
    if (!inReduce) return
    for (const selector of selectors) {
      // 展开后嵌套的 `*` 带着父选择器（`.p *`），只有顶层的 `*` 能匹配
      if (UNIVERSAL_SELECTOR.test(selector) && cascade.important) stillGlobally.add(kind)
      const key = `${kind} ${selector}`
      const stills = stillBySelector.get(key) ?? []
      stills.push(cascade)
      stillBySelector.set(key, stills)
    }
  })

  const isCovered = (motion: MotionDeclaration): boolean =>
    (stillGlobally.has(motion.kind) && !motion.important) ||
    resolvedSelectors(motion.owner).every((selector) =>
      (stillBySelector.get(`${motion.kind} ${selector}`) ?? []).some((still) =>
        canOverride(still, motion),
      ),
    )

  const uncovered = new Set(motions.filter((motion) => !motion.inReduce && !isCovered(motion)))
  /** 同一规则同一类里有带 `!important` 的没关掉，修复时补的 `none` 也要带 */
  const needsImportant = new Map<PostcssRule, Set<MotionKind>>()
  for (const { owner, kind, important } of uncovered) {
    if (important) addTo(needsImportant, owner, kind)
  }
  /** 已经报过的规则和类：每条规则每类只报一次 */
  const reported = new Map<PostcssRule, Set<MotionKind>>()

  for (const motion of motions) {
    const { declaration, kind, owner, inReduce } = motion
    if (inReduce) {
      report({
        result,
        ruleName,
        node: declaration,
        message: messages.insideReduce,
        messageArgs: [declaration.prop, normalizeSelector(owner.selector)],
      })
      continue
    }
    if (!uncovered.has(motion) || reported.get(owner)?.has(kind)) continue
    addTo(reported, owner, kind)

    const isImportant = needsImportant.get(owner)?.has(kind) ?? false
    report({
      result,
      ruleName,
      node: declaration,
      message: messages.expected,
      messageArgs: [declaration.prop, normalizeSelector(owner.selector), kind],
      fix: () => {
        addReducedMotionOverride(owner, kind, isImportant)
      },
    })
  }
}

rule.ruleName = ruleName
rule.messages = messages
rule.meta = meta

export const mediaPrefersReducedMotion = createPlugin(ruleName, rule)
