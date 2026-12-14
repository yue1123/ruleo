/**
 * 单项 `info.layers`：每个配了依赖检查的包一张分层表（层、目录、放什么、可以引用谁、目录建了没有），
 * 加上分层以外的目录约定。数据来自项目的依赖检查配置，怎么读见 depcruise.ts。
 */

import path from 'node:path'
import { existsSync } from 'node:fs'

import type { LayerInfo, LayersInfo, PackageLayers } from './types.ts'

import { formatTable } from './table.ts'
import { defineRun } from '../../index.ts'
import { findConfigFile, describePackage } from './depcruise.ts'

export const run = defineRun(async ({ workspace }) => {
  const packages = await workspace.packages()
  const described: PackageLayers[] = []
  for (const target of packages) {
    const config = findConfigFile(target)
    if (config === undefined) continue
    // 有意一个一个读：第一个读不出来的就报错，报错里写的是它
    const { framework, sourceDirectory, layers, conventions } = await describePackage(
      target,
      config,
    )
    described.push({
      name: target.name,
      dir: target.dir,
      config,
      framework,
      sourceDirectory,
      layers: layers.map(({ name, directories, description, canImport, customized }) => ({
        name,
        directories: directories.map((directory) => ({
          path: directory,
          exists: existsSync(path.join(target.path, directory)),
        })),
        description,
        canImport,
        ...(customized !== undefined && { customized }),
      })),
      conventions,
    })
  }
  if (described.length === 0) {
    const skipped = '没有包配了依赖检查（包目录下没有 .dependency-cruiser.*）'
    const data: LayersInfo = { skipped, packages: [] }
    return { ok: true, data, text: `  跳过：${skipped}` }
  }
  const data: LayersInfo = { packages: described }
  return { ok: true, data, text: described.map((item) => formatPackage(item)).join('\n') }
})

function formatPackage(item: PackageLayers): string {
  const where = item.dir === '.' ? `根目录（${item.name}）` : `${item.dir}（${item.name}）`
  const lines = [
    `  ${where}：${item.framework} 预设，源码目录 ${item.sourceDirectory}，配置 ${item.config}`,
    formatTable(
      [
        ['层', '目录', '放什么', '可以引用'],
        ...item.layers.map((layer) => [
          layer.name,
          formatDirectories(layer),
          layer.description,
          layer.canImport.join(' ') || '（不能引用其他层）',
        ]),
      ],
      4,
    ),
  ]
  const customized = item.layers.flatMap((layer) => layer.customized ?? [])
  if (customized.length > 0) {
    lines.push(
      `    注意：${customized.join('、')} 被配置里 forbidden 的同名规则替换了，对应的层实际能引用谁以那几条规则为准。`,
    )
  }
  if (item.conventions.length > 0) {
    lines.push('    其他约定：')
    for (const convention of item.conventions) {
      lines.push(`      ${convention.paths.join('  ')}`, `        ${convention.description}`)
    }
  }
  return lines.join('\n')
}

/** 建了的目录直接写；有别名时只写建了的那个（照着用）；都没建时全部列出，标明还没建 */
function formatDirectories({ directories }: LayerInfo): string {
  const existing = directories.filter((directory) => directory.exists)
  if (existing.length > 0) return existing.map((directory) => `${directory.path}/`).join(' ')
  return `${directories.map((directory) => `${directory.path}/`).join(' 或 ')}（还没建）`
}
