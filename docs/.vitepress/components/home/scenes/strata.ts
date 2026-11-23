/*
 * 效果「地层」：四层粒子薄板从下往上叠起来——工程底座、共享配置、组件与包、开发 CLI，项目立在最上面。
 * agent（像素螃蟹）在项目之间跳来跳去，落到一个项目上改动，改动随后从上往下一层层校验，经过的粒子亮成强调色。
 * 颜色：粒子、薄板和网格都是文字色；项目立柱按技术栈分三种颜色；强调色只给 agent、它正在改的项目和校验波纹。
 * 整个画面里还飘着一层大小不一的粒子，视角固定，让空间铺满全屏；指针附近的粒子（背景和板上的）以指针为中心被排开，移走后回位。
 * 最底层薄板立在一张很大的地面网格线上（同一个平面、同一个镜头），近处的格子铺满画面底部，往远处淡出。
 * 指针进入时层与层拉开、画面跟着指针转；点击顶层的空位立起一个新项目，agent 随即跳过去改它。
 */

import type { Lens, Vec3, Point, SceneFactory } from './shared'

import { drawCrab } from './crab'
import { dot, damp, lerp, clamp, focus, seeded, easeOut, easeInOut, createLens } from './shared'

/** 四层板的半边长，从下往上：工程底座、共享配置、组件与包、开发 CLI */
const LAYERS = [3.3, 2.85, 2.45, 2.05]
const DUST = 480
/** 指针排开粒子的范围和最大距离（像素） */
const REPEL_RADIUS = 120
const REPEL_DISTANCE = 42
const GLOW_RADIUS = 110
/** 背景粒子所在的空间范围 */
const SPACE = { x: 16, y0: -6, y1: 8, z: 11 }
const SPACING = 0.24
const APP_HALF = 0.2
/** 项目轮廓上的粒子间距 */
const APP_SPACING = 0.035
const MAX_APPS = 12
/** agent 一轮（毫秒）：先跳 jump 毫秒落到项目上，改到 check 时开始校验，停到 cycle 再跳下一个；height 是跳起的高度 */
const HOP = { cycle: 3400, jump: 700, check: 1300, height: 0.7 }
/** 指针躲避（像素）：指针离立柱竖线 hit 以内算碰到，竖线往上延伸 crab 盖住螃蟹，跳去的项目离指针至少 away */
const DODGE = { hit: 26, crab: 26, away: 140 }
/**
 * 开场（毫秒）：第 k 层板从 layerStagger×k 开始展开；初始项目从 apps 开始，每隔 appStagger 长出一个；
 * 展开和长出都用 grow 毫秒；螃蟹等最后一个初始项目长完，再过 agentPause 才淡入
 */
const INTRO = { layerStagger: 180, apps: 900, appStagger: 120, grow: 700, agentPause: 200 }
/**
 * 地面网格：和最底层薄板在同一个水平面上，每隔 step 一条线，两个方向各 reach×2+1 条。
 * 最底层薄板的边（±3.3）是 step 的整数倍，正好压在线上：必须同一个平面才对得齐，
 * 透视下不同高度的平行线在屏幕上并不平行，网格放低一些看起来就像和薄板转得不同步。
 * 透明度最大 alpha（只做衬底，要比粒子淡得多），按远近分成 levels 档；开场时用 fadeIn 毫秒淡入
 */
const GRID = { step: 0.825, reach: 35, alpha: 0.06, levels: 12, fadeIn: 1400 }
const GRID_SIDE = GRID.reach * 2 + 1
/** 主视角和背景粒子共用的相机角度 */
const BASE_CAMERA = { yaw: 0.62, pitch: 0.4, distance: 16 }
/** 项目立柱四个角的方向 */
const CORNERS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
] as const
/** 顶层上可以立项目的位置：5×5 网格去掉中心，中间留空 */
const SLOTS: Point[] = []
for (let row = -2; row <= 2; row += 1) {
  for (let column = -2; column <= 2; column += 1)
    if (row !== 0 || column !== 0) SLOTS.push({ x: column * 0.78, y: row * 0.78 })
}
type Hue = 'react' | 'vite' | 'vue'
/** 项目颜色轮流取：紫色（vite）多一些 */
const HUES: Hue[] = ['vite', 'react', 'vite', 'vue']
const INITIAL = [1, 3, 7, 10, 14, 17, 20, 22]

/** 被指针排开后在屏幕上的偏移（像素），跨帧保留，平滑地追向目标 */
interface Push {
  pushX: number
  pushY: number
}

interface App {
  slot: number
  height: number
  hue: Hue
  bornAt: number
  /** 轮廓上的粒子每帧按几何重新算出来，偏移按粒子编号存 */
  pushes: Map<number, Push>
}

interface Check {
  x: number
  z: number
  at: number
}

interface Grain extends Push {
  x: number
  z: number
  isEdge: boolean
  /** 粒子大小的倍数：大多数很小，少数大一些，混在一起更有层次 */
  size: number
  /** 透明度的倍数 */
  alpha: number
}

interface Mote extends Push {
  x: number
  y: number
  z: number
  size: number
  alpha: number
  /** 往上飘的速度（世界单位 / 毫秒） */
  rise: number
}

const random = seeded(11)

/** 大小的分布：约 8% 大粒子，27% 中等，其余是细小的 */
function grainSize(): number {
  const roll = random()
  if (roll < 0.08) return 1.8 + random() * 0.9
  if (roll < 0.35) return 1.05 + random() * 0.4
  return 0.5 + random() * 0.4
}

/** 边框上的粒子间距：比板面密得多，一圈粒子就能勾出板的轮廓 */
const EDGE_SPACING = 0.055

/** 板的圆角半径（世界单位） */
const CORNER = 0.18

/**
 * 圆角方框轮廓上等距的点，附带朝外的法线（用来做抖动）。
 * 依次走四条直边，每条边后面接一段四分之一圆弧；第 k 条边的法线角度是 -90° + 90°×k。
 */
function roundedOutline(half: number): { x: number; z: number; nx: number; nz: number }[] {
  const inner = half - CORNER
  const points: { x: number; z: number; nx: number; nz: number }[] = []
  for (let side = 0; side < 4; side += 1) {
    const angle = -Math.PI / 2 + (side * Math.PI) / 2
    const normal = { x: Math.cos(angle), z: Math.sin(angle) }
    const direction = { x: -normal.z, z: normal.x }
    const straight = Math.max(1, Math.round((inner * 2) / EDGE_SPACING))
    for (let step = 0; step < straight; step += 1) {
      const along = -inner + (step / straight) * inner * 2
      points.push({
        x: normal.x * half + direction.x * along,
        z: normal.z * half + direction.z * along,
        nx: normal.x,
        nz: normal.z,
      })
    }
    const center = {
      x: (normal.x + direction.x) * inner,
      z: (normal.z + direction.z) * inner,
    }
    const arc = Math.max(1, Math.round((CORNER * Math.PI) / 2 / EDGE_SPACING))
    for (let step = 0; step < arc; step += 1) {
      const turn = angle + (step / arc) * (Math.PI / 2)
      points.push({
        x: center.x + Math.cos(turn) * CORNER,
        z: center.z + Math.sin(turn) * CORNER,
        nx: Math.cos(turn),
        nz: Math.sin(turn),
      })
    }
  }
  return points
}

/** 板面上的点是否落在圆角切掉的那一小块里 */
function isOutsideCorner(x: number, z: number, half: number): boolean {
  const inner = half - CORNER
  const dx = Math.abs(x) - inner
  const dz = Math.abs(z) - inner
  return dx > 0 && dz > 0 && Math.hypot(dx, dz) > CORNER - 0.06
}

function grains(half: number): Grain[] {
  const count = Math.round((half * 2) / SPACING)
  const step = (half * 2) / count
  const result: Grain[] = []
  // 板面：去掉最外一圈（由下面的边框粒子代替），再随机空掉一部分，不那么像规整的网格
  for (let row = 1; row < count; row += 1) {
    for (let column = 1; column < count; column += 1) {
      const x = -half + column * step
      const z = -half + row * step
      if (random() < 0.3 || isOutsideCorner(x, z, half)) continue
      result.push({
        x,
        z,
        isEdge: false,
        size: grainSize(),
        alpha: 0.55 + random() * 0.45,
        pushX: 0,
        pushY: 0,
      })
    }
  }
  // 边框：沿圆角方框密密地排一圈细粒子，带一点抖动，偶尔夹一颗大的
  for (const point of roundedOutline(half)) {
    const jitter = (random() - 0.5) * 0.035
    result.push({
      x: point.x + point.nx * jitter,
      z: point.z + point.nz * jitter,
      isEdge: true,
      size: random() < 0.06 ? 1.5 + random() * 0.8 : 0.45 + random() * 0.45,
      alpha: 0.45 + random() * 0.55,
      pushX: 0,
      pushY: 0,
    })
  }
  return result
}

function motes(): Mote[] {
  return Array.from({ length: DUST }, () => ({
    x: (random() * 2 - 1) * SPACE.x,
    y: SPACE.y0 + random() * (SPACE.y1 - SPACE.y0),
    z: (random() * 2 - 1) * SPACE.z,
    size: grainSize(),
    alpha: 0.3 + random() * 0.55,
    rise: 0.00008 + random() * 0.00018,
    pushX: 0,
    pushY: 0,
  }))
}

/** 远处的粒子淡一些 */
function fade(depth: number): number {
  return clamp(1.9 - depth * 2.6, 0.3, 1)
}

/** 地面网格的远近淡出：和薄板差不多远的地方最清楚，再往后逐渐消失，看不到网格的尽头 */
function gridFade(depth: number): number {
  return clamp((0.93 - depth) / 0.45, 0, 1) ** 1.5
}

interface Ring {
  x: number
  z: number
  radius: number
}

/** 点 p 到线段 ab 的距离 */
function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const length = dx * dx + dy * dy
  const t = length === 0 ? 0 : clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / length, 0, 1)
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t))
}

export const createStrata: SceneFactory = (view) => {
  const layerGrains = LAYERS.map((half) => grains(half))
  const dust = motes()
  const apps: App[] = INITIAL.map((slot, index) => ({
    slot,
    height: 0.35 + ((index * 37) % 10) / 14,
    hue: HUES[index % HUES.length] as Hue,
    bornAt: INTRO.apps + index * INTRO.appStagger,
    pushes: new Map(),
  }))
  const agentFrom = Math.max(...apps.map((app) => app.bornAt)) + INTRO.grow + INTRO.agentPause
  let pointer: Point | undefined
  let tiltX = 0
  let tiltY = 0
  let spread = 0
  let latest = 0
  /** 这一帧粒子偏移追向目标的比例，每帧算一次 */
  let pushEase = 0
  let lens: Lens = () => {}
  /** 背景粒子用的固定视角：不跟指针转，也不随时间转 */
  let stillLens: Lens = () => {}
  let topY = 0
  /** agent 站在哪个项目上、从哪个项目跳过来、这一跳从什么时候开始；isCalled 表示这一跳是被点击叫来的 */
  const agent: {
    app?: App
    from?: App
    hopAt: number
    hasChecked: boolean
    isCalled: boolean
  } = {
    hopAt: 0,
    hasChecked: false,
    isCalled: false,
  }
  const checks: Check[] = []

  const layerY = (index: number, gap: number): number => (index - 1.5) * gap - 0.9

  /** 开场进度 0～1：from 时刻开始，INTRO.grow 毫秒后长完；不播放动画时直接是 1 */
  const grown = (now: number, from: number): number =>
    view.isReducedMotion ? 1 : easeOut(clamp((now - from) / INTRO.grow, 0, 1))

  /** 校验波纹此刻在第 index 层的圆环：从上往下每层晚一点出现，在层内从改动的项目向外扩散 */
  const ringsOn = (index: number, now: number): Ring[] => {
    const rings: Ring[] = []
    for (const check of checks) {
      const radius = (now - check.at - (LAYERS.length - 1 - index) * 320) * 0.0042
      if (radius >= 0 && radius <= 5) rings.push({ x: check.x, z: check.z, radius })
    }
    return rings
  }

  /**
   * 以指针为中心把粒子排开：粒子原本的屏幕位置 at 离指针越近，被推得越远（最多 REPEL_DISTANCE），
   * 偏移量平滑地追向这个目标，指针移走后目标变 0，粒子自然回位。偏移写进 item，
   * 返回排开后的位置离指针有多近（亮度增益，0 远 ～ 1 正下方）。
   */
  const repel = (item: Push, at: Point): number => {
    if (!pointer) {
      if (item.pushX === 0 && item.pushY === 0) return 0
      item.pushX -= item.pushX * pushEase
      item.pushY -= item.pushY * pushEase
      // 回到几乎看不出的位置就归零，之后不再计算
      if (Math.abs(item.pushX) + Math.abs(item.pushY) < 0.01) item.pushX = item.pushY = 0
      return 0
    }
    const dx = at.x - pointer.x
    const dy = at.y - pointer.y
    const squared = dx * dx + dy * dy
    let goalX = 0
    let goalY = 0
    if (squared < REPEL_RADIUS ** 2 && squared > 0.0001) {
      const distance = Math.sqrt(squared)
      const strength = (1 - distance / REPEL_RADIUS) ** 2 * REPEL_DISTANCE
      goalX = (dx / distance) * strength
      goalY = (dy / distance) * strength
    }
    item.pushX += (goalX - item.pushX) * pushEase
    item.pushY += (goalY - item.pushY) * pushEase
    const away = Math.hypot(dx + item.pushX, dy + item.pushY)
    return away < GLOW_RADIUS ? (1 - away / GLOW_RADIUS) ** 2 : 0
  }

  const isOffscreen = (x: number, y: number, pad: number): boolean =>
    x < -pad || y < -pad || x > view.width + pad || y > view.height + pad

  /** 地面网格上每个点这一帧的屏幕位置，每帧覆盖，不重新分配 */
  const gridPoints: ReturnType<Lens>[] = Array.from({ length: GRID_SIDE ** 2 })

  /** 地面网格：height 是最底层薄板的高度，和薄板用同一个镜头，所以透视一致，也跟着一起转、一起拉开 */
  const drawGrid = (height: number, now: number): void => {
    const { context, palette } = view
    const shown = view.isReducedMotion ? 1 : clamp(now / GRID.fadeIn, 0, 1)
    if (shown <= 0) return
    for (let row = 0; row < GRID_SIDE; row += 1) {
      for (let column = 0; column < GRID_SIDE; column += 1) {
        gridPoints[row * GRID_SIDE + column] = lens({
          x: (column - GRID.reach) * GRID.step,
          y: height,
          z: (row - GRID.reach) * GRID.step,
        })
      }
    }
    // 按远近分档，每档的线段攒成一条路径一起画：几千条线段只描 levels 次
    const paths = Array.from({ length: GRID.levels }, () => new Path2D())
    const connect = (from: ReturnType<Lens>, to: ReturnType<Lens>): void => {
      if (!from || !to) return
      const level = Math.ceil(gridFade((from.depth + to.depth) / 2) * GRID.levels)
      const path = paths[level - 1]
      if (!path) return
      path.moveTo(from.x, from.y)
      path.lineTo(to.x, to.y)
    }
    for (let row = 0; row < GRID_SIDE; row += 1) {
      for (let column = 0; column < GRID_SIDE; column += 1) {
        const at = gridPoints[row * GRID_SIDE + column]
        if (column + 1 < GRID_SIDE) connect(at, gridPoints[row * GRID_SIDE + column + 1])
        if (row + 1 < GRID_SIDE) connect(at, gridPoints[(row + 1) * GRID_SIDE + column])
      }
    }
    context.strokeStyle = palette.text
    context.lineWidth = 1
    for (const [index, path] of paths.entries()) {
      context.globalAlpha = ((index + 1) / GRID.levels) * GRID.alpha * shown
      context.stroke(path)
    }
    context.globalAlpha = 1
  }

  const drawLayer = (index: number, height: number, now: number): void => {
    const { context, palette } = view
    const born = grown(now, index * INTRO.layerStagger)
    if (born <= 0) return
    const rings = ringsOn(index, now)
    // 校验波纹经过的粒子：按自己的大小画（边框粒子很密，统一画大会连成一条粗线）
    const lit: { x: number; y: number; size: number }[] = []
    context.fillStyle = palette.text
    const layer = layerGrains[index] ?? []
    for (const grain of layer) {
      const home = lens({ x: grain.x * born, y: height, z: grain.z * born })
      if (!home) continue
      const boost = repel(grain, home)
      const x = home.x + grain.pushX
      const y = home.y + grain.pushY
      const isLit = rings.some(
        (ring) => Math.abs(Math.hypot(grain.x - ring.x, grain.z - ring.z) - ring.radius) < 0.22,
      )
      if (isLit) {
        lit.push({ x, y, size: clamp(home.scale * 0.026 * grain.size, 1, 2.8) })
        continue
      }
      const alpha = (grain.isEdge ? 0.95 : 0.6) * grain.alpha * fade(home.depth)
      context.globalAlpha = Math.min(1, alpha + boost * 0.7) * born
      dot(context, x, y, clamp(home.scale * 0.02 * grain.size * (1 + boost * 0.9), 0.6, 4.2))
    }
    context.fillStyle = palette.accent
    context.globalAlpha = 1
    for (const item of lit) dot(context, item.x, item.y, item.size)
  }

  /** 背景粒子：铺满整个空间，慢慢往上飘，远的淡、近的大；视角固定，不跟着指针晃 */
  const drawDust = (dt: number): void => {
    const { context, palette } = view
    context.fillStyle = palette.text
    for (const mote of dust) {
      if (!view.isReducedMotion) mote.y += mote.rise * dt
      if (mote.y > SPACE.y1) mote.y = SPACE.y0
      const base = stillLens(mote)
      // 远在画面外的粒子指针碰不到，跳过排开的计算
      if (!base || isOffscreen(base.x, base.y, REPEL_DISTANCE + 8)) continue
      repel(mote, base)
      const x = base.x + mote.pushX
      const y = base.y + mote.pushY
      if (isOffscreen(x, y, 8)) continue
      // 刚从底部重新出现、快到顶时淡入淡出
      const edge = Math.min(mote.y - SPACE.y0, SPACE.y1 - mote.y)
      context.globalAlpha = mote.alpha * fade(base.depth) * clamp(edge, 0, 1)
      dot(context, x, y, clamp(base.scale * 0.024 * mote.size, 0.6, 3.6))
    }
    context.globalAlpha = 1
  }

  const appTop = (app: App, now: number): number => topY + app.height * grown(now, app.bornAt)

  const drawApp = (app: App, now: number, isFlashing: boolean): void => {
    const { context, palette } = view
    const slot = SLOTS[app.slot] as Point
    const top = appTop(app, now)
    if (top - topY < 0.02) return
    const corner = (index: number, y: number): Vec3 => {
      const [dx, dz] = CORNERS[index % 4] as (typeof CORNERS)[number]
      return { x: slot.x + dx * APP_HALF, y, z: slot.y + dz * APP_HALF }
    }
    context.fillStyle = isFlashing ? palette.accent : palette[app.hue]
    const speck = (point: Vec3, seed: number): void => {
      const at = lens(point)
      if (!at) return
      // 用位置算出的伪随机数决定大小和深浅，每帧都一样，不会闪
      const noise = Math.abs(Math.sin(seed * 12.9898 + app.slot * 78.233)) % 1
      const size = noise > 0.93 ? 1.6 + noise : 0.5 + noise * 0.5
      let push = app.pushes.get(seed)
      if (!push) {
        push = { pushX: 0, pushY: 0 }
        app.pushes.set(seed, push)
      }
      // 和四层薄板一样：指针附近的粒子被排开、变亮
      const boost = repel(push, at)
      context.globalAlpha = Math.min(1, (0.5 + noise * 0.5) * fade(at.depth) + boost * 0.5)
      const radius = clamp(at.scale * 0.02 * size * (1 + boost * 0.6), 0.5, 3.6)
      dot(context, at.x + push.pushX, at.y + push.pushY, radius)
    }
    // 四条竖棱：密一些的细粒子
    for (let index = 0; index < 4; index += 1) {
      for (let step = 0; topY + step * APP_SPACING <= top; step += 1)
        speck(corner(index, topY + step * APP_SPACING), index * 97 + step)
    }
    // 顶面的方框：沿四条边排一圈粒子
    const perSide = Math.round((APP_HALF * 2) / APP_SPACING)
    for (let index = 0; index < 4; index += 1) {
      const from = corner(index, top)
      const to = corner(index + 1, top)
      for (let step = 0; step < perSide; step += 1) {
        const t = step / perSide
        speck(
          { x: lerp(from.x, to.x, t), y: top, z: lerp(from.z, to.z, t) },
          500 + index * 31 + step,
        )
      }
    }
    context.globalAlpha = 1
  }

  const standOn = (app: App, now: number): Vec3 => {
    const slot = SLOTS[app.slot] as Point
    return { x: slot.x, y: appTop(app, now), z: slot.y }
  }

  /** 随机挑一个别的项目；传了 avoid（指针位置）时，优先挑离指针够远的 */
  const pickApp = (now: number, avoid?: Point): App | undefined => {
    const others = apps.filter((app) => app !== agent.app)
    const far = avoid
      ? others.filter((app) => {
          const at = lens(standOn(app, now))
          return at !== undefined && Math.hypot(at.x - avoid.x, at.y - avoid.y) > DODGE.away
        })
      : []
    const pool = far.length > 0 ? far : others
    return pool[Math.floor(Math.random() * pool.length)]
  }

  const hopTo = (next: App | undefined, now: number): void => {
    if (!next) return
    agent.from = agent.app
    agent.app = next
    agent.hopAt = now
    agent.hasChecked = false
    agent.isCalled = false
  }

  /** 指针是否在这个项目上：离立柱的竖线（往上延伸到螃蟹头顶）足够近 */
  const isPointerOn = (app: App, now: number): boolean => {
    if (!pointer) return false
    const slot = SLOTS[app.slot] as Point
    const base = lens({ x: slot.x, y: topY, z: slot.y })
    const top = lens(standOn(app, now))
    if (!base || !top) return false
    const head = { x: top.x, y: top.y - DODGE.crab }
    return distanceToSegment(pointer, base, head) < DODGE.hit
  }

  /**
   * agent（像素螃蟹）的状态：跳到一个项目上 → 改动（项目闪烁）→ 校验波纹往下传 → 到时间跳下一个。
   * 指针碰到螃蟹站的项目时，落地后立刻跳到离指针远的项目上；被点击叫来的那一次，指针就停在新项目上，
   * 所以等校验发出去之后才躲。
   */
  const updateAgent = (now: number): void => {
    if (!agent.app || !apps.includes(agent.app)) {
      hopTo(pickApp(now), now)
      return
    }
    const phase = now - agent.hopAt
    if (!agent.hasChecked && phase > HOP.check) {
      agent.hasChecked = true
      const slot = SLOTS[agent.app.slot] as Point
      checks.push({ x: slot.x, z: slot.y, at: now })
    }
    const dodgeAfter = agent.isCalled ? HOP.check : HOP.jump
    if (phase > dodgeAfter && isPointerOn(agent.app, now)) hopTo(pickApp(now, pointer), now)
    else if (phase > HOP.cycle) hopTo(pickApp(now), now)
  }

  /** 螃蟹落地后、开始校验前，它脚下的项目闪烁 */
  const isFlashing = (app: App, now: number): boolean => {
    const phase = now - agent.hopAt
    return (
      app === agent.app && phase > HOP.jump && phase < HOP.check && Math.floor(now / 90) % 2 === 0
    )
  }

  const drawAgent = (now: number): void => {
    const app = agent.app
    if (!app) return
    const phase = now - agent.hopAt
    const target = standOn(app, now)
    // 第一次出现没有 from，不跳：直接站在项目上淡入
    const from = phase < HOP.jump ? agent.from : undefined
    let at = target
    if (from) {
      const start = standOn(from, now)
      const t = easeInOut(phase / HOP.jump)
      at = {
        x: lerp(start.x, target.x, t),
        y: lerp(start.y, target.y, t) + Math.sin(t * Math.PI) * HOP.height,
        z: lerp(start.z, target.z, t),
      }
    }
    const foot = lens(at)
    if (!foot) return
    // 跳的时候腿划得快
    drawCrab(view.context, foot, {
      color: view.palette.accent,
      eye: view.palette.bg,
      pixel: clamp(foot.scale * 0.048, 2.4, 4.2),
      alpha: clamp((now - agentFrom) / HOP.jump, 0, 1),
      step: Math.floor(now / (from ? 110 : 380)),
    })
  }

  const place = (point: Point): void => {
    const used = new Set(apps.map((app) => app.slot))
    let best = -1
    let bestDistance = 60
    for (const [index, slot] of SLOTS.entries()) {
      if (used.has(index)) continue
      const at = lens({ x: slot.x, y: topY, z: slot.y })
      if (!at) continue
      const distance = Math.hypot(at.x - point.x, at.y - point.y)
      if (distance >= bestDistance) continue
      best = index
      bestDistance = distance
    }
    if (best === -1) return
    if (apps.length >= MAX_APPS) apps.shift()
    apps.push({
      slot: best,
      height: 0.35 + Math.random() * 0.65,
      hue: HUES[apps.length % HUES.length] as Hue,
      bornAt: latest,
      pushes: new Map(),
    })
    // 新项目一立起来，agent 就跳过去改，校验随后往下传
    hopTo(apps.at(-1), latest)
    agent.isCalled = true
  }

  return {
    pointer(point) {
      pointer = point
    },
    click: place,
    frame(now, dt) {
      latest = now
      const center = focus(view)
      pushEase = damp(0.85, dt)
      // 不播放动画时只在指针移动后重画一次（dt 为 0），按一帧算，层间距和视角仍然能跟上指针
      const ease = damp(0.92, dt || 16)
      spread = lerp(spread, pointer ? 1 : 0, ease)
      tiltX = lerp(tiltX, pointer ? (pointer.x - center.x) / view.width : 0, ease)
      tiltY = lerp(tiltY, pointer ? (pointer.y - center.y) / view.height : 0, ease)
      lens = createLens({
        ...BASE_CAMERA,
        yaw: BASE_CAMERA.yaw + now * 0.00005 + tiltX * 0.9,
        pitch: BASE_CAMERA.pitch + tiltY * 0.3,
        unit: center.size / 9.6,
        cx: center.x,
        // 主体比画面中心略靠上
        cy: center.y - center.size * 0.07,
      })
      stillLens = createLens({
        ...BASE_CAMERA,
        unit: center.size / 8.4,
        cx: center.x,
        cy: center.y,
      })
      const gap = 0.9 + spread * 0.5
      topY = layerY(LAYERS.length - 1, gap)
      while (checks.length > 0 && now - (checks[0]?.at ?? 0) > 3000) checks.shift()

      drawGrid(layerY(0, gap), now)
      drawDust(dt)
      for (const index of LAYERS.keys()) drawLayer(index, layerY(index, gap), now)
      if (!view.isReducedMotion && apps.length > 0 && now >= agentFrom) updateAgent(now)
      for (const app of apps) drawApp(app, now, isFlashing(app, now))
      drawAgent(now)
    },
  }
}
