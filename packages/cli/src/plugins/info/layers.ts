/**
 * 单项 `info.layers`：每个配了依赖检查的包一张分层表（层、目录、放什么、可以引用谁、目录建了没有），
 * 加上分层以外的目录约定。数据来自项目的依赖检查配置，怎么读见 depcruise.ts。
 */

import path from 'node:path'
import { existsSync } from 'node:fs'

import type { Style } from './style.ts'
import type { LayerInfo, LayersInfo, PackageLayers } from './types.ts'

import { createStyle } from './style.ts'
import { defineRun } from '../../index.ts'
import { findConfigFile, describePackage } from './depcruise.ts'
import { wrapText, wrapWords, LINE_WIDTH, formatTable } from './layout.ts'

/** 配置不是共享包生成的：手写的配置是合法的用法，不算错，只是读不出分层 */
const NOT_PRESET =
  '这份配置不是用 @ruleo/depcruise-config 的 defineConfig(...) 生成的（手写的、JSON、展开后重新拼的都读不出来），分层以这个文件为准'

export const run = defineRun(async ({ mode, workspace }) => {
  const packages = await workspace.packages()
  const described: PackageLayers[] = []
  const unreadable: NonNullable<LayersInfo['unreadable']> = []
  for (const target of packages) {
    const config = findConfigFile(target)
    if (config === undefined) continue
    // 有意一个一个读：加载失败的直接报错，报错里写的是它
    const description = await describePackage(target, config)
    if (description === undefined) {
      unreadable.push({ name: target.name, dir: target.dir, config, reason: NOT_PRESET })
      continue
    }
    const { framework, sourceDirectory, layers, conventions, extraRules } = description
    described.push({
      name: target.name,
      dir: target.dir,
      config,
      framework,
      sourceDirectory,
      layers: layers.map(({ name, directories, description: purpose, canImport, customized }) => ({
        name,
        directories: directories.map((directory) => ({
          path: directory,
          exists: existsSync(path.join(target.path, directory)),
        })),
        description: purpose,
        canImport,
        ...(customized !== undefined && { customized }),
      })),
      conventions: conventions.map((convention) => ({
        ...convention,
        paths: convention.paths.flatMap((pattern) => existingVariants(target.path, pattern)),
      })),
      ...(extraRules !== undefined && { extraRules }),
    })
  }
  if (described.length === 0 && unreadable.length === 0) {
    const skipped = '没有包配了依赖检查（包目录下没有 .dependency-cruiser.*）'
    const data: LayersInfo = { skipped, packages: [] }
    return { ok: true, data, text: `  跳过：${skipped}` }
  }
  const data: LayersInfo = { packages: described, ...(unreadable.length > 0 && { unreadable }) }
  const style = createStyle(mode.color)
  // 每个包一块，块之间、和上面的状态行之间都空一行
  const blocks = [
    ...described.map((item) => formatPackage(item, style)),
    ...unreadable.map((item) =>
      [
        ...formatHeading(item, style),
        ...wrapText(`读不出分层（${item.config}）：${item.reason}`, LINE_WIDTH - 2).map(
          (line) => `  ${style.muted(line)}`,
        ),
      ].join('\n'),
    ),
  ]
  return { ok: true, data, text: blocks.map((block) => `\n${block}`).join('\n') }
})

/** 路径里用 `{a,b}` 写了几种写法的（入口文件的扩展名）：包里有哪个就写哪个，都没有时原样留着 */
function existingVariants(root: string, pattern: string): string[] {
  const [, before, choices, after] = /^([^{}]*)\{([^{}]+)\}([^{}]*)$/u.exec(pattern) ?? []
  if (before === undefined || choices === undefined || after === undefined) return [pattern]
  const existing = choices
    .split(',')
    .map((choice) => `${before}${choice}${after}`)
    .filter((file) => existsSync(path.join(root, file)))
  return existing.length > 0 ? existing : [pattern]
}

const SEPARATOR = ' · '

/** 一个包的第一行：目录和包名，放不下时在分隔处折行 */
function formatHeading(item: { dir: string; name: string }, style: Style): string[] {
  const where = item.dir === '.' ? '根目录' : item.dir
  return wrapWords([where, item.name], LINE_WIDTH - 2, SEPARATOR).map(
    (line, index) =>
      `  ${(index === 0 ? line.replace(where, () => style.title(where)) : line).replaceAll(SEPARATOR, () => style.muted(SEPARATOR))}`,
  )
}

const NOT_CREATED = '（还没建）'
const CANNOT_IMPORT = '不能引用其他层'
const ARROW = '→'

/** 两行抬头，再是「分层」「可以引用」「其他约定」三块：一张宽表放不进一行，拆成几张窄的 */
function formatPackage(item: PackageLayers, style: Style): string {
  const facts = [
    `${item.framework} 预设`,
    `源码目录 ${item.sourceDirectory}`,
    `配置 ${item.config}`,
  ]
  const lines = [
    ...formatHeading(item, style),
    ...wrapWords(facts, LINE_WIDTH - 2, SEPARATOR).map((line) => `  ${style.muted(line)}`),
    '',
    `  ${style.title('分层')}`,
    formatTable(
      item.layers.map((layer) => [layer.name, formatDirectories(layer), layer.description]),
      {
        indent: 4,
        paint: [
          style.key,
          (cell) => cell.replace(NOT_CREATED, () => style.warn(NOT_CREATED)),
          style.muted,
        ],
      },
    ),
    '',
    `  ${style.title('可以引用')}`,
    formatTable(
      item.layers.map((layer) => [
        layer.name,
        `${ARROW} ${layer.canImport.join(' ') || CANNOT_IMPORT}`,
      ]),
      {
        indent: 4,
        paint: [
          style.key,
          (line) =>
            line.endsWith(CANNOT_IMPORT)
              ? style.muted(line)
              : line.replace(ARROW, () => style.muted(ARROW)),
        ],
      },
    ),
  ]
  // 读不出含义的改动不猜，写明让读的人去看配置
  const customized = item.layers.flatMap((layer) => layer.customized ?? [])
  const notes = [
    customized.length > 0 &&
      `注意：${customized.join('、')} 在配置里改过（forbidden 里整条替换，或 rules 里加了 exclude 例外），对应的层实际能引用谁以配置为准。`,
    item.extraRules !== undefined &&
      `注意：配置的 forbidden 里另加了规则 ${item.extraRules.join('、')}，上面没有算进去，它们限制了什么以配置为准。`,
  ].filter((note) => note !== false)
  for (const note of notes) {
    lines.push(...wrapText(note, LINE_WIDTH - 4).map((line) => `    ${style.warn(line)}`))
  }
  if (item.conventions.length > 0) {
    lines.push('', `  ${style.title('其他约定')}`)
    for (const convention of item.conventions) {
      lines.push(
        ...wrapWords(convention.paths, LINE_WIDTH - 4, '  ').map((line) => `    ${line}`),
        ...wrapText(convention.description, LINE_WIDTH - 6).map(
          (line) => `      ${style.muted(line)}`,
        ),
      )
    }
  }
  return lines.join('\n')
}

/** 建了的目录直接写；有别名时只写建了的那个（照着用）；都没建时全部列出，标明还没建 */
function formatDirectories({ directories }: LayerInfo): string {
  const existing = directories.filter((directory) => directory.exists)
  if (existing.length > 0) return existing.map((directory) => `${directory.path}/`).join(' ')
  return `${directories.map((directory) => `${directory.path}/`).join(' 或 ')}${NOT_CREATED}`
}
