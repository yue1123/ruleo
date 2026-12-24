/**
 * 构建时生成「地图」页的数据：手写的分支、节点和关系（tree.ts、nodes.ts、edges.ts、views.ts），加上从仓库里读到的清单和依赖。
 * 地图最怕和仓库对不上，所以能核对的都在这里核对，对不上时让构建失败，报错写明改哪个文件：
 * 新增的共享包和命令必须出现在地图上，删掉的必须去掉，文档链接和锚点必须存在
 */

import { fileURLToPath } from 'node:url'
import { join, dirname } from 'node:path'
import { existsSync, readdirSync, readFileSync } from 'node:fs'

import type { BranchChild } from './tree.ts'
import type {
  MapData,
  EdgeView,
  NodeView,
  RootItem,
  TreeItem,
  NodeFacts,
  ProjectView,
} from '../components/map/types.ts'

import { TREE } from './tree.ts'
import { EDGES } from './edges.ts'
import { NODES } from './nodes.ts'
import { TOURS, VIEWS } from './views.ts'
import { PROJECT_NODES } from './project-nodes.ts'
import {
  nodeItem,
  projectItem,
  buildProjects,
  checkProjects,
  overriddenNodes,
} from './project-view.ts'

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const DOCS_ROOT = join(REPO_ROOT, 'docs')

/** 给使用方安装的包放在这里。playground 和文档站只在本仓库里用，不画在地图上 */
const PACKAGE_PARENTS = ['configs', 'packages']

/** 每个共享包都用这两个包检查自己：画出来全是线，改成写在这两个包的详情里 */
const SELF_CHECK_PACKAGES = new Set(['ts-config', 'eslint-config'])

interface Manifest {
  name: string
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  /** 只有 @ruleo/cli 有：内置命令的名字和别名 */
  ruleoCommands?: string[]
}

function readManifest(path: string): Manifest {
  return JSON.parse(readFileSync(join(REPO_ROOT, path, 'package.json'), 'utf8')) as Manifest
}

function workspacePaths(): string[] {
  const packages = PACKAGE_PARENTS.flatMap((parent) =>
    readdirSync(join(REPO_ROOT, parent))
      .map((name) => `${parent}/${name}`)
      .filter((path) => existsSync(join(REPO_ROOT, path, 'package.json'))),
  )
  return ['.', ...packages]
}

/** 两份清单的差别；没有差别时是空数组 */
function difference(actual: Iterable<string>, expected: ReadonlySet<string>): string[] {
  return [...actual].filter((item) => !expected.has(item))
}

function checkPackages(): string[] {
  const actual = new Set(workspacePaths())
  const drawn = new Set(NODES.flatMap((node) => (node.path === undefined ? [] : [node.path])))
  return [
    ...difference(actual, drawn).map((path) => `在 nodes.ts 里给 ${path} 加一个节点（写上 path）`),
    ...difference(drawn, actual).map((path) => `从 nodes.ts 里去掉 ${path}：仓库里没有这个包`),
  ]
}

function checkCommands(): string[] {
  const actual = new Set(readManifest('packages/cli').ruleoCommands)
  const drawn = new Set(
    NODES.flatMap((node) =>
      node.shape === 'command' ? [node.label, ...(node.aliases ?? [])] : [],
    ),
  )
  return [
    ...difference(actual, drawn).map((name) => `在 nodes.ts 里加上 ruleo 的命令或别名 ${name}`),
    ...difference(drawn, actual).map(
      (name) => `从 nodes.ts 里去掉 ${name}：ruleo 没有这个命令或别名`,
    ),
  ]
}

function checkReferences(edges: EdgeView[]): string[] {
  const ids = new Set(NODES.map((node) => node.id))
  const problems = ids.size === NODES.length ? [] : ['nodes.ts 里有重复的 id']
  for (const edge of edges) {
    for (const id of [edge.from, edge.to]) {
      if (!ids.has(id)) problems.push(`改正关系 ${edge.from} → ${edge.to}：没有节点 ${id}`)
    }
  }
  for (const tour of TOURS) {
    for (const step of tour.steps) {
      if (!ids.has(step.node)) problems.push(`改正路线 ${tour.id}：没有节点 ${step.node}`)
    }
  }
  return problems
}

/** 每个节点在分支里正好出现一次，否则图上看不到、或者重复 */
function checkTree(): string[] {
  const placed = [
    TREE.node,
    ...TREE.branches.flatMap((branch) => [
      ...(branch.node === undefined ? [] : [branch.node]),
      ...branch.children.flatMap((child) => {
        if (typeof child === 'string') return [child]
        // 完整项目的文件由 checkProjects 核对
        return 'projects' in child ? [] : child.nodes
      }),
    ]),
  ]
  const ids = new Set(NODES.map((node) => node.id))
  const repeated = placed.filter((id, index) => placed.indexOf(id) !== index)
  return [
    ...difference(ids, new Set(placed)).map((id) => `在 tree.ts 里给节点 ${id} 选一个分支`),
    ...difference(placed, ids).map((id) => `从 tree.ts 里去掉 ${id}：nodes.ts 里没有这个节点`),
    ...repeated.map((id) => `在 tree.ts 里只留一处 ${id}`),
  ]
}

/** 站内链接指向的 Markdown 文件；`/guide/` 这样的目录链接对应 index.md */
function pageFile(path: string): string {
  return join(DOCS_ROOT, path.endsWith('/') ? `${path}index.md` : `${path}.md`)
}

/** 页面里有没有这个锚点：标题写了 {#id}，或标题文字就是锚点 */
function hasAnchor(file: string, anchor: string): boolean {
  const lines = readFileSync(file, 'utf8').split('\n')
  return lines.some(
    (line) =>
      line.startsWith('#') &&
      (line.includes(`{#${anchor}}`) || line.replace(/^#+\s*/, '') === anchor),
  )
}

/** VitePress 的死链检查看不到组件里的链接，在这里检查 */
function checkLinks(): string[] {
  const problems: string[] = []
  for (const node of [...NODES, ...PROJECT_NODES, ...overriddenNodes()]) {
    for (const { href } of node.links) {
      const [path = '', anchor] = href.split('#', 2)
      const file = pageFile(path)
      if (!existsSync(file)) {
        problems.push(`改正节点 ${node.id} 的链接 ${href}：没有这个页面`)
      } else if (anchor !== undefined && !hasAnchor(file, anchor)) {
        problems.push(`改正节点 ${node.id} 的链接 ${href}：页面里没有这个锚点`)
      }
    }
  }
  return problems
}

/** 从各个 package.json 生成仓库内的依赖关系，以及「哪些包用它检查自己」 */
function readDependencies(): { edges: EdgeView[]; selfChecked: Map<string, string[]> } {
  // 根目录装的是本仓库自己开发用的工具，和使用方无关
  const packages = NODES.flatMap((node) =>
    node.path === undefined || node.path === '.' ? [] : { node, manifest: readManifest(node.path) },
  )
  const nodesByName = new Map(packages.map(({ node, manifest }) => [manifest.name, node]))
  const edges: EdgeView[] = []
  const selfChecked = new Map<string, string[]>()

  for (const { node, manifest } of packages) {
    for (const field of ['dependencies', 'devDependencies'] as const) {
      const names = Object.keys(manifest[field] ?? {})
      for (const name of names) {
        const target = nodesByName.get(name)
        if (!target) continue
        if (SELF_CHECK_PACKAGES.has(target.id)) {
          selfChecked.set(target.id, [...(selfChecked.get(target.id) ?? []), node.label])
          continue
        }
        edges.push({
          from: node.id,
          to: target.id,
          kind: 'depends',
          note: `${node.label} 的 ${field} 里有 ${name}。`,
        })
      }
    }
  }
  return { edges, selfChecked }
}

/** 目录里这种扩展名的文件，去掉扩展名 */
function fileNames(path: string, extension: string): string[] {
  return readdirSync(join(REPO_ROOT, path))
    .filter((name) => name.endsWith(extension))
    .map((name) => name.slice(0, -extension.length))
}

/** hooks 规则按执行顺序：入口文件 lefthook.yml 里 extends 的顺序 */
function hookRules(hook: string): string[] {
  const entry = readFileSync(join(REPO_ROOT, 'configs/lefthook-config/lefthook.yml'), 'utf8')
  const rules: string[] = []
  for (const [, name, rule] of entry.matchAll(/^\s*-\s.*\/src\/([\w-]+)\/([\w-]+)\.yml$/gm)) {
    if (name === hook && rule !== undefined) rules.push(rule)
  }
  return rules
}

/** 从仓库文件里读到的清单，加到手写的 facts 后面 */
function readFacts(selfChecked: Map<string, string[]>): Record<string, NodeFacts[]> {
  const selfCheckFacts = (id: string): NodeFacts[] => [
    { label: '仓库里用它检查自己的包', items: selfChecked.get(id) ?? [] },
  ]
  return {
    'ts-config': [
      {
        label: '预设',
        items: fileNames('configs/ts-config', '.json').filter((name) => name !== 'package'),
      },
      ...selfCheckFacts('ts-config'),
    ],
    'eslint-config': selfCheckFacts('eslint-config'),
    'lefthook-config': [
      { label: 'pre-commit，按执行顺序', items: hookRules('pre-commit') },
      { label: 'commit-msg，检查提交信息', items: hookRules('commit-msg') },
      { label: 'pre-push，推送前检查', items: hookRules('pre-push') },
    ],
  }
}

/** 节点的清单（子命令、预设、规则……）是它下面的一层；有好几份时先按份分组 */
function factItems(node: NodeView): TreeItem[] {
  const lists = (node.facts ?? []).map((fact) => ({
    id: `${node.id}/${fact.label}`,
    label: fact.label,
    shape: 'group' as const,
    children: fact.items.map((item) => ({
      id: `${node.id}/${fact.label}/${item}`,
      label: item,
      shape: 'fact' as const,
      children: [],
    })),
  }))
  return lists.length === 1 ? lists[0]!.children : lists
}

/** 按 tree.ts 的安排把节点挂到分支上 */
function buildTree(nodes: NodeView[], projects: ProjectView[]): RootItem {
  const nodesById = new Map(nodes.map((node) => [node.id, node]))
  const toItem = (id: string): TreeItem => {
    const node = nodesById.get(id)!
    return nodeItem(node, id, factItems(node))
  }
  const toChild = (child: BranchChild): TreeItem => {
    if (typeof child === 'string') return toItem(child)
    const { id, label, caption } = child
    const children =
      'projects' in child
        ? child.projects.map((id) => projectItem(projects.find((project) => project.id === id)!))
        : child.nodes.map((node) => toItem(node))
    return { id, label, caption, shape: 'group', children }
  }
  return {
    ...toItem(TREE.node),
    shape: 'root',
    children: TREE.branches.map(({ children, ...branch }) => ({
      ...branch,
      shape: 'branch',
      children: children.map((child) => toChild(child)),
    })),
  }
}

export function buildMap(): MapData {
  // 先核对包：下面读依赖时要用每个节点的 path 找 package.json
  const structure = [...checkPackages(), ...checkCommands()]
  const dependencies = structure.length > 0 ? undefined : readDependencies()
  const edges = [...EDGES, ...(dependencies?.edges ?? [])]
  const problems = [
    ...structure,
    ...checkTree(),
    ...checkReferences(edges),
    ...checkProjects([...NODES, ...PROJECT_NODES], DOCS_ROOT),
    ...checkLinks(),
  ]
  if (problems.length > 0) {
    throw new Error(
      `改正 docs/.vitepress/map/ 里和仓库对不上的地方：\n${problems.map((item) => `  - ${item}`).join('\n')}`,
    )
  }

  const facts = readFacts(dependencies?.selfChecked ?? new Map<string, string[]>())
  const nodes: NodeView[] = NODES.map((node) => {
    const extra = facts[node.id]
    return extra ? { ...node, facts: [...(node.facts ?? []), ...extra] } : node
  })
  const projects = buildProjects([...nodes, ...PROJECT_NODES], edges)
  return {
    tree: buildTree(nodes, projects),
    nodes,
    edges,
    projects,
    views: VIEWS,
    tours: TOURS,
  }
}
