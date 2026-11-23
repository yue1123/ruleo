/*
 * 首页动画的类型、透视投影和绘图工具。
 * SceneCanvas.vue 负责尺寸、像素比、动画循环、主题颜色和指针事件，把画布（View）交给效果函数（SceneFactory）；
 * 效果只管「每帧画什么」和「怎么响应指针」。
 */

/** 动画用到的颜色，对应 SceneCanvas.vue 上的 `--sc-<名字>` CSS 变量 */
export const PALETTE_KEYS = ['bg', 'text', 'accent', 'react', 'vue', 'vite'] as const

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
}

export type SceneFactory = (view: View) => Scene

const TAU = Math.PI * 2

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t
}

export function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
}

export function easeOut(t: number): number {
  return 1 - (1 - t) ** 3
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
      y: height * 0.52,
      size: Math.min(view.width * 0.54, height * 0.92),
    }
  }
  return {
    x: view.width / 2,
    y: height * 0.34,
    size: Math.min(view.width * 0.95, height * 0.55),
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

export function circle(center: Point, radius: number): Path2D {
  const path = new Path2D()
  path.arc(center.x, center.y, Math.max(radius, 0), 0, TAU)
  return path
}

/** 粒子：小的画成方块（比圆快得多，小到看不出区别），大的画成圆；每帧要画几千颗，不创建对象 */
export function dot(context: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  if (size < 2.2) {
    context.fillRect(x - size / 2, y - size / 2, size, size)
    return
  }
  context.beginPath()
  context.arc(x, y, size / 2, 0, TAU)
  context.fill()
}
