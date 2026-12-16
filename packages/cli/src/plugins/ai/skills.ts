/**
 * 团队的 skill，和它里面有没有会自动执行的内容：怎么识别见 executions.ts。
 * 有的话和 hook 一条规则，每个版本同意过才写进工具（skill-targets.ts）。
 */

import type { TeamFile } from './hooks.ts'
import type { Execution } from './executions.ts'

import { versionOf } from './hooks.ts'
import { executionsOf } from './executions.ts'

export interface TeamSkill {
  name: string
  /** 在团队仓库里的位置：`skills/<名字>`、`roles/<角色>/skills/<名字>` */
  origin: string
  description: string
  /** 相对 skill 目录的路径（用 `/` 分隔）→ 内容 */
  files: Map<string, TeamFile>
  /** 由全部内容算出来的哈希：同意的是它 */
  version: string
  /** 空的就不用同意 */
  executions: Execution[]
}

export function createSkill(
  { name, origin, description }: Pick<TeamSkill, 'description' | 'name' | 'origin'>,
  files: Map<string, TeamFile>,
): TeamSkill {
  return {
    name,
    origin,
    description,
    files,
    version: versionOf(files),
    executions: executionsOf(files),
  }
}
