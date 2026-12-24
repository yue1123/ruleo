/** 把 projects.ts 里的两个项目变成地图的数据，并核对它们。「完整项目」视图和思维导图里的项目节点都用它 */

import { join } from 'node:path'
import { readFileSync } from 'node:fs'

import type { FileSpec, ProjectSpec } from './projects.ts'
import type {
  IconName,
  EdgeView,
  NodeView,
  TreeItem,
  ProjectView,
} from '../components/map/types.ts'

import { PROJECTS } from './projects.ts'
import { PROJECT_EDGES } from './project-nodes.ts'

/** 没有写成节点的文件按扩展名给图标 */
const ICONS_BY_EXTENSION: Record<string, IconName> = {
  '.ts': 'typescript',
  '.vue': 'vue',
  '.json': 'json',
}

function iconOf(name: string, node: NodeView | undefined, isDirectory: boolean): IconName {
  if (node?.icon) return node.icon
  if (isDirectory || name.endsWith('/')) return 'folder'
  return ICONS_BY_EXTENSION[/\.\w+$/.exec(name)?.[0] ?? ''] ?? 'file'
}

function filesOf(file: FileSpec): FileSpec[] {
  return [file, ...(file.children ?? []).flatMap((child) => filesOf(child))]
}

/** 项目里用到的全部节点的 id */
function nodeIds(project: ProjectSpec): string[] {
  return [
    ...filesOf(project.files).flatMap((file) => (file.node === undefined ? [] : [file.node])),
    ...project.columns.flatMap((column) => column.nodes),
  ]
}

function toFileItem(
  file: FileSpec,
  parentPath: string,
  nodes: ReadonlyMap<string, NodeView>,
): TreeItem {
  const node = file.node === undefined ? undefined : nodes.get(file.node)
  const id = `${parentPath}/${file.name}`
  const isDirectory = file.children !== undefined || node?.label.endsWith('/') === true
  return {
    id,
    label: isDirectory ? `${file.name}/` : file.name,
    shape: 'row',
    icon: iconOf(file.name, node, isDirectory),
    ...(node && { node: node.id, caption: node.caption }),
    children: (file.children ?? []).map((child) => toFileItem(child, id, nodes)),
  }
}

/** 图上代表一个节点的一项 */
export function nodeItem(node: NodeView, id = node.id, children: TreeItem[] = []): TreeItem {
  const { label, caption, shape, icon } = node
  return { id, node: node.id, label, caption, shape, icon, children }
}

/** 思维导图里的项目：点开是同一棵文件树。id 另起一套，两边各自记住拖到了哪里 */
export function projectItem({ id: projectId, files }: ProjectView): TreeItem {
  const withPrefix = (item: TreeItem): TreeItem => ({
    ...item,
    id: `map/${item.id}`,
    children: item.children.map((child) => withPrefix(child)),
  })
  return { ...withPrefix(files), icon: projectId, shape: 'group' }
}

/** 每个项目自带一份节点和关系：说明已经换成这个项目的，两头不全的关系已经去掉 */
export function buildProjects(allNodes: NodeView[], allEdges: EdgeView[]): ProjectView[] {
  return PROJECTS.map((project) => {
    const ids = new Set(nodeIds(project))
    const shared = new Set(project.columns.flatMap((column) => column.nodes))
    /** 文件换成带前缀的 id，两边的共享包、关卡和命令还是原来的 */
    const idOf = (id: string): string => (shared.has(id) ? id : `${project.id}:${id}`)
    const nodesById = new Map(
      allNodes
        .filter((node) => ids.has(node.id))
        .map((node) => [
          node.id,
          {
            ...node,
            ...project.overrides[node.id],
            id: idOf(node.id),
            ...(!shared.has(node.id) && { project: project.id }),
          },
        ]),
    )
    const edges = [...allEdges, ...PROJECT_EDGES, ...project.edges]
    return {
      id: project.id,
      label: project.files.name,
      description: project.description,
      files: { ...toFileItem(project.files, project.id, nodesById), shape: 'project' },
      columns: project.columns.map(({ nodes: columnNodes, ...column }) => ({
        ...column,
        items: [
          {
            id: `${project.id}#${column.label}`,
            label: column.label,
            shape: 'heading',
            children: [],
          },
          ...columnNodes.map((id) => nodeItem(nodesById.get(id)!, `${project.id}#${id}`)),
        ],
      })),
      nodes: Array.from(nodesById, ([, node]) => node),
      edges: edges
        .filter((edge) => ids.has(edge.from) && ids.has(edge.to))
        .map((edge) => ({ ...edge, from: idOf(edge.from), to: idOf(edge.to) })),
    }
  })
}

/** 「认识生成的项目」那一页的目录树，每一项的完整路径 */
function readDocumentedFiles(documentsRoot: string): { text: string; paths: string[] } {
  const page = readFileSync(join(documentsRoot, 'guide/project.md'), 'utf8')
  const text = /treeView-beta\n([\s\S]*?)```/.exec(page)?.[1] ?? ''
  const parents: string[] = []
  const paths = text.split('\n').flatMap((line) => {
    const [, prefix, name] = /^((?:│ {3}| {4})*(?:├── |└── ))([^\s#]+)/.exec(line) ?? []
    if (prefix === undefined || name === undefined) return []
    const depth = prefix.length / 4 - 1
    parents.length = depth
    parents.push(name.replace(/\/$/, ''))
    return parents.join('/')
  })
  return { text, paths }
}

function pathsOf(files: FileSpec[], parent = ''): string[] {
  return files.flatMap(({ name, children }) => [
    `${parent}${name}`,
    ...pathsOf(children ?? [], `${parent}${name}/`),
  ])
}

/** 模板仓库不在这里，读不到；先保证图上的 Vue 项目和文档里的目录树说的是同一个项目 */
function checkVueFiles(documentsRoot: string): string[] {
  const files = PROJECTS.find((project) => project.id === 'vue')!.files.children ?? []
  const drawn = pathsOf(files)
  const documented = readDocumentedFiles(documentsRoot)
  if (documented.paths.length === 0) {
    return ['改正 project-view.ts：在 docs/guide/project.md 里找不到目录树']
  }
  const source = files.find((file) => file.name === 'src')?.children ?? []
  return [
    ...documented.paths
      .filter((path) => drawn.every((item) => !(item === path || item.startsWith(`${path}/`))))
      .map((path) => `在 projects.ts 的 my-vue-app 里加上 ${path}：docs/guide/project.md 里有它`),
    ...[...files, ...source]
      .filter(({ name }) => !documented.text.includes(name.split('/').at(-1)!))
      .map(({ name }) => `在 docs/guide/project.md 的目录树里加上 ${name}：projects.ts 里有它`),
  ]
}

export function checkProjects(allNodes: NodeView[], documentsRoot: string): string[] {
  const known = new Set(allNodes.map((node) => node.id))
  const used = new Set(PROJECTS.flatMap((project) => nodeIds(project)))
  const problems = PROJECT_EDGES.filter(({ from, to }) => !used.has(from) || !used.has(to)).map(
    ({ from, to }) => `改正 project-nodes.ts 里的关系 ${from} → ${to}：两个项目里都没有`,
  )
  for (const project of PROJECTS) {
    const ids = new Set(nodeIds(project))
    const where = `projects.ts 的 ${project.files.name}`
    const referenced = [
      ...Object.keys(project.overrides),
      ...project.edges.flatMap((edge) => [edge.from, edge.to]),
    ]
    for (const id of ids) {
      if (!known.has(id)) problems.push(`改正 ${where}：没有节点 ${id}`)
    }
    for (const id of referenced) {
      if (!ids.has(id))
        problems.push(`改正 ${where} 的 overrides 或 edges：文件树和两边都没有 ${id}`)
    }
  }
  return [...problems, ...checkVueFiles(documentsRoot)]
}

/** 检查链接时，覆盖掉的说明里的链接也要看 */
export function overriddenNodes(): Pick<NodeView, 'id' | 'links'>[] {
  return PROJECTS.flatMap(({ overrides }) =>
    Object.entries(overrides).map(([id, { links = [] }]) => ({ id, links })),
  )
}
