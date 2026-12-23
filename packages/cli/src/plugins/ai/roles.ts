/**
 * 按角色分发：根目录的给所有人，`roles/<角色>/` 里的只给选了它的人。
 * 同名时（规则、skill、hook 按文件名，MCP 按服务名）先选的角色优先，公共的排最后：角色的更具体。跳过了哪一份都列出来。
 */

import type { McpServer } from './mcp.ts'
import type { ShadowedJson } from './types.ts'
import type { Team, TeamContent } from './team.ts'

import { UsageError, ruleoCommand, compareStrings } from '../../index.ts'

export interface Distribution {
  availableRoles: string[]
  shadowed: ShadowedJson[]
}

interface Distributed extends Distribution {
  content: TeamContent
  /** 选了、但团队仓库里没有的角色 */
  missing: string[]
}

interface Named {
  name: string
  origin: string
}

export function distribute(team: Team, selected: string[]): Distributed {
  const names = team.roles.map(({ name }) => name)
  const groups = [
    ...selected
      .flatMap((role) => team.roles.filter(({ name }) => name === role))
      .map(({ content }) => content),
    team.shared,
  ]
  const shadowed: ShadowedJson[] = []
  // 文件名只差大小写的，在 macOS 和 Windows 上是同一个文件
  const byFileName = ({ name }: Named) => name.toLowerCase()
  const content: TeamContent = {
    rules: firstOfEach(
      groups.map(({ rules }) => rules),
      { key: byFileName, shadowed },
    ),
    skills: firstOfEach(
      groups.map(({ skills }) => skills),
      { key: byFileName, shadowed },
    ),
    mcp: firstOfEach(
      groups.map(({ mcp }) => mcp),
      {
        key: ({ name }) => name,
        describe: ({ name, origin }: McpServer) => `${origin} 的 ${name}`,
        shadowed,
      },
    ),
    hooks: firstOfEach(
      groups.map(({ hooks }) => hooks),
      { key: byFileName, shadowed },
    ),
  }
  return {
    content,
    shadowed,
    availableRoles: names,
    missing: selected.filter((role) => !names.includes(role)),
  }
}

interface MergeOptions<Item> {
  key: (item: Item) => string
  /** 报出来时怎么称呼，默认是它在团队仓库里的位置 */
  describe?: (item: Item) => string
  shadowed: ShadowedJson[]
}

/** 几组合成一组，同名的取最前面那组的 */
function firstOfEach<Item extends Named>(
  groups: Item[][],
  { key, describe = ({ origin }) => origin, shadowed }: MergeOptions<Item>,
): Item[] {
  const used: Item[] = []
  for (const item of groups.flat()) {
    const existing = used.find((candidate) => key(candidate) === key(item))
    if (existing === undefined) used.push(item)
    else shadowed.push({ skipped: describe(item), used: describe(existing) })
  }
  return used.toSorted((a, b) => compareStrings(a.name, b.name))
}

export function requireRoles(roles: string[], team: Team): void {
  const names = team.roles.map(({ name }) => name)
  const unknown = roles.filter((role) => !names.includes(role))
  if (unknown.length === 0) return
  const hint =
    names.length === 0
      ? '这个团队仓库没有分角色（没有 roles/ 目录）'
      : `换成团队仓库里有的角色：${names.join('、')}`
  throw new UsageError(
    `${hint}。没有 ${unknown.join('、')}；刚加的角色先运行 ${ruleoCommand()} ai pull 拉下来。`,
    { code: 'AI_ROLE_NOT_FOUND' },
  )
}
