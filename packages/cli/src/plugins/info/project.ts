/** 单项 `info.project`：仓库形态和每个包。只读 package.json 和 turbo.json 在不在，不调用任何工具 */

import path from 'node:path'
import { existsSync } from 'node:fs'

import type { Style } from './style.ts'
import type { ProjectInfo } from './types.ts'

import { createStyle } from './style.ts'
import { defineRun } from '../../index.ts'
import { detectFramework } from './framework.ts'
import { wrapWords, LINE_WIDTH, formatTable } from './layout.ts'

const TURBO_CONFIG_FILES = ['turbo.json', 'turbo.jsonc']

export const run = defineRun(async ({ root, mode, workspace }) => {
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
  return { ok: true, data, text: formatProject(data, createStyle(mode.color)) }
})

function nodeRange(engines: unknown): string | undefined {
  if (typeof engines !== 'object' || engines === null || !('node' in engines)) return undefined
  return typeof engines.node === 'string' ? engines.node : undefined
}

const SEPARATOR = ' · '

/** 一行概况，再是「包」「脚本」两张窄表：脚本单独一张，放在同一张表里行太长。没有脚本的包不进「脚本」表 */
function formatProject(
  { monorepo, turbo, packageManager, node, packages }: ProjectInfo,
  style: Style,
): string {
  const children = packages.filter((item) => item.dir !== '.').length
  const summary = [
    monorepo ? 'monorepo' : '单包项目',
    monorepo ? `${String(children)} 个子包` : undefined,
    // corepack 写的带完整性哈希（pnpm@10.18.1+sha512.…），一百多个字符，给人看的这一行不要；data 里是原值
    packageManager?.split('+', 1)[0],
    turbo ? 'Turborepo' : undefined,
    node === undefined ? undefined : `Node ${node}`,
  ].filter((part) => part !== undefined)
  const lines = [
    '',
    ...wrapWords(summary, LINE_WIDTH - 2, SEPARATOR).map(
      (line) => `  ${line.replaceAll(SEPARATOR, () => style.muted(SEPARATOR))}`,
    ),
    '',
    `  ${style.title('包')}`,
    formatTable(
      packages.map((item) => [item.dir, item.name, item.framework ?? '']),
      { indent: 4, paint: [style.key, undefined, style.good] },
    ),
  ]
  const scripted = packages.filter((item) => item.scripts.length > 0)
  if (scripted.length > 0) {
    lines.push(
      '',
      `  ${style.title('脚本')}`,
      formatTable(
        scripted.map((item) => [item.dir, item.scripts.join(' ')]),
        { indent: 4, paint: [style.key] },
      ),
    )
  }
  return lines.join('\n')
}
