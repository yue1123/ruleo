/**
 * 会自动执行、还没同意的 skill 不写给哪里（怎么识别见 executions.ts）。和 hook 一条规则：没同意新版本之前继续用已经同步的旧版本，
 * 从来没有过的不写。
 *
 * 内容已经都在那里的不用同意：加上这条规则之前就同步过的，升级以后照常用，团队改了内容才要同意。
 */

import path from 'node:path'

import type { TeamSkill } from './skills.ts'
import type { Scope, ToolId } from './tools.ts'
import type { Desired, HeldSkill } from './desired.ts'
import type { AiState, ScopeLocation } from './state.ts'

import { TOOLS } from './tools.ts'
import { approvalsOf } from './approvals.ts'
import { sha, readMaybe, isExecutable } from './files.ts'

interface HoldInput {
  repo: string
  location: ScopeLocation
  skills: TeamSkill[]
  tools: ToolId[]
  state: AiState
}

/** 还没同意的：一个位置一项 */
export async function heldSkillsOf({
  repo,
  location,
  skills,
  tools,
  state,
}: HoldInput): Promise<(HeldSkill & { skill: TeamSkill })[]> {
  const isApproved = await approvalsOf(repo)
  const unapproved = skills.filter(
    ({ executions, name, version }) =>
      executions.length > 0 && !isApproved({ kind: 'skill', name, version }),
  )
  const held: (HeldSkill & { skill: TeamSkill })[] = []
  for (const [parent, readers] of skillDirectories(tools, location.scope)) {
    for (const skill of unapproved) {
      const directory = path.join(location.base, parent, skill.name)
      const recorded = recordedIn(state, directory)
      if (await isInPlace(skill, { directory, recorded, state })) continue
      held.push({ skill, name: skill.name, directory, tools: readers, recorded })
    }
  }
  return held
}

/** 从期望里拿掉还没同意的 */
export async function holdSkills(desired: Desired, input: HoldInput): Promise<void> {
  const held = await heldSkillsOf(input)
  for (const { skill, ...item } of held) {
    for (const relative of skill.files.keys()) desired.copies.delete(locate(item, relative))
    desired.heldSkills.push(item)
  }
}

/** skills 目录 → 哪些工具读它：几个工具可以共用一个 */
function skillDirectories(tools: ToolId[], scope: Scope): Map<string, ToolId[]> {
  const directories = new Map<string, ToolId[]>()
  for (const tool of tools) {
    const directory = TOOLS[tool].skills[scope]
    if (directory === undefined) continue
    directories.set(directory, [...(directories.get(directory) ?? []), tool])
  }
  return directories
}

function locate({ directory }: Pick<HeldSkill, 'directory'>, relative: string): string {
  return path.join(directory, ...relative.split('/'))
}

/** 账本里记着的、这个目录里的文件。不分大小写：团队只改了目录名的大小写时，旧的还是它 */
function recordedIn({ files }: AiState, directory: string): string[] {
  const prefix = `${directory}${path.sep}`.toLowerCase()
  return Object.keys(files).filter((file) => file.toLowerCase().startsWith(prefix))
}

/** 这一版的每个文件都已经在那里了（ruleo 写过一样的，或者磁盘上的就一样），也没有要删的：写不写都一样，不用问 */
async function isInPlace(
  { files }: TeamSkill,
  { directory, recorded, state }: { directory: string; recorded: string[]; state: AiState },
): Promise<boolean> {
  const wanted = new Map(
    [...files].map(([relative, file]) => [locate({ directory }, relative), file]),
  )
  if (recorded.some((file) => !wanted.has(file))) return false
  for (const [file, { content, isExecutable: shouldExecute }] of wanted) {
    const hash = sha(content)
    if (state.files[file] !== hash) {
      const disk = await readMaybe(file)
      if (disk === undefined || sha(disk) !== hash) return false
    }
    // 账本不记权限：多了可执行权限也算变了
    if (shouldExecute && !(await isExecutable(file))) return false
  }
  return true
}
