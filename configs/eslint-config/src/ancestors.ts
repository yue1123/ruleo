import path from 'node:path'

/** `directory` 和它的所有上级目录，由近到远 */
export function ancestors(directory: string): string[] {
  const current = path.resolve(directory)
  const parent = path.dirname(current)
  return parent === current ? [current] : [current, ...ancestors(parent)]
}
