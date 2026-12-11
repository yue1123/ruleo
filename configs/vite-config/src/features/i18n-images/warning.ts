/**
 * 多语言图片缺图警告的排版：开头一行汇总哪个语言缺几张，下面按目录树列出缺的图。
 *
 * - 同一层目录在前、文件在后；只有一个子目录的目录合并成一行（`checkout/pay`），整条只有一张图时直接写完整路径
 * - 语言之间空一行（竖线不断）；目录不写结尾的 `/`，缺的文件名标黄，一眼看到要补哪些
 * - 颜色用 picocolors，和 Vite 自己的日志同一套判断（`NO_COLOR`、`FORCE_COLOR`、`CI`、stdout 是不是终端）：Vite 的标签有颜色时这里也有
 */

import pc from 'picocolors'

import { PLUGIN_NAME } from './options.ts'
import { compareStrings } from '../../shared/files.ts'

/** 一个语言缺的图 */
export interface MissingImages {
  /** 语言目录名原样（`zh-TW`） */
  lang: string
  /** 缺的图，按默认语言里的相对路径（`home/hero.png`） */
  files: string[]
}

/** 用到的颜色；测试传 `createColors(false)` 只比对文字 */
type Colors = Pick<typeof pc, 'bold' | 'dim' | 'yellow'>

/** 有子节点的是目录：节点都是从图片路径建出来的，叶子一定是文件 */
interface TreeNode {
  children: TreeNode[]
  label: string
}

const isDirectory = (node: TreeNode): boolean => node.children.length > 0

/** 把相对路径挂成目录树：同一个目录合成一个节点，单链目录合并，目录在前、文件在后 */
function pathsToTree(files: readonly string[]): TreeNode[] {
  const root: TreeNode[] = []
  for (const file of files) {
    let level = root
    for (const label of file.split('/')) {
      let node = level.find((child) => child.label === label)
      if (node === undefined) {
        node = { children: [], label }
        level.push(node)
      }
      level = node.children
    }
  }
  return tidy(root)
}

/** 先按合并前的类型排序（`home/` 下只有一张图、合并成 `home/hero.png` 后仍排在目录这组），再合并单链目录 */
function tidy(nodes: readonly TreeNode[]): TreeNode[] {
  return nodes
    .toSorted(
      (a, b) => Number(isDirectory(b)) - Number(isDirectory(a)) || compareStrings(a.label, b.label),
    )
    .map((node) => {
      let merged = node
      while (merged.children.length === 1) {
        const [only] = merged.children as [TreeNode]
        merged = { children: only.children, label: `${merged.label}/${only.label}` }
      }
      return { children: tidy(merged.children), label: merged.label }
    })
}

/** 没有缺图时返回 `undefined` */
export function formatMissingImages(
  missing: readonly MissingImages[],
  directory: string,
  defaultLang: string,
  colors: Colors = pc,
): string | undefined {
  if (missing.length === 0) return undefined
  const lines = [directory]
  /** 第一层是语言：加粗，语言之间空一行（只有竖线）；下面是目录（原样）和缺的文件（文件名标黄） */
  const walk = (nodes: readonly TreeNode[], indent: string, isLangLevel: boolean): void => {
    for (const [index, node] of nodes.entries()) {
      const isLast = index === nodes.length - 1
      if (isLangLevel && index > 0) lines.push(colors.dim('│'))
      let label = node.label
      if (isLangLevel) label = colors.bold(label)
      else if (!isDirectory(node)) {
        const slash = label.lastIndexOf('/') + 1
        label = `${label.slice(0, slash)}${colors.yellow(label.slice(slash))}`
      }
      lines.push(`${colors.dim(`${indent}${isLast ? '└─' : '├─'} `)}${label}`)
      walk(node.children, `${indent}${isLast ? ' '.repeat(3) : '│  '}`, false)
    }
  }
  walk(
    missing.map(({ files, lang }) => ({ children: pathsToTree(files), label: lang })),
    '',
    true,
  )
  const summary = missing
    .map(({ files, lang }) => `${colors.bold(lang)} 缺 ${files.length} 张`)
    .join('，')
  return `[${PLUGIN_NAME}] ${summary}，这些语言下显示默认语言 ${defaultLang} 的图：\n${lines.join('\n')}`
}
