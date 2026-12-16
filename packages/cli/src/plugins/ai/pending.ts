/** 还没同意的 hook 和 skill，和给人看的说明：什么时候执行、执行什么、和现在用的差在哪 */

import path from 'node:path'

import type { ToolId } from './tools.ts'
import type { AiState } from './state.ts'
import type { TeamHook } from './hooks.ts'
import type { TeamSkill } from './skills.ts'
import type { Subject } from './approvals.ts'
import type { HeldSkill } from './desired.ts'
import type { Execution } from './executions.ts'
import type { AiContext, ConnectedScope } from './scopes.ts'

import { TOOLS } from './tools.ts'
import { readTeam } from './team.ts'
import { visible } from './visible.ts'
import { readState } from './state.ts'
import { compareFiles } from './git.ts'
import { distribute } from './roles.ts'
import { hookDirectory } from './hooks.ts'
import { compareStrings } from '../../index.ts'
import { heldSkillsOf } from './skill-targets.ts'
import { isMatcherMissing } from './hook-targets.ts'
import { readMaybe, isExecutable } from './files.ts'
import { approvalsOf, subjectName } from './approvals.ts'
import { activeTools, requireTeamRepository } from './scopes.ts'

export interface Pending {
  subject: Subject
  /** 哪个团队仓库的 */
  repo: string
  /** 给人看的说明 */
  details: string
}

/** git diff 认这个名字是「没有这个文件」，Windows 上也是 */
const NOTHING = '/dev/null'

/** 写在命令里的：同意的是哪一份内容 */
export function idOf(subject: Subject): string {
  return `${subjectName(subject)}@${subject.version}`
}

/** 这个范围里要写给在用的工具、但还没同意的 */
export async function pendingOf(context: AiContext, scope: ConnectedScope): Promise<Pending[]> {
  const { location, config } = scope
  const repository = requireTeamRepository(scope)
  const { content } = distribute(await readTeam(repository), config.roles ?? [])
  const tools = activeTools(config)
  const state = await readState(location)
  const pending: Pending[] = []

  const isApproved = await approvalsOf(config.repo)
  for (const hook of content.hooks) {
    const subject = { kind: 'hook', name: hook.name, version: hook.version } as const
    const receivers = tools.filter(
      (tool) =>
        hook.tools?.includes(tool) !== false &&
        TOOLS[tool].hooks.events[hook.event] !== undefined &&
        !isMatcherMissing(tool, hook),
    )
    if (receivers.length === 0 || isApproved(subject)) continue
    const details = await hookDetails(context, { hook, subject, receivers, repository, state })
    pending.push({ subject, repo: config.repo, details })
  }

  const held = await heldSkillsOf({
    repo: config.repo,
    location,
    skills: content.skills,
    tools,
    state,
  })
  const heldSkills = new Set(held.map((item) => item.skill))
  for (const skill of heldSkills) {
    const subject = { kind: 'skill', name: skill.name, version: skill.version } as const
    const places = held.filter((item) => item.skill === skill)
    const details = await skillDetails(context, { skill, subject, places, repository })
    pending.push({ subject, repo: config.repo, details })
  }
  return pending
}

async function hookDetails(
  context: AiContext,
  input: {
    hook: TeamHook
    subject: Subject
    receivers: ToolId[]
    repository: string
    state: AiState
  },
): Promise<string> {
  const { hook, subject, receivers, repository, state } = input
  const directory = path.join(repository, hook.origin)
  const installed = Object.values(state.hooks).find((records) => records[hook.name] !== undefined)
  const version = installed?.[hook.name]?.version
  const difference =
    version === undefined
      ? undefined
      : await compareFiles(hookDirectory(hook.name, version), directory, context)
  const names = receivers.map((tool) => {
    const matcher = hook.matcher?.[tool]
    return matcher === undefined ? TOOLS[tool].label : `${TOOLS[tool].label}（${matcher}）`
  })
  const scripts = [...hook.files].map(([file]) => file).filter((file) => file !== 'hook.json')
  return [
    titleOf(subject, hook.description, difference !== undefined),
    `  什么时候  ${hook.event}，${names.join('、')}`,
    `  命令      ${hook.command}`,
    ...scripts.map((file) => `  脚本      ${visible(path.join(directory, file))}`),
    ...differenceLines(difference),
  ].join('\n')
}

async function skillDetails(
  context: AiContext,
  input: {
    skill: TeamSkill
    subject: Subject
    places: HeldSkill[]
    repository: string
  },
): Promise<string> {
  const { skill, subject, places, repository } = input
  const directory = path.join(repository, skill.origin)
  const tools = [...new Set(places.flatMap((place) => place.tools))]
  // 几个位置都有旧版本时看第一个：它们是同一次同步写的
  const installed = places.find(({ recorded }) => recorded.length > 0)
  const difference =
    installed === undefined
      ? undefined
      : await skillDifference(context, { skill, installed, directory })
  const reported = new Set(skill.executions.map(({ file }) => file))
  const others = [...skill.files].map(([file]) => file).filter((file) => !reported.has(file))
  return [
    titleOf(subject, skill.description, difference !== undefined),
    `  给谁      ${tools.map((tool) => TOOLS[tool].label).join('、')}`,
    ...skill.executions.flatMap((execution) => executionLines(execution)),
    ...[...reported, ...others].map((file) => `  文件      ${visible(path.join(directory, file))}`),
    ...differenceLines(difference),
  ].join('\n')
}

function executionLines({ file, line, what, text }: Execution): string[] {
  return [
    `  会执行    ${visible(file)}:${String(line)}  ${what}`,
    ...visible(text)
      .split('\n')
      .map((item) => `            ${item}`.trimEnd()),
  ]
}

/** 现在用的和团队的差在哪。一个文件一个文件地比：目录里可能还有你自己放进去的 */
async function skillDifference(
  context: AiContext,
  { skill, installed, directory }: { skill: TeamSkill; installed: HeldSkill; directory: string },
): Promise<string> {
  const old = installed.recorded.map((file) =>
    path.relative(installed.directory, file).split(path.sep).join('/'),
  )
  const differences: string[] = []
  for (const relative of [...new Set([...skill.files.keys(), ...old])].toSorted(compareStrings)) {
    const current = path.join(installed.directory, relative)
    const next = skill.files.get(relative)
    const content = await readMaybe(current)
    const isSame =
      content !== undefined &&
      next?.content.equals(content) === true &&
      (!next.isExecutable || (await isExecutable(current)))
    if (isSame || (content === undefined && next === undefined)) continue
    differences.push(
      await compareFiles(
        content === undefined ? NOTHING : current,
        next === undefined ? NOTHING : path.join(directory, relative),
        context,
      ),
    )
  }
  return differences.join('\n')
}

function titleOf(subject: Subject, description: string, isChanged: boolean): string {
  const label = subject.kind === 'hook' ? 'hook ' : ''
  return `${label}${visible(idOf(subject))}${isChanged ? '（内容变了）' : ''}：${visible(description)}`
}

/** 旧版本的脚本目录被删掉了时比不出来，是空的 */
function differenceLines(difference: string | undefined): string[] {
  return difference === undefined || difference === '' ? [] : ['', visible(difference)]
}
