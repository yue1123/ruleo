/** 画布上现在画的是什么：思维导图，或者一个完整的项目。两者的节点、关系和排法不同，其余操作都一样 */

import type { Box } from './sizes'
import type { IsOpen } from './file-tree'
import type { TreeEntry } from './layout'
import type { MapData, EdgeView, NodeView, ProjectView } from './types'

import { isFileTree } from './file-tree'
import { indexTree, layoutTree } from './layout'
import { indexProject, layoutProject, PROJECT_BULGE } from './project-layout'

interface Scene {
  nodes: NodeView[]
  edges: EdgeView[]
  /** 正在看这个节点时要画的关系 */
  edgesOf: (id: string) => EdgeView[]
  /** 图上的每一项，收起来的也在。项目里的 id 是路径，和节点的 id 不同 */
  entries: Map<string, TreeEntry>
  /** 节点画在哪一项上 */
  itemIds: Map<string, string>
  /** 排在同一列的节点之间，线最多往外绕多远 */
  maxBulge: number
  /** 一开始展开的 */
  initialOpened: string[]
  /** 「全部展开」要打开的 */
  groupIds: string[]
  layout: (isOpen: IsOpen) => Map<string, Box>
}

function itemIdsOf(entries: ReadonlyMap<string, TreeEntry>): Map<string, string> {
  return new Map(
    Array.from(entries, ([id, { item }]): [string, string][] =>
      item.node === undefined ? [] : [[item.node, id]],
    ).flat(),
  )
}

function edgesAt(edges: EdgeView[], id: string): EdgeView[] {
  return edges.filter((edge) => edge.from === id || edge.to === id)
}

/** 看整个项目时：里面每个文件和外面的关系都算它的，文件之间的不算 */
function edgesAround(
  edges: EdgeView[],
  { id, files }: ProjectView,
  projectOf: ReadonlyMap<string, string | undefined>,
): EdgeView[] {
  const root = files.node!
  const isInside = (node: string): boolean => projectOf.get(node) === id
  return edges
    .filter((edge) => isInside(edge.from) !== isInside(edge.to))
    .map((edge) => (isInside(edge.from) ? { ...edge, from: root } : { ...edge, to: root }))
}

/** 思维导图里也有两个完整的项目：文件是项目自己的节点，共享包、关卡和命令就是图上已有的那些 */
export function mapScene(data: MapData): Scene {
  const { tree, projects } = data
  const entries = indexTree(tree)
  const nodes = [
    ...data.nodes,
    ...projects.flatMap((project) => project.nodes.filter((node) => node.project !== undefined)),
  ]
  /** 是项目里的文件时，属于哪个项目 */
  const projectOf = new Map(nodes.map((node) => [node.id, node.project]))
  const edges = [
    ...data.edges,
    // 两头都不是文件的，data.edges 里已经有了
    ...projects.flatMap((project) =>
      project.edges.filter((edge) => projectOf.get(edge.from) ?? projectOf.get(edge.to)),
    ),
  ]
  // 先看清有哪几类东西，再一组组打开；示例的两个项目一进来就要看得到
  const examples = Array.from(entries, ([id, { item }]) =>
    item.children.some((child) => isFileTree(child)) ? [id] : [],
  ).flat()
  const initialOpened = [tree.id, ...tree.children.map((branch) => branch.id), ...examples]
  // 节点自己的清单（子命令、规则……）和文件树里的目录太长，不跟着全部展开
  const groups = Array.from(entries, ([id, { item }]) =>
    item.shape !== 'row' && item.children.some((child) => child.node !== undefined) ? [id] : [],
  ).flat()
  return {
    nodes,
    edges,
    edgesOf: (id) => {
      const project = projects.find(({ files }) => files.node === id)
      return project ? edgesAround(edges, project, projectOf) : edgesAt(edges, id)
    },
    entries,
    itemIds: itemIdsOf(entries),
    maxBulge: 300,
    initialOpened,
    groupIds: [...initialOpened, ...groups],
    layout: (isOpen) => layoutTree(tree, isOpen),
  }
}

export function projectScene(project: ProjectView): Scene {
  const { files, nodes, edges } = project
  const entries = indexProject(project)
  const itemIds = itemIdsOf(entries)
  return {
    nodes,
    edges,
    edgesOf: (id) => edgesAt(edges, id),
    entries,
    itemIds,
    maxBulge: PROJECT_BULGE,
    initialOpened: [files.id, itemIds.get(`${project.id}:src`)!],
    groupIds: Array.from(entries, ([id, { item }]) =>
      item.children.length > 0 ? [id] : [],
    ).flat(),
    layout: (isOpen) => layoutProject(project, isOpen),
  }
}
