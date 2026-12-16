/** 同步的第三步：照着计划（plan.ts）写文件、删文件，清掉删空了的目录 */

import path from 'node:path'
import { rm, stat, chmod, mkdir, rmdir } from 'node:fs/promises'

import type { Plan } from './plan.ts'
import type { ScopeLocation } from './state.ts'

import { TOOLS } from './tools.ts'
import { UsageError } from '../../index.ts'
import { sha, readMaybe, writeFileSafely } from './files.ts'

/** 删文件以后往上清空目录时不越过的目录：落点、各工具的家目录和资源目录 */
export function keptDirectories(location: ScopeLocation): Set<string> {
  const kept = new Set([location.base])
  const add = (relative: string) => {
    for (
      let current = relative;
      current !== '.' && current !== '';
      current = path.dirname(current)
    ) {
      kept.add(path.join(location.base, current))
    }
  }
  for (const descriptor of Object.values(TOOLS)) {
    if (location.scope === 'user') add(descriptor.home)
    const rules = descriptor.rules[location.scope]
    if (rules !== undefined)
      add(rules.channel === 'directory' ? rules.directory : path.dirname(rules.file))
    const skills = descriptor.skills[location.scope]
    if (skills !== undefined) add(skills)
    const mcp = descriptor.mcp[location.scope]
    if (mcp !== undefined) add(path.dirname(mcp.file))
    add(path.dirname(descriptor.hooks[location.scope].file))
  }
  return kept
}

export async function applyPlan(plan: Plan, kept: Set<string>): Promise<void> {
  // 动手之前一次查完：两个路径可能是同一个文件（目录是软链接），写了一个再查另一个会以为是别人改的
  for (const file of plan.writes.keys()) await requireUnchanged(plan, file)
  // 先删后写：只改了大小写的文件名，新旧是同一个文件
  for (const [file, content] of plan.writes) {
    if (content !== undefined) continue
    await rm(file, { force: true })
    await pruneEmpty(path.dirname(file), kept)
  }
  for (const [file, content] of plan.writes) {
    if (content === undefined) continue
    await mkdir(path.dirname(file), { recursive: true })
    await writeFileSafely(file, content)
    if (plan.executables.has(file)) await makeExecutable(file)
  }
}

/** 算好计划以后又被改过的不动：`~/.claude.json` 这样的文件工具自己随时在写，照旧的内容写回去会丢掉它刚写的 */
async function requireUnchanged({ seen }: Plan, file: string): Promise<void> {
  const disk = await readMaybe(file)
  if (disk === undefined || sha(disk) === seen.get(file)) return
  throw new UsageError(`重新运行一次：${file} 刚被别的程序改过，这次没有动它。`, {
    code: 'AI_FILE_CHANGED',
  })
}

/** 和 git 检出时一样：能读的人就能执行 */
async function makeExecutable(file: string): Promise<void> {
  const { mode } = await stat(file)
  await chmod(file, mode | ((mode & 0o444) >> 2))
}

/** 从 directory 往上删空目录，碰到不空的或要留着的就停 */
async function pruneEmpty(directory: string, kept: Set<string>): Promise<void> {
  for (let current = directory; !kept.has(current); current = path.dirname(current)) {
    if (path.dirname(current) === current) return
    try {
      await rmdir(current)
    } catch {
      return
    }
  }
}
