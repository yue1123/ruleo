/**
 * Tailwind 类名的拆解，自定义规则共用：`md:hover:hit-x-2!` → variant `md`、`hover`，工具类 `hit-x-2`。
 */

/** 按顶层的 `:` 切开 variant 和工具类，方括号里的 `:`（如 `[&:hover]`、`content-['a:b']`）不算 */
export function splitVariants(className: string): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''
  for (const char of className) {
    if (char === '[') depth += 1
    else if (char === ']') depth -= 1
    if (char === ':' && depth === 0) {
      parts.push(current)
      current = ''
      continue
    }
    current += char
  }
  parts.push(current)
  return parts
}

/** 类名里的工具类部分：去掉 variant 和 important 标记（`!hit-2`、`hit-2!`） */
export function utilityOf(className: string): string {
  return (splitVariants(className).at(-1) ?? '').replaceAll(/^!|!$/g, '')
}

/**
 * 热区工具类（来自 @ruleo/tailwind-config）的样子，写错的也算，交给 Tailwind 判断对不对：
 * - `hit-x`、`hit-y` 开头：`hit-x-2`、`hit-y-foo`、`hit-x`
 * - `hit-` 后面直接是数值：`hit-2`、`hit-1.3`、`hit-[10px]`、`hit-(--gap)`
 * - 单个字母的方向加数值：`hit-z-2`（方向写错）
 *
 * 项目自己以 `hit-` 开头的类名（`hit-count`、`hit-rate`）不算，不会被当成写错的热区。
 */
const HIT_AREA_BODY = String.raw`hit-(?:[xy](?:-|!?$)|[a-z]-[\d.[(]|[\d.[(])`

const HIT_AREA = new RegExp(`^${HIT_AREA_BODY}`)

/** 热区类名拆成方向和数值：`md:hit-x-2` → `{ axis: 'x', value: '2' }`，`hit-2` → `{ value: '2' }` */
export interface HitArea {
  /** 单个字母，写错的也照样返回（`hit-z-2` → `z`）；四周的 `hit-*` 没有 */
  axis?: string
  value: string
}

/** 不是热区类名时返回 undefined；判断和拆解都以 HIT_AREA_BODY 为准 */
export function parseHitArea(className: string): HitArea | undefined {
  const utility = utilityOf(className)
  if (!HIT_AREA.test(utility)) return undefined
  const { axis, value = '' } = /^hit-(?:(?<axis>[a-z])(?:-|$))?(?<value>.*)$/.exec(utility)!.groups!
  return axis ? { axis, value } : { value }
}

export function isHitAreaClass(className: string): boolean {
  return parseHitArea(className) !== undefined
}

/**
 * 给 no-unknown-classes 的 `ignore`：不是热区的类名一律放过（类名可以带 variant 和 `!`）。
 * 和 isHitAreaClass 的判断一致，test/class-names.test.ts 守着
 */
export const NOT_HIT_AREA = String.raw`^(?!(?:\S*:)?!?${HIT_AREA_BODY})`
