/** 在地图里搜索：名字、说明、清单和文档标题都算 */

import type { NodeView } from './types'

import { fullName } from './names'

function searchText(node: NodeView): string {
  const facts = (node.facts ?? []).flatMap((fact) => [fact.label, ...fact.items])
  const links = node.links.map((link) => link.text)
  return [
    fullName(node),
    node.caption,
    node.summary,
    node.path,
    ...(node.aliases ?? []),
    ...facts,
    ...links,
  ]
    .join(' ')
    .toLowerCase()
}

/** 每个词都要出现；名字里就有第一个词的排前面。没写搜索词时返回 undefined */
export function searchNodes(nodes: NodeView[], query: string): NodeView[] | undefined {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const [first] = words
  if (first === undefined) return undefined
  const found = nodes.filter((node) => {
    const text = searchText(node)
    return words.every((word) => text.includes(word))
  })
  const isNamed = (node: NodeView): boolean => fullName(node).toLowerCase().includes(first)
  return [...found.filter((node) => isNamed(node)), ...found.filter((node) => !isNamed(node))]
}
