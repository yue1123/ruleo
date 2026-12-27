/** 包列表页列哪些包：仓库里 configs/ 和 packages/ 下要发布的包，不用另外维护名单 */

import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { existsSync, readdirSync, readFileSync } from 'node:fs'

/** docs/ 目录 */
export const DOCS_ROOT = fileURLToPath(new URL('../..', import.meta.url))

export function publicPackageNames(): string[] {
  return ['configs', 'packages']
    .flatMap((parent) => {
      const directory = join(DOCS_ROOT, '..', parent)
      return readdirSync(directory).map((name) => join(directory, name, 'package.json'))
    })
    .filter((file) => existsSync(file))
    .map((file) => JSON.parse(readFileSync(file, 'utf8')) as { name: string; private?: boolean })
    .filter((manifest) => manifest.private !== true)
    .map((manifest) => manifest.name)
}

/** 是否在 CI 中：CI 里读不到包的数据要让构建失败，避免部署一个空列表 */
export function isCI(): boolean {
  return Boolean(process.env.CI)
}
