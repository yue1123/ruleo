// 把 pele 渲染出的图改成 Excalidraw 那样的手绘风格：构建时用 roughjs（Excalidraw 同款）重画描边。
// 每个图形拆成两层：原图形只保留填充（去掉描边），后面紧跟一条 roughjs 画的描边 path。
// 两层都留在原来的父元素里，fill / stroke 照常从父元素继承，CSS 里按 `.xxx > path` 写的描边颜色也照常生效。
// 随机种子由图的内容决定，同一张图每次构建结果相同

import rough from 'roughjs'

type Attributes = Map<string, string>

const generator = rough.generator()

/** 手绘程度：比 Excalidraw 的默认值（roughness 1）稍粗糙，线条更明显 */
const ROUGH_OPTIONS = { bowing: 1.2, roughness: 1.4 }

/** roughjs 画的描边带上这个 class，线宽等样式在 config.ts 的 PELE_THEME 里设置 */
const SKETCH_CLASS = 'pele-sketch'

/** 节点圆角：pele 用 CSS 变量 `rx:var(--_r)` 设置圆角，构建时拿不到值，按这个半径画 */
const DEFAULT_RADIUS = 6

/** 描边相关属性：原图形上显式写的，复制到 roughjs 画的描边上 */
const STROKE_ATTRS = [
  'stroke',
  'stroke-width',
  'stroke-dasharray',
  'stroke-linecap',
  'stroke-linejoin',
  'transform',
]

// 外层 svg 的开闭标签，以及要处理的图形（pele 输出的图形都是 `<x ...></x>` 成对写法）
const TOKEN = /<svg\b|<\/svg>|<(rect|path|polygon)\b([^>]*?)\/?>(?:<\/\1>)?/g
const ATTR = /([\w:-]+)="([^"]*)"/g

function parseAttributes(source: string): Attributes {
  return new Map(
    Array.from(source.matchAll(ATTR), ([, name = '', value = '']) => [name, value] as const),
  )
}

function readNumber(attributes: Attributes, name: string): number {
  return Number(attributes.get(name) ?? 0)
}

/** 字符串哈希（FNV-1a），作为随机种子 */
function hash(text: string): number {
  let value = 2_166_136_261
  for (let index = 0; index < text.length; index++) {
    value ^= text.codePointAt(index) ?? 0
    value = Math.imul(value, 16_777_619)
  }
  return value >>> 0
}

function roundedRectPath(attributes: Attributes): string {
  const x = readNumber(attributes, 'x')
  const y = readNumber(attributes, 'y')
  const width = readNumber(attributes, 'width')
  const height = readNumber(attributes, 'height')
  const rx = attributes.get('rx')
  const style = attributes.get('style') ?? ''
  const corner = rx === undefined ? (style.includes('rx:') ? DEFAULT_RADIUS : 0) : Number(rx)
  const radius = Math.min(corner, width / 2, height / 2)
  if (radius === 0) return `M${x},${y}h${width}v${height}h${-width}Z`
  const r = radius
  return (
    `M${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}` +
    `V${y + height - r}Q${x + width},${y + height} ${x + width - r},${y + height}` +
    `H${x + r}Q${x},${y + height} ${x},${y + height - r}V${y + r}Q${x},${y} ${x + r},${y}Z`
  )
}

/** 图形的轮廓（path 的 d），不需要手绘的返回 undefined */
function outline(tag: string, attributes: Attributes): string | undefined {
  // 显式不描边的（箭头、文字背后的遮罩）保持原样
  if (attributes.get('stroke') === 'none') return
  // 文字背后与背景同色的遮罩
  if (tag === 'rect' && attributes.get('fill') === 'var(--_bg)') return
  if (tag === 'rect') return roundedRectPath(attributes)
  if (tag === 'polygon') return `M${attributes.get('points') ?? ''}Z`
  return attributes.get('d')
}

function sketchShape(element: string, tag: string, attributes: Attributes, seed: number): string {
  const d = outline(tag, attributes)
  if (d === undefined || d === '') return element
  const strokes = generator
    .toPaths(generator.path(d, { ...ROUGH_OPTIONS, seed }))
    .map((info) => info.d)
    .join(' ')
  const kept = STROKE_ATTRS.filter((name) => attributes.has(name))
    .map((name) => ` ${name}="${attributes.get(name) ?? ''}"`)
    .join('')
  // 原图形只负责填充：内联 style 优先级最高，CSS 规则给它加的描边也会被去掉
  const style = `${attributes.get('style') ?? ''}${attributes.has('style') ? ';' : ''}stroke:none`
  const fillLayer = attributes.has('style')
    ? element.replace(/style="[^"]*"/, () => `style="${style}"`)
    : element.replace(`<${tag}`, () => `<${tag} style="${style}"`)
  const className = [SKETCH_CLASS, attributes.get('class')].filter(Boolean).join(' ')
  return `${fillLayer}<path class="${className}" d="${strokes}" fill="none"${kept}></path>`
}

/** 处理 pele render() 返回的 svg：只改最外层 svg 里的图形，嵌套的图标 svg 保持原样 */
export function sketch(svg: string): string {
  let depth = 0
  let count = 0
  const base = hash(svg)
  return svg.replaceAll(TOKEN, (match, tag: string | undefined, rawAttributes = '') => {
    if (match === '<svg') {
      depth++
      return match
    }
    if (match === '</svg>') {
      depth--
      return match
    }
    if (depth !== 1 || tag === undefined) return match
    count++
    return sketchShape(
      match,
      tag,
      parseAttributes(rawAttributes),
      ((base + count) % 2_147_483_646) + 1,
    )
  })
}
