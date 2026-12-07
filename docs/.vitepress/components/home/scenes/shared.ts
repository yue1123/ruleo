/*
 * 首页动画的类型、透视投影和绘图工具。
 * SceneCanvas.vue 负责尺寸、像素比、动画循环、主题颜色和指针事件，把画布（View）交给效果函数（SceneFactory）；
 * 效果只管「每帧画什么」和「怎么响应指针」。
 */

/** 动画用到的颜色，对应 SceneCanvas.vue 上的 `--sc-<名字>` CSS 变量 */
export const PALETTE_KEYS = ['bg', 'text', 'tint', 'deep', 'react', 'vue', 'vite'] as const

export type Palette = Record<(typeof PALETTE_KEYS)[number], string>

export interface Point {
  x: number
  y: number
}

/** 三维坐标：y 朝上，z 朝向观察者 */
export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface View {
  readonly context: CanvasRenderingContext2D
  /** CSS 像素 */
  width: number
  height: number
  /** 画布底部多画出来的一段（CSS 像素）：用来往下一屏淡出，取景时不算在内 */
  bleed: number
  palette: Palette
  readonly isReducedMotion: boolean
}

export interface Scene {
  /** 每帧调用：now 是累计的毫秒数（页面不可见时不走），dt 是距上一帧的毫秒数 */
  frame: (now: number, dt: number) => void
  pointer: (point?: Point) => void
  click: (point: Point) => void
  /** 按下和松开指针：可以拖动的效果才提供；拖动过程中的位置仍由 pointer 传入，松开后照常还会收到 click */
  press?: (point: Point) => void
  release?: () => void
}

export type SceneFactory = (view: View) => Scene

const TAU = Math.PI * 2

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t
}

/** 与帧率无关的平滑系数：每 16ms 剩下 keep 比例的差距，dt 毫秒后应该走完的比例 */
export function damp(keep: number, dt: number): number {
  return 1 - keep ** (dt / 16)
}

/** 固定种子的伪随机数，让程序生成的形状每次都一样 */
export function seeded(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296
    return state / 4_294_967_296
  }
}

/**
 * 画面的视觉中心和尺度。宽屏时文字浮在左侧，主体往右偏；窄屏时文字在下方，主体往上偏。
 * size 是主体大约能占的像素宽度。960px 与 HomePage.vue 的断点（也是 VitePress 导航栏的断点）一致。
 */
export function focus(view: View): { x: number; y: number; size: number } {
  const height = view.height - view.bleed
  if (view.width >= 960) {
    return {
      x: view.width * 0.68,
      y: height * 0.48,
      size: Math.min(view.width * 0.5, height * 0.82),
    }
  }
  return {
    x: view.width / 2,
    y: height * 0.3,
    size: Math.min(view.width * 0.8, height * 0.42),
  }
}

// ---------------------------------------------------------------- 透视投影

interface Camera {
  /** 绕竖直轴转的角度 */
  yaw: number
  /** 俯视的角度，0 是平视 */
  pitch: number
  /** 相机到原点的距离（世界单位） */
  distance: number
  /** 原点处一个世界单位对应的像素 */
  unit: number
  /** 原点在屏幕上的位置 */
  cx: number
  cy: number
}

interface Projected {
  x: number
  y: number
  /** 这个深度上一个世界单位对应的像素 */
  scale: number
  /** 0 最近，1 最远（相对相机距离 ±distance 归一化，用来做远处变淡） */
  depth: number
}

export type Lens = (point: Vec3) => Projected | undefined

/** 每帧按相机算一次三角函数，返回投影函数；点在相机背后时返回 undefined */
export function createLens(camera: Camera): Lens {
  const cosYaw = Math.cos(camera.yaw)
  const sinYaw = Math.sin(camera.yaw)
  const cosPitch = Math.cos(camera.pitch)
  const sinPitch = Math.sin(camera.pitch)
  const focal = camera.unit * camera.distance
  return (point) => {
    const x = point.x * cosYaw - point.z * sinYaw
    const z1 = point.x * sinYaw + point.z * cosYaw
    const y = point.y * cosPitch - z1 * sinPitch
    const toward = point.y * sinPitch + z1 * cosPitch
    const distance = camera.distance - toward
    if (distance < 0.5) return
    const scale = focal / distance
    return {
      x: camera.cx + x * scale,
      y: camera.cy - y * scale,
      scale,
      depth: clamp(distance / (camera.distance * 2), 0, 1),
    }
  }
}

// ---------------------------------------------------------------- 绘制

/** 粒子：小的画成方块（比圆快得多，小到看不出区别），大的画成圆；每帧要画上万颗，不创建对象 */
function dot(context: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  if (size < 2.2) {
    context.fillRect(x - size / 2, y - size / 2, size, size)
    return
  }
  context.beginPath()
  context.arc(x, y, size / 2, 0, TAU)
  context.fill()
}

/** 标准正态分布的随机数（Box-Muller），用来让粒子在面的两侧散开：大多数贴着面，少数飘得远 */
export function gaussian(random: () => number): number {
  return Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(TAU * random())
}

/** 把任意 CSS 颜色转成 RGB：交给画布解析，读回来的是 #rrggbb 或 rgba(…)；认不出时返回 undefined */
function toRgb(context: CanvasRenderingContext2D, color: string): number[] | undefined {
  const previous = context.fillStyle
  context.fillStyle = '#000'
  context.fillStyle = color
  const value = String(context.fillStyle)
  context.fillStyle = previous
  if (/^#[\da-f]{6}$/i.test(value))
    return [1, 3, 5].map((start) => Number.parseInt(value.slice(start, start + 2), 16))
  const channels = /^rgba?\((\d+), (\d+), (\d+)/.exec(value)
  return channels ? channels.slice(1, 4).map(Number) : undefined
}

/** 从 from 到 to 均分 steps 档的颜色；解析不了时每档都是 from */
export function gradient(
  context: CanvasRenderingContext2D,
  from: string,
  to: string,
  steps: number,
): string[] {
  const start = toRgb(context, from)
  const end = toRgb(context, to)
  return Array.from({ length: steps }, (_, step) => {
    if (!start || !end) return from
    const t = steps === 1 ? 0 : step / (steps - 1)
    const [r, g, b] = start.map((channel, index) => Math.round(lerp(channel, end[index] ?? 0, t)))
    return `rgb(${r} ${g} ${b})`
  })
}

/** 颜色是否偏暗（用来判断背景是暗色主题） */
export function isDarkColor(context: CanvasRenderingContext2D, color: string): boolean {
  const [r = 255, g = 255, b = 255] = toRgb(context, color) ?? []
  return r * 0.299 + g * 0.587 + b * 0.114 < 128
}

/** 同一种颜色的一组粒子 */
export interface BatchGroup {
  add: (x: number, y: number, size: number, alpha: number) => void
}

/** 按颜色分组攒下这一帧要画的粒子，最后每组只设一次 fillStyle：逐颗换颜色太慢 */
export interface Batch {
  /** 第 index 组（超出范围时取最近的一组） */
  group: (index: number) => BatchGroup
  /** 按组画出攒下的粒子并清空；colors[i] 是第 i 组的颜色 */
  flush: (context: CanvasRenderingContext2D, colors: readonly string[]) => void
}

/** 一组粒子的数据：每颗占 4 个数（x、y、大小、透明度），不够时翻倍，之后一直复用 */
function createGroup(): BatchGroup & { buffer: Float32Array; count: number } {
  const group = {
    buffer: new Float32Array(4096),
    count: 0,
    add(x: number, y: number, size: number, alpha: number): void {
      if ((group.count + 1) * 4 > group.buffer.length) {
        const grown = new Float32Array(group.buffer.length * 2)
        grown.set(group.buffer)
        group.buffer = grown
      }
      const offset = group.count * 4
      group.buffer[offset] = x
      group.buffer[offset + 1] = y
      group.buffer[offset + 2] = size
      group.buffer[offset + 3] = alpha
      group.count += 1
    },
  }
  return group
}

export function createBatch(groups: number): Batch {
  const all = Array.from({ length: Math.max(groups, 1) }, createGroup)
  return {
    group: (index) => all[clamp(index, 0, all.length - 1)] ?? (all[0] as BatchGroup),
    flush(context, colors) {
      for (const [index, group] of all.entries()) {
        if (group.count === 0) continue
        const { buffer } = group
        context.fillStyle = colors[index] ?? colors[0] ?? '#000'
        for (let offset = 0; offset < group.count * 4; offset += 4) {
          context.globalAlpha = buffer[offset + 3] ?? 0
          dot(context, buffer[offset] ?? 0, buffer[offset + 1] ?? 0, buffer[offset + 2] ?? 0)
        }
        group.count = 0
      }
      context.globalAlpha = 1
    },
  }
}
