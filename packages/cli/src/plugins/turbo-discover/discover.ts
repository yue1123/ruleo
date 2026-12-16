/**
 * 发现程序的入口：扫描所有包的脚本 → 分类 → 和 turbo 实际生效的配置对照 → 给出结论和改法。
 */

import path from 'node:path'

import type { Override } from './settings.ts'
import type { Candidate } from './evaluate.ts'
import type { ScriptReport, DiscoverResult } from './types.ts'

import { readSettings } from './settings.ts'
import { classifyScript } from './classify.ts'
import { inspectTsconfig } from './tsconfig.ts'
import { judge, buildFixes } from './evaluate.ts'
import { findRoot, listPackages, resolveTasks, turboConfigFile } from './turbo.ts'

export interface DiscoverOptions {
  /** 从哪个目录开始往上找仓库根目录 */
  cwd: string
  /** 中断时让 turbo 和 tsc 一起停 */
  signal?: AbortSignal
}

export async function discover({ cwd, signal }: DiscoverOptions): Promise<DiscoverResult> {
  const root = findRoot(cwd)
  const target = { root, signal }
  const packages = await listPackages(target)
  const settings = new Map(
    packages.map((workspacePackage) => {
      const file = path.join(workspacePackage.directory, 'package.json')
      return [workspacePackage.name, readSettings(workspacePackage.packageJson, file)] as const
    }),
  )
  const rootTools: Record<string, Override> = settings.get('//')?.tools ?? {}

  const classified = Promise.all(
    packages.flatMap((workspacePackage) => {
      const packageDirectory = path.join(root, workspacePackage.directory)
      const own = settings.get(workspacePackage.name)!
      const inspections = new Map<string, ReturnType<typeof inspectTsconfig>>()
      const context = {
        inspectTsconfig: (tool: string, project: string) => {
          const key = `${tool}\0${project}`
          if (!inspections.has(key))
            inspections.set(key, inspectTsconfig(packageDirectory, tool, project, signal))
          return inspections.get(key)!
        },
        scriptOverrides: own.scripts,
        scripts: workspacePackage.scripts,
        toolOverrides: { ...rootTools, ...own.tools },
      }
      return Object.entries(workspacePackage.scripts).map(
        async ([script, command]): Promise<Omit<Candidate, 'declared'>> => ({
          classification: await classifyScript(script, context),
          command,
          directory: workspacePackage.directory,
          package: workspacePackage.name,
          script,
        }),
      )
    }),
  )

  // dry run 只要脚本名，和逐个脚本的判断（会运行 tsc --showConfig）同时进行
  const [candidates, { declared, isSinglePackage }] = await Promise.all([
    classified,
    resolveTasks(
      target,
      packages.flatMap((workspacePackage) => Object.keys(workspacePackage.scripts)),
    ),
  ])
  const scripts: ScriptReport[] = candidates.map((candidate) => {
    const withDeclared: Candidate = { ...candidate }
    const task = declared.get(`${candidate.package}#${candidate.script}`)
    if (task) withDeclared.declared = task
    return { ...withDeclared, ...judge(withDeclared) }
  })

  return {
    fixes: buildFixes(scripts, (directory) => turboConfigFile(root, directory), isSinglePackage),
    packageCount: packages.length,
    root,
    scripts,
  }
}
