/** 文字输出 */

import { styleText, stripVTControlCharacters } from 'node:util'

import type { Place, Change, Manual, Update, ListData, Candidate, ManualPlace } from './types.ts'

import { DEFAULT_CATALOG } from './workspace-file.ts'
import { ruleoCommand, displayWidth, compareStrings } from '../../index.ts'

type Style = 'bold' | 'cyan' | 'dim' | 'green' | 'red'
type Paint = (style: Style, text: string) => string

/** 上不上色由内核判断（`mode.color`） */
export function painter(isColored: boolean): Paint {
  return (style, text) =>
    isColored && text !== '' ? styleText(style, text, { validateStream: false }) : text
}

/** 对齐的几列，最后一列写淡一点。格子里可以有颜色码；`right` 是靠右对齐的列 */
function table(rows: string[][], paint: Paint, right: readonly number[] = []): string[] {
  const width = (cell: string): number => displayWidth(stripVTControlCharacters(cell))
  const widths: number[] = []
  for (const row of rows) {
    for (const [index, cell] of row.entries()) {
      widths[index] = Math.max(widths[index] ?? 0, width(cell))
    }
  }
  return rows.map((row) => {
    const cells = row.map((cell, index) => {
      if (index === row.length - 1) return paint('dim', cell)
      const padding = ' '.repeat((widths[index] ?? 0) - width(cell))
      return right.includes(index) ? `${padding}${cell}` : `${cell}${padding}`
    })
    return cells.join('  ').trimEnd()
  })
}

function section(
  title: string,
  rows: string[][],
  paint: Paint,
  right: readonly number[] = [],
): string[] {
  if (rows.length === 0) return []
  const lines = table(rows, paint, right).map((line) => `  ${line}`)
  return [[heading(title, rows.length, paint), ...lines].join('\n')]
}

function heading(title: string, count: number, paint: Paint): string {
  return paint('bold', `${title}（${String(count)}）`)
}

/** 版本靠右，和 ncu 一样上下对得齐 */
const VERSION_COLUMNS = [1, 3]

export interface UpdateStyle {
  paint: Paint
  /** 有几个包：分成几个包共用的和各个包自己的 */
  isWorkspace: boolean
}

/**
 * 一种状态的升级，分成两组：几个包共用的（包括写在 catalog 里的）直接列出来，后面写是哪几个包；
 * 只有一个包用的按包排成树。共用的不挂到每个包下面：14 个包都用的 eslint 会重复 14 次。
 * 只有一个包的项目不分组
 */
function updateSection(
  title: string,
  updates: readonly Update[],
  { paint, isWorkspace }: UpdateStyle,
): string[] {
  if (!isWorkspace) return section(title, updateRows(updates, paint), paint, VERSION_COLUMNS)
  const shared: Update[] = []
  const branches = new Map<string, Branch>()
  for (const update of updates) {
    const owner = ownerOf(update.changes)
    if (owner === undefined) {
      shared.push(update)
      continue
    }
    const branch = branches.get(owner.dir) ?? { title: owner.package, updates: [] }
    branch.updates.push(update)
    branches.set(owner.dir, branch)
  }
  const rows = updateRows(shared, paint, describePlaces)
  return [
    ...section(`${title} · 几个包共用`, rows, paint, VERSION_COLUMNS),
    ...packageTree(`${title} · 各个包`, branches, paint),
  ]
}

/** 依赖名、原来的版本、箭头、新版本，最后是不能升的原因或 `note` */
function updateRows(
  updates: readonly Update[],
  paint: Paint,
  note: (changes: readonly Change[]) => string = () => '',
): string[][] {
  return updates.map(({ name, reason, changes }) => {
    const { from, to } = versionsOf(changes, paint)
    return [name, from, '→', to, reason ?? note(changes)]
  })
}

/** 只写在一个包里的，是哪个包；写在 catalog 里、几个包都写了的 undefined */
function ownerOf(changes: readonly Change[]): { package: string; dir: string } | undefined {
  const [first] = changes
  if (first === undefined || 'catalog' in first) return undefined
  const isOnlyOne = changes.every((change) => 'dir' in change && change.dir === first.dir)
  return isOnlyOne ? first : undefined
}

/** 一个包的升级 */
interface Branch {
  title: string
  updates: Update[]
}

/** 每个包一支（目录 → 升级），根目录在最前，其余按目录排；各支的版本上下对齐 */
function packageTree(title: string, branches: ReadonlyMap<string, Branch>, paint: Paint): string[] {
  if (branches.size === 0) return []
  // `.` 排在字母前面，根目录自然在最前
  const sorted = [...branches].toSorted(([left], [right]) => compareStrings(left, right))
  const ordered = sorted.flatMap(([, branch]) => branch.updates)
  const lines = table(updateRows(ordered, paint), paint, VERSION_COLUMNS)
  const drawn = sorted.flatMap(([, branch], index) => {
    const isLast = index === sorted.length - 1
    const children = lines.splice(0, branch.updates.length)
    return [
      `${paint('dim', isLast ? '└──' : '├──')} ${branch.title}`,
      ...children.map((line, child) => {
        const stem = isLast ? ' '.repeat(4) : '│   '
        return `${paint('dim', `${stem}${child === children.length - 1 ? '└──' : '├──'}`)} ${line}`
      }),
    ]
  })
  return [[heading(title, ordered.length, paint), ...drawn].join('\n')]
}

/** 原来的版本，和标出了变化的新版本；几处写得不一样时都写上 */
function versionsOf(changes: readonly Change[], paint: Paint): { from: string; to: string } {
  const froms = [...new Set(changes.map(({ from }) => from))]
  const tos = [...new Set(changes.map(({ to }) => to))].map((to) =>
    paintDifference(
      changes.filter((change) => change.to === to).map(({ from }) => from),
      to,
      paint,
    ),
  )
  return { from: froms.join('、'), to: tos.join('、') }
}

/**
 * 从第一个变了的数字开始上色，和 npm-check-updates 的约定一样：大版本变了是红色，次版本青色，修订号绿色；
 * 0.x 的不管哪一位都是红色（semver 不保证 0.x 之间兼容）。有几个旧版本时按差得最多的那个
 */
function paintDifference(froms: readonly string[], to: string, paint: Paint): string {
  const parts = numbersOf(to)
  const changed = froms.map((from) => {
    const before = numbersOf(from)
    return parts.findIndex((part, index) => part !== before[index])
  })
  const first = Math.min(...changed.filter((index) => index !== -1))
  if (!Number.isFinite(first)) return to
  const style = first === 0 || parts[0] === '0' ? 'red' : first === 1 ? 'cyan' : 'green'
  const start = to.length - parts.slice(first).join('.').length
  return `${to.slice(0, start)}${paint(style, to.slice(start))}`
}

/** `^1.2.3-beta.1` → 1、2、3-beta.1：预发布的部分跟着修订号 */
function numbersOf(range: string): string[] {
  const [major = '', minor = '', ...patch] = range.replace(/^\D+/u, '').split('.')
  return [major, minor, patch.join('.')]
}

/** `^3.4.0、^3.5.0 → ^3.5.48`，标出变化 */
export function describeVersions(changes: readonly Change[], paint: Paint): string {
  const { from, to } = versionsOf(changes, paint)
  return `${from} → ${to}`
}

/** 版本写在哪：`catalog`、`catalog:vue2`、包名，包多时只写个数 */
export function describePlaces(places: readonly Place[]): string {
  const catalogs = places
    .filter((place) => 'catalog' in place)
    .map(({ catalog }) => (catalog === DEFAULT_CATALOG ? 'catalog' : `catalog:${catalog}`))
  const packages = new Set(places.flatMap((place) => ('package' in place ? [place.package] : [])))
  return [...catalogs, ...describePackages([...packages])].join('、')
}

/** 每种原因怎么写：`cell` 是列表里的一格，`sentences` 是升级写明的依赖时的警告，第一句是怎么改 */
const MANUAL_REASONS: Record<
  ManualPlace['reason'],
  {
    cell: (place: ManualPlace) => string
    sentences: (manual: Manual, places: readonly ManualPlace[]) => string[]
  }
> = {
  unrecognized: {
    cell: ({ range }) => range,
    sentences: ({ name, latest }, places) =>
      places.map(
        (place) =>
          `手动把 ${name} 升到 ${latest}：${describePlaces([place])} 写的是 ${place.range}，ruleo 不知道升了该怎么写。`,
      ),
  },
  separate: {
    cell: (place) => `${describePlaces([place])} 的 ${place.range}`,
    sentences: ({ name, latest }, places) =>
      places.map(
        (place) =>
          `要把 ${name} 升到 ${latest} 就手动改 ${describePlaces([place])}：它比别处低一个大版本（${place.range}），当成特意分开的，没有动。`,
      ),
  },
  overridden: {
    cell: ({ range }) => `${range}（overrides 固定了）`,
    sentences: ({ name, latest }, places) => [
      `要把 ${name} 升到 ${latest} 就手动改 pnpm 的 overrides：它固定了装哪个版本，只改 ${describePlaces(places)} 没有用。`,
    ],
  },
}

/** 要手动改的，写明为什么、怎么改 */
export function describeManual(manual: Manual): string[] {
  return Object.entries(MANUAL_REASONS).flatMap(([reason, { sentences }]) => {
    const places = manual.places.filter((place) => place.reason === reason)
    return places.length === 0 ? [] : sentences(manual, places)
  })
}

/** 列表里的一格：`>=1 <3、catalog:vue2 的 ^2.7.0` */
function manualRanges({ places }: Manual): string {
  return [...new Set(places.map((place) => MANUAL_REASONS[place.reason].cell(place)))].join('、')
}

function describePackages(names: string[]): string[] {
  return names.length > 2 ? [`${String(names.length)} 个包`] : names
}

export function formatList(data: ListData, extractable: number, style: UpdateStyle): string {
  const { paint } = style
  const { manual, ignored, updates } = data
  const pick = (status: Update['status']): Update[] =>
    updates.filter((update) => update.status === status)
  const compatible = pick('compatible')
  const hints = [
    ...(compatible.length > 0 ? [`升级不跨大版本的：${ruleoCommand()} deps update --minor`] : []),
    ...(updates.some(({ status }) => status !== 'blocked')
      ? [`升级其中几个：${ruleoCommand()} deps update <依赖名…>`]
      : []),
    ...(extractable > 0
      ? [
          `${String(extractable)} 个依赖在几个包里重复写了版本，可以提取到 catalog：${ruleoCommand()} deps catalog`,
        ]
      : []),
    ...(ignored.length > 0 ? [`没有查 ignoreDependencies 里的：${ignored.join('、')}`] : []),
  ]
  const sections = [
    ...updateSection('可以直接升', compatible, style),
    ...updateSection('大版本，升之前看 changelog', pick('major'), style),
    ...updateSection('暂时不能升', pick('blocked'), style),
    ...section(
      '要手动改',
      manual.map((item) => [item.name, manualRanges(item), `最新 ${item.latest}`]),
      paint,
    ),
  ]
  const body = sections.length === 0 ? ['依赖都是最新的。'] : sections
  return [...body, ...(hints.length === 0 ? [] : [hints.join('\n')])].join('\n\n')
}

export function formatUpdated(
  updated: readonly Update[],
  blocked: readonly Update[],
  style: UpdateStyle,
): string {
  if (updated.length === 0 && blocked.length === 0) return '没有要升级的。'
  return [
    ...updateSection('升级了', updated, style),
    ...updateSection('跳过，暂时不能升', blocked, style),
    ...(updated.length > 0 ? [`接着跑一遍检查：${ruleoCommand()} check`] : []),
  ].join('\n\n')
}

/** 版本一致时写一个；不一致时写清楚各包是什么、会统一成什么 */
export function describeRanges({ uses, range, catalog, consistent }: Candidate): string {
  if (consistent) return range
  const ranges = new Set(uses.map((use) => use.range))
  const written = [...ranges].join('、')
  return `${written}${catalog === undefined ? '' : `（catalog 是 ${catalog}）`} → ${range}`
}

function candidateRows(candidates: readonly Candidate[]): string[][] {
  return candidates.map((candidate) => [
    candidate.name,
    describeRanges(candidate),
    describePackages([...new Set(candidate.uses.map((use) => use.package))]).join('、'),
  ])
}

export function formatCatalog(
  extracted: readonly Candidate[],
  candidates: readonly Candidate[],
  paint: Paint,
): string {
  if (extracted.length === 0 && candidates.length === 0) {
    return '没有要提取的：没有哪个依赖在两个以上的包里直接写了版本。'
  }
  const consistent = candidates.filter((candidate) => candidate.consistent)
  const mixed = candidates.filter((candidate) => !candidate.consistent)
  // 刚提取过的不再重复怎么提取：剩下的是使用者没选的，或版本不一致的
  const hints = [
    ...(extracted.length === 0 && consistent.length > 0
      ? [`提取其中几个：${ruleoCommand()} deps catalog <依赖名…>；提取全部版本一致的：--all`]
      : []),
    ...(mixed.length > 0 ? ['版本不一致的，加 --highest 统一成最高的那个'] : []),
  ]
  return [
    ...section('提取到 catalog', candidateRows(extracted), paint),
    ...section('可以提取，版本一致', candidateRows(consistent), paint),
    ...section('可以提取，但版本不一致', candidateRows(mixed), paint),
    ...(hints.length === 0 ? [] : [hints.join('\n')]),
  ].join('\n\n')
}
