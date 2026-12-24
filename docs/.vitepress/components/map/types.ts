/** 「地图」页的数据结构：构建时由 .vitepress/map/ 生成，页面组件只负责展示 */

/** 关系的种类，每个视图按它挑选要画的线 */
type RelationKind = 'create' | 'config' | 'gate' | 'command' | 'team' | 'depends' | 'code'

/** 节点的样子，让人一眼分清是文件、包、命令还是仓库外面的东西 */
type NodeShape = 'file' | 'package' | 'command' | 'gate' | 'external'

/** 节点的图标，图形和颜色在 icons.ts */
export type IconName =
  | 'vue'
  | 'oxc'
  | 'node'
  | 'file'
  | 'html'
  | 'json'
  | 'react'
  | 'vscode'
  | 'settings'
  | 'git'
  | 'npm'
  | 'knip'
  | 'pnpm'
  | 'vite'
  | 'robot'
  | 'eslint'
  | 'folder'
  | 'layers'
  | 'language'
  | 'lefthook'
  | 'prettier'
  | 'sparkles'
  | 'tailwind'
  | 'animation'
  | 'stylelint'
  | 'typescript'
  | 'folder-code'
  | 'folder-plus'
  | 'dependencies'

/** 分支的颜色，色值在 RepositoryMap.vue */
export type BranchColor = 'blue' | 'green' | 'purple' | 'cyan' | 'pink'

/** 思维导图里的一项。能点开看详情的写 node；分支、分组和展开出来的清单没有详情 */
export interface TreeItem {
  /** 图上这一项的 id，和节点的 id 不一定相同：同一个节点可以画在几张图上 */
  id: string
  label: string
  caption?: string
  shape: NodeShape | 'root' | 'branch' | 'group' | 'fact' | 'project' | 'row' | 'heading'
  node?: string
  icon?: IconName
  children: TreeItem[]
}

/** 从中心长出来的一个分支 */
export interface BranchItem extends TreeItem {
  /** 在中心的哪一边 */
  side: 'left' | 'right'
  color: BranchColor
}

export interface RootItem extends TreeItem {
  children: BranchItem[]
}

export interface NodeFacts {
  label: string
  items: string[]
}

interface DocumentLink {
  text: string
  href: string
}

export type ProjectId = 'vue' | 'react'

export interface NodeView {
  /** 完整项目里的文件带着项目的前缀（vue:eslint），和思维导图里的通用说明（eslint）是两个节点 */
  id: string
  /** 是哪个完整项目里的文件 */
  project?: ProjectId
  shape: NodeShape
  /** 文件、目录和包才有：对应的工具，没有对应工具的用含义接近的图形 */
  icon?: IconName
  /** 节点上的名字 */
  label: string
  /** 节点上名字下面的一句话，尽量短 */
  caption: string
  /** 点开以后的说明 */
  summary: string
  /** 在仓库里的目录 */
  path?: string
  /** 命令的别名 */
  aliases?: string[]
  facts?: NodeFacts[]
  code?: { title: string; text: string }
  links: DocumentLink[]
}

export interface EdgeView {
  /** 使用的一方，或流程里的前一步 */
  from: string
  /** 被用到的一方，或流程里的后一步 */
  to: string
  kind: RelationKind
  /** 完整的一句话，从两头读都通 */
  note: string
}

export interface MapViewOption {
  id: string
  label: string
  description: string
  /** 画哪几种关系；不写时只看分支 */
  kinds?: RelationKind[]
  /** 不画思维导图，画一个项目的文件树 */
  isProject?: boolean
}

/** 文件树一侧的一列 */
interface ProjectColumn {
  label: string
  side: 'left' | 'right'
  color: BranchColor
  /** 第一项是这一列的标题 */
  items: TreeItem[]
}

/** 一个完整的项目，自带节点和关系：同一个文件在两个项目里的说明不一样。两边的列用的是通用节点的 id */
export interface ProjectView {
  id: ProjectId
  label: string
  description: string
  files: TreeItem
  columns: ProjectColumn[]
  nodes: NodeView[]
  edges: EdgeView[]
}

interface TourStep {
  node: string
  text: string
  code?: string
}

export interface TourView {
  id: string
  title: string
  description: string
  steps: TourStep[]
}

export interface MapData {
  tree: RootItem
  nodes: NodeView[]
  edges: EdgeView[]
  projects: ProjectView[]
  views: MapViewOption[]
  tours: TourView[]
}
