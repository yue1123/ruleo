/** 读 package.json 的字段 */

import { isRecord } from '../../index.ts'

/** 一个版本的 package.json 里，决定能不能装在一起的部分 */
export interface Requirements {
  version: string
  peers: Record<string, string>
  /** engines.node */
  node?: string
}

/** 从 package.json（或 registry 给的同样的字段）取出要求 */
export function requirementsOf(manifest: Record<string, unknown>, version: string): Requirements {
  const { engines, peerDependencies } = manifest
  const { node } = stringEntries(engines)
  return { version, peers: stringEntries(peerDependencies), ...(node !== undefined && { node }) }
}

/** package.json 的一个字段里，值是字符串的那些；字段没写、写错了是空的 */
export function stringEntries(value: unknown): Record<string, string> {
  const entries = Object.entries(isRecord(value) ? value : {}).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string',
  )
  return Object.fromEntries(entries)
}
