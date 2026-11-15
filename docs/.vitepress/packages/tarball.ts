/**
 * 解压 npm 包的 tarball（.tgz），取出其中的普通文件。
 *
 * npm 打包的文件都在 `package/` 目录下，格式是 ustar，长路径用 pax 扩展头（`x`）记录；
 * 这里只处理这两种情况，够读 package.json 和 README，不为此引入依赖。
 */

import { gunzipSync } from 'node:zlib'

const BLOCK = 512

/** 读 header 中以 NUL 结尾的字符串字段 */
function field(header: Buffer, start: number, length: number): string {
  const end = header.indexOf(0, start)
  return header.toString('utf8', start, end === -1 || end > start + length ? start + length : end)
}

/** pax 扩展头：若干条 `<长度> <键>=<值>\n` */
function paxPath(body: Buffer): string | undefined {
  for (const line of body.toString('utf8').split('\n')) {
    const match = /^\d+ path=(.*)$/.exec(line)
    if (match) return match[1]
  }
  return undefined
}

/** 返回 tarball 中全部普通文件：路径（如 `package/README.md`）→ 内容 */
export function extractTarball(tgz: Uint8Array): Map<string, Buffer> {
  const tar = gunzipSync(tgz)
  const files = new Map<string, Buffer>()
  let offset = 0
  let nextPath: string | undefined

  while (offset + BLOCK <= tar.length) {
    const header = tar.subarray(offset, offset + BLOCK)
    const name = field(header, 0, 100)
    // 两个全零块表示结束
    if (name === '') break

    const size = Number.parseInt(field(header, 124, 12).trim() || '0', 8)
    const type = field(header, 156, 1)
    const prefix = field(header, 345, 155)
    const body = tar.subarray(offset + BLOCK, offset + BLOCK + size)
    offset += BLOCK + Math.ceil(size / BLOCK) * BLOCK

    if (type === 'x') {
      nextPath = paxPath(body)
      continue
    }
    const path = nextPath ?? (prefix ? `${prefix}/${name}` : name)
    nextPath = undefined
    // '0' 和旧格式的 '' 是普通文件；目录、链接等跳过
    if (type === '0' || type === '') files.set(path, Buffer.from(body))
  }
  return files
}

export interface PackageContents {
  /** package.json 的内容 */
  manifest: Record<string, unknown>
  /** README 的 Markdown 原文；包里没有 README 时为 undefined */
  readme: string | undefined
  /** 包内的文件数 */
  fileCount: number
  /** 解包后的总字节数 */
  unpackedSize: number
}

function totalSize(files: Map<string, Buffer>): number {
  let total = 0
  for (const file of files.values()) total += file.length
  return total
}

/** 从 tarball 中读 package.json 和 README（文件名不区分大小写，取 package/ 目录下的第一个） */
export function readPackageContents(tgz: Uint8Array, label: string): PackageContents {
  const files = extractTarball(tgz)
  const manifestFile = files.get('package/package.json')
  if (!manifestFile) {
    throw new Error(`${label} 的 tarball 中没有 package/package.json，包可能已损坏，请重新发布`)
  }
  let readmePath: string | undefined
  for (const path of files.keys()) {
    const isReadme = /^package\/readme(?:\.(?:md|markdown))?$/i.test(path)
    if (isReadme && (readmePath === undefined || path < readmePath)) readmePath = path
  }
  return {
    manifest: JSON.parse(manifestFile.toString('utf8')) as Record<string, unknown>,
    readme: readmePath === undefined ? undefined : files.get(readmePath)?.toString('utf8'),
    fileCount: files.size,
    unpackedSize: totalSize(files),
  }
}
