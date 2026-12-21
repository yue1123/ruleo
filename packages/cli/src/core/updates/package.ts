/**
 * ruleo 自己的地址：文档站（`package.json` 的 `homepage`）和新建 issue 的页面（`bugs.url`）。
 * 只读包自己 `package.json` 里的标准字段：部署了文档站、定了仓库以后改那里，不用环境变量或 `ruleo.config.ts`。
 * 没写、是空的、不是 http(s) 地址都当成没配：这时不输出链接，也不猜一个（如本机的文档站）。
 */

import path from 'node:path'
import { readFileSync } from 'node:fs'

import type { RuleoLinks } from '../../api/context.ts'

import { NO_LINKS } from '../errors.ts'
import { isRecord } from '../../api/guards.ts'

/** 包自己的 package.json 里用到的部分 */
export interface OwnPackage {
  name: string
  version: string
  links: RuleoLinks
}

/** 找不到、读不出时用的 */
const FALLBACK: OwnPackage = { name: '@ruleo/cli', version: '0.0.0', links: NO_LINKS }

const cache = new Map<string, OwnPackage>()

/**
 * 包目录是入口脚本（`self.script`：src/bin.ts 或 dist/bin.mjs）往上两级，和 updates 认版本用的是同一个。
 * 往上找到的第一个 package.json 就是包自己的。一次运行只读一次：版本、报错的文档链接、ruleo bug 共用
 */
export function ownPackage(script: string): OwnPackage {
  const directory = path.dirname(path.dirname(script))
  const cached = cache.get(directory) ?? readOwnPackage(directory)
  cache.set(directory, cached)
  return cached
}

/** `start` 起往上找；测试里从临时目录开始 */
export function readOwnPackage(start: string): OwnPackage {
  for (let directory = start; ; directory = path.dirname(directory)) {
    const manifest = readManifest(path.join(directory, 'package.json'))
    if (manifest !== undefined) {
      const bugs = isRecord(manifest.bugs) ? manifest.bugs.url : manifest.bugs
      return {
        name: typeof manifest.name === 'string' ? manifest.name : FALLBACK.name,
        version: typeof manifest.version === 'string' ? manifest.version : FALLBACK.version,
        links: { homepage: webAddress(manifest.homepage), issues: issuesAddress(bugs) },
      }
    }
    if (directory === path.dirname(directory)) return FALLBACK
  }
}

function readManifest(file: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(readFileSync(file, 'utf8'))
    return isRecord(value) ? value : undefined
  } catch {
    return undefined
  }
}

function webAddress(value: unknown): string | undefined {
  if (typeof value !== 'string' || !/^https?:\/\/[^/\s]+/iu.test(value.trim())) return undefined
  return value.trim().replace(/\/+$/u, '')
}

/** `bugs.url` 照 npm 的习惯常写成 `…/issues`：去掉它，按仓库地址记 */
function issuesAddress(value: unknown): string | undefined {
  return webAddress(value)
    ?.replace(/\/-\/issues$|\/issues$/u, '')
    .replace(/\.git$/u, '')
}
