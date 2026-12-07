/*
 * 首屏的粒子金字塔：外壳是质量工具组成的硬规则，里面悬浮着四层上小下大的方板（代码分层）。
 * - 外壳：正四棱锥，棱是细而锋利的线；棱外面先是一圈隐约的淡边框，再往外是零星粒子。颜色从左上的白渐变到右下的深蓝，越往右下越暗
 * - 拖动旋转，松手后带惯性，停一会儿转回默认角度（金字塔转 90° 看起来一样，回到最近的那个）；里面的方板跟着转，但慢半拍
 * - 点击：点中的地方凹下去再弹回来并发亮，一圈波从那里沿着外壳往外扩散（经过的地方被推一下、亮一下），
 *   整个金字塔被往点击的方向推着轻轻转一点；里面的方板也跟着被波推一下
 * 粒子均匀撒在面上，带一点厚度，少量飘离，各自缓慢明暗闪烁；暗色主题下叠加发光。
 */

import type { Lens, Vec3, View, Point, Palette, SceneFactory } from './shared'

import {
  damp,
  clamp,
  focus,
  seeded,
  gaussian,
  gradient,
  createLens,
  createBatch,
  isDarkColor,
} from './shared'

const TAU = Math.PI * 2
const TINT_LEVELS = 10
/** 相机到原点的距离（世界单位）；金字塔高约 2 */
const DISTANCE = 6
/** 默认角度：从斜上方看，主要看到正面，侧面露出一点 */
const REST: Angle = { yaw: 0.5, pitch: 0.3 }
/**
 * 拖动：每像素转 speed 弧度，移动超过 threshold 像素就不算点击；松手后惯性每 16ms 保留 keep；
 * 松手 rest 毫秒后开始回正，回正时每 16ms 剩下 settle 的差距；俯仰最多 pitchLimit
 */
const DRAG = { speed: 0.007, threshold: 4, keep: 0.96, rest: 1400, settle: 0.977, pitchLimit: 1.3 }
/**
 * 外壳的渐变：从文字色渐变到 toward；stretch 越大，画面上同样的距离颜色变得越多；
 * shade 是左上亮、右下暗的程度
 */
const LOOK = { toward: 'deep', stretch: 1.4, shade: 0.45 } as const
/** 渐变以外的颜色，在批次里排在渐变各档后面 */
const EXTRA = ['react', 'vue', 'vite', 'tint'] as const satisfies readonly (keyof Palette)[]
type Extra = (typeof EXTRA)[number]
/** 四层方板从上往下的颜色 */
const LAYER_COLORS: Extra[] = ['react', 'vue', 'vite', 'tint']
/** 四层方板从上往下的半边长：上小下大，跟着金字塔收窄 */
const TIER_HALVES = [0.29, 0.37, 0.45, 0.52]
/** 方板整体叠在内切球心往上多少（负数是往下）：越往上金字塔越窄 */
const LIFT = -0.05
/** 金字塔底面的半边长（到底边的距离） */
const PYRAMID_HALF = 1.12
/**
 * 点击：点中的地方往里推 depth（世界单位），凹陷的范围约 dent，按 bounce（弧度/毫秒）来回弹；
 * 波以 speed（单位/毫秒）往外走，宽约 ring，往外鼓的幅度是凹陷的 swell 倍；整体每 decay 毫秒衰减到 1/e，life 毫秒后结束；同时最多 count 次。
 * 往点击方向转一下：离中心每一个 size 的距离，角速度加 nudge（弧度/毫秒）；里面的方板受到的推动是外壳的 inner 倍
 */
const IMPACT = {
  depth: 0.3,
  swell: 0.7,
  dent: 0.38,
  bounce: 0.0135,
  speed: 0.0032,
  ring: 0.11,
  decay: 480,
  life: 1700,
  count: 4,
  nudge: 0.0007,
  inner: 0.6,
}

const groupOf = (key: Extra): number => TINT_LEVELS + EXTRA.indexOf(key)

interface Angle {
  yaw: number
  pitch: number
}

interface Grain extends Vec3 {
  size: number
  alpha: number
  /** 闪烁的相位 */
  phase: number
  /** 方板上是第几层 */
  tag: number
}

interface SheetShape {
  half: number
  radius: number
  count: number
  tag: number
}

interface PyramidShape {
  /** 底面是正几边形 */
  sides: number
  /** 底面第一个角在 xz 平面上的方向 */
  turn: number
  /** 底面外接圆半径 */
  reach: number
  /** 底面和顶点的 y：整体大致上下居中，绕原点转 */
  bottom: number
  top: number
  /** 棱和角的圆角半径 */
  radius: number
  count: number
  /** 棱上额外撒的粒子数 */
  edges: number
  alpha: number
  /** 粒子离开表面的厚度 */
  thick: number
  /**
   * 棱外面的光晕：先是离棱 offset 远的一圈淡边框（ring 颗粒子），
   * 再往外是零星的粒子（dust 颗，从棱和面往外，距离按指数分布、平均 reach，越远越稀越淡）
   */
  halo: { ring: number; offset: number; dust: number; reach: number }
}

/** 正四棱锥，比埃及金字塔略陡；底角落在对角线上，和方板的四个角对齐 */
const SHELL: PyramidShape = {
  sides: 4,
  turn: Math.PI / 4,
  reach: PYRAMID_HALF * Math.SQRT2,
  bottom: -0.9,
  top: 1.05,
  // 圆角和厚度都很小，棱是一条细而锋利的线
  radius: 0.03,
  count: 8100,
  edges: 7500,
  alpha: 0.8,
  thick: 0.018,
  halo: { ring: 4000, offset: 0.21, dust: 4000, reach: 0.3 },
}

// ---------------------------------------------------------------- 向量

/** a + b × t */
function offset(a: Vec3, b: Vec3, t: number): Vec3 {
  return { x: a.x + b.x * t, y: a.y + b.y * t, z: a.z + b.z * t }
}

function normalize(a: Vec3): Vec3 {
  const length = Math.hypot(a.x, a.y, a.z) || 1
  return { x: a.x / length, y: a.y / length, z: a.z / length }
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }
}

const pick = <T>(list: readonly T[], index: number): T => list[index] as T

/** 从法线 from 沿球面转到法线 to，t 是走过的比例 */
function slerp(from: Vec3, to: Vec3, t: number): Vec3 {
  const angle = Math.acos(clamp(from.x * to.x + from.y * to.y + from.z * to.z, -1, 1))
  const sin = Math.sin(angle) || 1
  return offset(
    offset({ x: 0, y: 0, z: 0 }, from, Math.sin((1 - t) * angle) / sin),
    to,
    Math.sin(t * angle) / sin,
  )
}

type Triangle = readonly [Vec3, Vec3, Vec3]

/** 三角形上均匀取一点 */
function onTriangle(random: () => number, [a, b, c]: Triangle): Vec3 {
  const first = Math.sqrt(random())
  const second = random()
  return offset(offset(a, offset(b, a, -1), first * (1 - second)), offset(c, a, -1), first * second)
}

// ---------------------------------------------------------------- 采样

/** 大多数一个物理像素，少数大一点 */
function grainSize(random: () => number): number {
  const roll = random()
  if (roll < 0.02) return 1.7 + random() * 0.5
  if (roll < 0.15) return 1.25 + random() * 0.35
  return 0.75 + random() * 0.35
}

const brightness = (random: () => number): number => 0.3 + 0.7 * random() ** 1.5

/** 离开表面的距离：大多数贴着，6% 飘得远 */
function haze(random: () => number, thick: number): number {
  return gaussian(random) * thick * (random() < 0.06 ? 5 : 1)
}

function grain(random: () => number, point: Vec3, alpha: number): Grain {
  return {
    ...point,
    size: grainSize(random),
    alpha,
    phase: random() * TAU,
    tag: Math.hypot(point.x, point.y, point.z),
  }
}

/** 按权重随机挑一个下标 */
function weighted(random: () => number, weights: readonly number[]): number {
  let left = random() * weights.reduce((sum, weight) => sum + weight, 0)
  for (const [index, weight] of weights.entries()) {
    left -= weight
    if (left <= 0) return index
  }
  return weights.length - 1
}

/** 正多边形各个角在 xz 平面上的方向 */
function cornerAngles(sides: number, turn: number): number[] {
  return Array.from({ length: sides }, (_, index) => turn + (index * TAU) / sides)
}

/** 外壳的中心（内切球心） */
interface Middle {
  middle: Vec3
}

/**
 * 圆角正棱锥的表面（顶点朝上）：内缩的棱锥往外胀 radius，面上均匀取点，棱是圆柱面、角是球面。
 * 正棱锥有内切球，以球心为中心缩小就是把每个面往里推同样的距离。面的下标：0 是底面，k + 1 是第 k、k + 1 个底角之间的侧面
 */
function pyramid(random: () => number, shape: PyramidShape): Grain[] & Middle {
  const { sides, turn, reach, bottom, top, radius, count, edges, alpha, thick, halo } = shape
  const height = top - bottom
  // 过轴、垂直于一条底边的截面是等腰三角形，它的内切圆半径就是内切球半径
  const apothem = reach * Math.cos(Math.PI / sides)
  const inradius = (apothem * height) / (apothem + Math.hypot(apothem, height))
  const middle = { x: 0, y: bottom + inradius, z: 0 }
  const shrink = (inradius - radius) / inradius
  const inset = (point: Vec3): Vec3 => offset(middle, offset(point, middle, -1), shrink)
  const apex = inset({ x: 0, y: top, z: 0 })
  const base = cornerAngles(sides, turn).map((angle) =>
    inset({ x: Math.cos(angle) * reach, y: bottom, z: Math.sin(angle) * reach }),
  )
  const baseCenter = inset({ x: 0, y: bottom, z: 0 })
  const next = (index: number): number => (index + 1) % sides
  const sideNormal = (index: number): Vec3 => {
    const first = offset(pick(base, index), apex, -1)
    const second = offset(pick(base, next(index)), apex, -1)
    const normal = normalize(cross(first, second))
    // 朝外：和从中心指向这个面的方向一致
    const outward = offset(pick(base, index), middle, -1)
    return normal.x * outward.x + normal.y * outward.y + normal.z * outward.z < 0
      ? offset({ x: 0, y: 0, z: 0 }, normal, -1)
      : normal
  }
  const normals = [{ x: 0, y: -1, z: 0 }, ...base.map((_, index) => sideNormal(index))]
  // 每个面拆成三角形（底面按中心扇形拆），按面积挑
  const triangles = base.flatMap((corner, index) => [
    { corners: [baseCenter, corner, pick(base, next(index))] as const, face: 0 },
    { corners: [apex, corner, pick(base, next(index))] as const, face: index + 1 },
  ])
  const areas = triangles.map(({ corners }) => {
    const [a, b, c] = corners
    const { x, y, z } = cross(offset(b, a, -1), offset(c, a, -1))
    return Math.hypot(x, y, z)
  })
  const grains: Grain[] = []
  for (let index = 0; index < count; index += 1) {
    const { corners, face } = pick(triangles, weighted(random, areas))
    const point = offset(
      onTriangle(random, corners),
      pick(normals, face),
      radius + haze(random, thick),
    )
    grains.push(grain(random, point, alpha * brightness(random)))
  }
  // 棱：底边夹在底面和侧面之间，侧棱夹在相邻两个侧面之间
  const ridges = base.flatMap((corner, index) => [
    { from: corner, to: pick(base, next(index)), faces: [0, index + 1] as const },
    { from: apex, to: corner, faces: [((index + sides - 1) % sides) + 1, index + 1] as const },
  ])
  const lengths = ridges.map(({ from, to }) =>
    Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z),
  )
  const edgeAlpha = (): number => Math.min(alpha * 1.4, 1) * (0.6 + 0.4 * random())
  for (let index = 0; index < edges; index += 1) {
    const { from, to, faces } = pick(ridges, weighted(random, lengths))
    const [left, right] = faces
    const along = offset(from, offset(to, from, -1), random())
    const blend = random()
    const normal = slerp(pick(normals, left), pick(normals, right), blend)
    const point = offset(along, normal, radius + haze(random, thick * 0.35))
    grains.push(grain(random, point, edgeAlpha()))
  }
  /** 棱上随机一点，和那里朝外的方向（在两侧面的法线之间） */
  const onRidge = (): { at: Vec3; normal: Vec3 } => {
    const { from, to, faces } = pick(ridges, weighted(random, lengths))
    const [left, right] = faces
    return {
      at: offset(from, offset(to, from, -1), random()),
      normal: slerp(pick(normals, left), pick(normals, right), random()),
    }
  }
  // 淡边框：每条棱沿两侧面法线的中间方向往外平移 offset，每条棱外面都多一条平行的淡线；
  // 离棱的距离和左右位置都散开一些，只隐约看得出是一条线
  for (let index = 0; index < halo.ring; index += 1) {
    const { from, to, faces } = pick(ridges, weighted(random, lengths))
    const [left, right] = faces
    const outward = normalize(offset(pick(normals, left), pick(normals, right), 1))
    const along = offset(from, offset(to, from, -1), random())
    const jitter = { x: gaussian(random), y: gaussian(random), z: gaussian(random) }
    const away = radius + halo.offset * (1 + gaussian(random) * 0.2)
    const point = offset(offset(along, outward, away), jitter, 0.025)
    grains.push(grain(random, point, alpha * 0.34 * (0.3 + 0.7 * random())))
  }
  for (let index = 0; index < halo.dust; index += 1) {
    // 一半从棱往外，一半从面往外
    let start = onRidge()
    if (random() < 0.5) {
      const { corners, face } = pick(triangles, weighted(random, areas))
      start = { at: onTriangle(random, corners), normal: pick(normals, face) }
    }
    const away = halo.offset * 0.5 + -Math.log(1 - random()) * halo.reach
    const glow = alpha * 0.45 * Math.exp(-away / (halo.reach * 2)) * (0.3 + 0.7 * random())
    grains.push(grain(random, offset(start.at, start.normal, radius + away), glow))
  }
  // 角上的球面：相邻几个面的法线随机混合
  const tips = [
    { at: apex, faces: base.map((_, index) => index + 1) },
    ...base.map((corner, index) => ({
      at: corner,
      faces: [0, ((index + sides - 1) % sides) + 1, index + 1],
    })),
  ]
  for (let index = 0; index < edges * 0.06; index += 1) {
    const { at, faces } = pick(tips, Math.floor(random() * tips.length))
    const weights = faces.map(() => random() ** 2)
    let normal = { x: 0, y: 0, z: 0 }
    for (const [slot, face] of faces.entries())
      normal = offset(normal, pick(normals, face), pick(weights, slot))
    const point = offset(at, normalize(normal), radius + haze(random, thick * 0.5))
    grains.push(grain(random, point, edgeAlpha()))
  }
  return Object.assign(grains, { middle })
}

/** 水平的圆角方板（xz 平面，y 是离板面的距离）：板面均匀撒，再沿边撒一圈软边框 */
function sheet(random: () => number, shape: SheetShape): Grain[] {
  const { half, radius, count, tag } = shape
  const inner = half - radius
  const isInside = (x: number, z: number): boolean =>
    Math.max(Math.abs(x) - inner, 0) ** 2 + Math.max(Math.abs(z) - inner, 0) ** 2 <= radius ** 2
  const grains: Grain[] = []
  const add = (x: number, z: number, alpha: number): void => {
    const point = {
      x: x + gaussian(random) * 0.015,
      y: haze(random, 0.012),
      z: z + gaussian(random) * 0.015,
    }
    grains.push({ ...grain(random, point, alpha), tag })
  }
  while (grains.length < count) {
    const x = (random() * 2 - 1) * half
    const z = (random() * 2 - 1) * half
    if (isInside(x, z)) add(x, z, 0.8 * brightness(random))
  }
  // 沿圆角矩形一圈均匀取点：直边和圆角按长度分配
  const straight = inner * 8
  const around = straight + TAU * radius
  for (let index = 0; index < count * 0.45; index += 1) {
    const at = random() * around
    const alpha = 0.55 + 0.45 * random()
    if (at < straight) {
      const side = Math.floor(at / (inner * 2))
      const t = (at % (inner * 2)) - inner
      const [x = 0, z = 0] =
        [
          [half, t],
          [-half, t],
          [t, half],
          [t, -half],
        ][side] ?? []
      add(x, z, alpha)
    } else {
      const angle = (at - straight) / radius
      const cos = Math.cos(angle)
      const sin = Math.sin(angle)
      add(Math.sign(cos) * inner + cos * radius, Math.sign(sin) * inner + sin * radius, alpha)
    }
  }
  return grains
}

// ---------------------------------------------------------------- 拖动旋转

interface Orbit extends Angle {
  /** 这次按下到松开之间拖动过（拖动过就不算点击） */
  wasDrag: boolean
  press: (point: Point) => void
  move: (point: Point) => void
  release: () => void
  update: (now: number, dt: number) => void
  /** 加一点角速度（弧度/毫秒），像被推了一下 */
  nudge: (yaw: number, pitch: number) => void
}

/** rest 是默认角度，period 是绕竖直轴转多少看起来一样（回正时回到最近的那个） */
function createOrbit(rest: Angle, period: number): Orbit {
  let held: Point | undefined
  let start: Point = { x: 0, y: 0 }
  /** 这一帧里指针移动累计的角度，每帧结算一次，速度按帧时长算 */
  let pendingYaw = 0
  let pendingPitch = 0
  /** 角速度（弧度/毫秒） */
  let spinYaw = 0
  let spinPitch = 0
  /** 松手后过了多久（毫秒）；一开始就算已经停了很久，直接是默认角度附近的轻微摆动 */
  let quiet = Infinity
  const orbit: Orbit = {
    ...rest,
    wasDrag: false,
    press(point) {
      held = point
      start = point
      orbit.wasDrag = false
      spinYaw = 0
      spinPitch = 0
    },
    move(point) {
      if (!held) return
      // 往右拖时正对的面跟着往右转，所以 yaw 是减
      pendingYaw -= (point.x - held.x) * DRAG.speed
      pendingPitch += (point.y - held.y) * DRAG.speed
      held = point
      if (Math.hypot(point.x - start.x, point.y - start.y) > DRAG.threshold) orbit.wasDrag = true
    },
    release() {
      held = undefined
    },
    nudge(yaw, pitch) {
      spinYaw += yaw
      spinPitch += pitch
    },
    update(now, dt) {
      if (held) {
        orbit.yaw += pendingYaw
        orbit.pitch += pendingPitch
        const step = Math.max(dt, 1)
        spinYaw = (spinYaw + pendingYaw / step) / 2
        spinPitch = (spinPitch + pendingPitch / step) / 2
        pendingYaw = 0
        pendingPitch = 0
        quiet = 0
      } else {
        orbit.yaw += spinYaw * dt
        orbit.pitch += spinPitch * dt
        const keep = DRAG.keep ** (dt / 16)
        spinYaw *= keep
        spinPitch *= keep
        quiet += dt
        if (quiet > DRAG.rest) {
          const target = rest.yaw + Math.round((orbit.yaw - rest.yaw) / period) * period
          const ease = damp(DRAG.settle, dt)
          orbit.yaw += (target + Math.sin(now * 0.0004) * 0.06 - orbit.yaw) * ease
          orbit.pitch += (rest.pitch + Math.sin(now * 0.0003) * 0.04 - orbit.pitch) * ease
        }
      }
      orbit.pitch = clamp(orbit.pitch, -DRAG.pitchLimit, DRAG.pitchLimit)
    },
  }
  return orbit
}

/** 里层跟着外层转，但慢半拍：每 16ms 剩下 keep 的差距 */
function follow(angle: Angle, target: Angle, keep: number, dt: number): void {
  const ease = damp(keep, dt)
  angle.yaw += (target.yaw - angle.yaw) * ease
  angle.pitch += (target.pitch - angle.pitch) * ease
}

function twinkle(item: Grain, now: number): number {
  return 0.72 + 0.28 * Math.sin(now * 0.0014 + item.phase)
}

// ---------------------------------------------------------------- 绘制

/** 一颗粒子怎么画；group 小于 0 时按屏幕位置取渐变色 */
interface Mark {
  size: number
  alpha: number
  group: number
}

interface Stage {
  /** 每帧开头调用：按画布尺寸和主题更新取景和颜色 */
  begin: () => void
  lens: (angle: Angle) => Lens
  plot: (lens: Lens, point: Vec3, mark: Mark) => void
  /** 画出这一帧攒下的粒子 */
  end: () => void
}

function createStage(view: View): Stage {
  const batch = createBatch(TINT_LEVELS + EXTRA.length)
  let tints: string[] = []
  let isDark = false
  let seen: Palette | undefined
  let center = focus(view)
  let unit = 1
  return {
    begin() {
      center = focus(view)
      unit = center.size / 3
      if (view.palette === seen) return
      seen = view.palette
      tints = gradient(view.context, view.palette.text, view.palette[LOOK.toward], TINT_LEVELS)
      isDark = isDarkColor(view.context, view.palette.bg)
    },
    lens: (angle) => createLens({ ...angle, distance: DISTANCE, unit, cx: center.x, cy: center.y }),
    plot(lens, point, mark) {
      const at = lens(point)
      if (!at || mark.alpha <= 0.01) return
      // 近处亮、远处淡：depth 0.5 是原点
      const fade = clamp(0.68 + (0.5 - at.depth) * 2.4, 0.3, 1)
      let { group } = mark
      let shade = 1
      if (group < 0) {
        const t =
          0.5 + (((at.x - center.x) * 0.6 + (at.y - center.y) * 0.5) / center.size) * LOOK.stretch
        group = clamp(Math.floor(t * TINT_LEVELS), 0, TINT_LEVELS - 1)
        shade = clamp(1 + LOOK.shade * (0.45 - t) * 2, 0.4, 1.4)
      }
      const size = mark.size * clamp(at.scale / unit, 0.7, 1.5)
      batch.group(group).add(at.x, at.y, size, Math.min(mark.alpha * fade * shade, 1))
    },
    end() {
      const { context, palette } = view
      // 暗色主题下粒子叠加发光，挤在一起的地方更亮；亮色主题下叠加会发白，照常覆盖
      context.globalCompositeOperation = isDark ? 'lighter' : 'source-over'
      batch.flush(context, [...tints, ...EXTRA.map((key) => palette[key])])
      context.globalCompositeOperation = 'source-over'
    },
  }
}

// ---------------------------------------------------------------- 点击

/** 一次点击：hit 是点中的外壳位置，age 是过了多少毫秒 */
interface Impact {
  hit: Vec3
  age: number
}

/** 正在生效的点击，和外壳的中心（位移方向从它指向各颗粒子） */
interface Field {
  impacts: Impact[]
  middle: Vec3
}

/**
 * 所有点击在 point 处造成的位移，乘上 strength 写进 out（每帧几万颗粒子，不创建对象）；返回这里该提亮多少。
 * 位移沿着「中心指向这颗粒子」的方向：点中的地方先往里凹再弹回来，同时一圈波沿着外壳往外走，经过的地方往外鼓一下、亮一下。
 * 用各自朝外的方向而不是点击的方向：点在正面时点击方向正对镜头，变形看不出来，朝外的方向在轮廓上能看到折弯
 */
function ripple(field: Field, point: Vec3, out: Vec3, strength: number): number {
  out.x = point.x
  out.y = point.y
  out.z = point.z
  const { impacts, middle } = field
  const dx = point.x - middle.x
  const dy = point.y - middle.y
  const dz = point.z - middle.z
  const reach = Math.hypot(dx, dy, dz) || 1
  let glow = 0
  for (const { hit, age } of impacts) {
    const distance = Math.hypot(point.x - hit.x, point.y - hit.y, point.z - hit.z)
    const fade = Math.exp(-age / IMPACT.decay)
    const near = Math.exp(-((distance / IMPACT.dent) ** 2))
    const ring = Math.exp(-(((distance - age * IMPACT.speed) / IMPACT.ring) ** 2))
    const amount =
      (IMPACT.depth *
        strength *
        fade *
        (ring * IMPACT.swell - near * Math.cos(age * IMPACT.bounce))) /
      reach
    out.x += dx * amount
    out.y += dy * amount
    out.z += dz * amount
    glow += fade * (near * 2.2 + ring * 1.1)
  }
  return glow
}

// ---------------------------------------------------------------- 场景

export const createPyramid: SceneFactory = (view) => {
  const random = seeded(53)
  const shell = pyramid(random, SHELL)
  const layers = LAYER_COLORS.flatMap((_, tag) => {
    const half = pick(TIER_HALVES, tag)
    return sheet(random, { half, radius: 0.06, count: Math.round(1300 * (half / 0.4) ** 2), tag })
  })
  const center = shell.middle.y + LIFT
  const stage = createStage(view)
  const orbit = createOrbit(REST, TAU / SHELL.sides)
  const inner: Angle = { ...REST }
  const mark: Mark = { size: 1, alpha: 1, group: -1 }
  const impacts: Impact[] = []
  const field: Field = { impacts, middle: shell.middle }
  /** ripple 的输出，每颗粒子复用 */
  const moved: Vec3 = { x: 0, y: 0, z: 0 }
  const placed: Vec3 = { x: 0, y: 0, z: 0 }
  return {
    frame(now, dt) {
      orbit.update(now, dt)
      follow(inner, orbit, 0.945, dt)
      for (const impact of impacts) impact.age += dt
      while (impacts.length > 0 && (impacts[0]?.age ?? 0) > IMPACT.life) impacts.shift()
      stage.begin()
      const outer = stage.lens(orbit)
      mark.group = -1
      for (const item of shell) {
        const glow = impacts.length > 0 ? ripple(field, item, moved, 1) : 0
        mark.size = item.size
        mark.alpha = item.alpha * twinkle(item, now) * (1 + glow * 1.5)
        stage.plot(outer, impacts.length > 0 ? moved : item, mark)
      }
      const core = stage.lens(inner)
      const bob = Math.sin(now * 0.0009) * 0.03
      for (const item of layers) {
        placed.x = item.x
        placed.y = center + (1.5 - item.tag) * 0.17 + bob + item.y
        placed.z = item.z
        const glow = impacts.length > 0 ? ripple(field, placed, moved, IMPACT.inner) : 0
        mark.size = item.size
        mark.alpha = item.alpha * twinkle(item, now) * (1 + glow * 0.5)
        mark.group = groupOf(LAYER_COLORS[item.tag] ?? 'tint')
        stage.plot(core, impacts.length > 0 ? moved : placed, mark)
      }
      mark.group = -1
      stage.end()
    },
    pointer(point) {
      if (point) orbit.move(point)
    },
    press: orbit.press,
    release: orbit.release,
    click(point) {
      if (orbit.wasDrag) return
      // 点中的外壳位置：指针附近最靠前的那颗粒子；点在外面时取屏幕上最近的
      const lens = stage.lens(orbit)
      let front: Grain | undefined
      let frontDepth = Infinity
      let closest: Grain | undefined
      let closestGap = Infinity
      for (const item of shell) {
        const at = lens(item)
        if (!at) continue
        const gap = Math.hypot(at.x - point.x, at.y - point.y)
        if (gap < closestGap) {
          closestGap = gap
          closest = item
        }
        if (!(gap < 24 && at.depth < frontDepth)) {
          continue
        }

        frontDepth = at.depth
        front = item
      }
      const hit = front ?? closest
      if (!hit) return
      impacts.push({ hit: { x: hit.x, y: hit.y, z: hit.z }, age: 0 })
      if (impacts.length > IMPACT.count) impacts.shift()
      // 被推的那一侧往后转：点在右边，右边往里去（yaw 减小）；点在上面，上面往里去（pitch 减小）
      const { x, y, size } = focus(view)
      orbit.nudge((-(point.x - x) / size) * IMPACT.nudge, ((point.y - y) / size) * IMPACT.nudge)
    },
  }
}
