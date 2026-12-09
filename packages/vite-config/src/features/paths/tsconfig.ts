/**
 * 读取项目根目录的 tsconfig（含 `references` 引用的项目）里写的 `paths`。
 */

import type { TsConfigJsonResolved } from 'get-tsconfig'

import path from 'node:path'
import { statSync, existsSync } from 'node:fs'
import { getTsconfig, parseTsconfig } from 'get-tsconfig'

/** `paths` 里的一项，`tsconfigPath` 是写着它的 tsconfig（`extends` 合并后的那个文件） */
export interface PathsEntry {
  key: string
  targets: string[]
  tsconfigPath: string
}

function collectEntries(
  tsconfigPath: string,
  seen: Set<string>,
  parsed?: TsConfigJsonResolved,
): PathsEntry[] {
  if (seen.has(tsconfigPath)) return []
  seen.add(tsconfigPath)
  const config = parsed ?? parseTsconfig(tsconfigPath)
  const entries = Object.entries(config.compilerOptions?.paths ?? {}).map(([key, targets]) => ({
    key,
    targets,
    tsconfigPath,
  }))
  const references = config.references ?? []
  for (const reference of references) {
    let referencePath = path.resolve(path.dirname(tsconfigPath), reference.path)
    if (existsSync(referencePath) && statSync(referencePath).isDirectory()) {
      referencePath = path.join(referencePath, 'tsconfig.json')
    }
    if (existsSync(referencePath)) entries.push(...collectEntries(referencePath, seen))
  }
  return entries
}

/** 根目录的 tsconfig（含 references）里所有的 `paths` 项 */
export function tsconfigPathsEntries(root: string): PathsEntry[] {
  const found = getTsconfig(root)
  // getTsconfig 已经解析过根目录的 tsconfig，直接用，不再读一遍
  return found ? collectEntries(found.path, new Set(), found.config) : []
}
