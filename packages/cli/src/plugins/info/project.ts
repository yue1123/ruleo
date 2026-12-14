/** 单项 `info.project`：仓库形态和每个包。只读 package.json 和 turbo.json 在不在，不调用任何工具 */

import path from 'node:path'
import { existsSync } from 'node:fs'

import type { ProjectInfo } from './types.ts'

import { formatTable } from './table.ts'
import { defineRun } from '../../index.ts'
import { detectFramework } from './framework.ts'

const TURBO_CONFIG_FILES = ['turbo.json', 'turbo.jsonc']

export const run = defineRun(async ({ root, workspace }) => {
  const packages = await workspace.packages()
  const manifest = packages.find((item) => item.dir === '.')?.manifest ?? {}
  const { packageManager } = manifest
  const node = nodeRange(manifest.engines)
  const data: ProjectInfo = {
    monorepo: packages.some((item) => item.dir !== '.'),
    turbo: TURBO_CONFIG_FILES.some((name) => existsSync(path.join(root, name))),
    ...(typeof packageManager === 'string' && { packageManager }),
    ...(node !== undefined && { node }),
    packages: packages.map((item) => {
      const framework = detectFramework(item)
      return {
        name: item.name,
        dir: item.dir,
        ...(framework !== undefined && { framework }),
        scripts: Object.keys(item.scripts),
      }
    }),
  }
  return { ok: true, data, text: formatProject(data) }
})

function nodeRange(engines: unknown): string | undefined {
  if (typeof engines !== 'object' || engines === null || !('node' in engines)) return undefined
  return typeof engines.node === 'string' ? engines.node : undefined
}

function formatProject({ monorepo, turbo, packageManager, node, packages }: ProjectInfo): string {
  const children = packages.filter((item) => item.dir !== '.').length
  const summary = [
    monorepo ? `monorepo（${String(children)} 个子包）` : '单包项目',
    packageManager,
    turbo ? 'Turborepo' : undefined,
    node === undefined ? undefined : `Node ${node}`,
  ].filter((part) => part !== undefined)
  const rows = [
    ['目录', '包名', '框架', '脚本'],
    ...packages.map((item) => [
      item.dir,
      item.name,
      item.framework ?? '-',
      item.scripts.join(' ') || '-',
    ]),
  ]
  return `  ${summary.join('，')}\n${formatTable(rows, 2)}`
}
