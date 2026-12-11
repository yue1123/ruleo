/**
 * 读取版本号（离项目根目录最近的 package.json）、构建时间、git commit。
 */

import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'

export interface AppMetadata {
  version: string
  buildTime: string
  commit?: string
}

/** 从 `root` 往上找最近的 package.json：`root` 可能是 src/ 这样的子目录 */
function findPackageJson(root: string): string | undefined {
  let directory = root
  for (;;) {
    const candidate = path.join(directory, 'package.json')
    if (existsSync(candidate)) return candidate
    const parent = path.dirname(directory)
    if (parent === directory) return undefined
    directory = parent
  }
}

function readVersion(root: string): string {
  const file = findPackageJson(root)
  if (file === undefined) return '0.0.0'
  try {
    const packageJson = JSON.parse(readFileSync(file, 'utf8')) as { version?: unknown }
    return typeof packageJson.version === 'string' ? packageJson.version : '0.0.0'
  } catch {
    return '0.0.0'
  }
}

/** 不在 git 仓库里（如从压缩包构建）时拿不到，省略这个字段 */
function readCommit(root: string): string | undefined {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return undefined
  }
}

export function readMetadata(root: string): AppMetadata {
  const commit = readCommit(root)
  return {
    version: readVersion(root),
    buildTime: new Date().toISOString(),
    ...(commit && { commit }),
  }
}
