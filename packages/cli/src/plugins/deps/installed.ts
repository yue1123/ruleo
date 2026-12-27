/** 读 node_modules 里现在装的版本 */

import path from 'node:path'
import { readFileSync } from 'node:fs'

import type { Requirements } from './manifest.ts'
import type { Declaration } from './declarations.ts'

import { isRecord } from '../../index.ts'
import { requirementsOf } from './manifest.ts'

export type InstalledReader = (declaration: Declaration) => Requirements | undefined

/** 读一处写的依赖现在装的版本，同一个文件只读一次 */
export function installedReader(root: string): InstalledReader {
  const cached = new Map<string, Requirements | undefined>()
  return ({ name, owner }) => {
    // 和 Node 一样往上找：nodeLinker 是 hoisted 时都装在根目录
    for (let directory = owner.path; ; directory = path.dirname(directory)) {
      const file = path.join(directory, 'node_modules', name, 'package.json')
      if (!cached.has(file)) cached.set(file, readRequirements(file))
      const found = cached.get(file)
      if (found !== undefined || directory === root || path.dirname(directory) === directory) {
        return found
      }
    }
  }
}

function readRequirements(file: string): Requirements | undefined {
  try {
    const manifest: unknown = JSON.parse(readFileSync(file, 'utf8'))
    if (!isRecord(manifest) || typeof manifest.version !== 'string') return undefined
    return requirementsOf(manifest, manifest.version)
  } catch {
    return undefined
  }
}
