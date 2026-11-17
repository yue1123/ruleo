/**
 * 发现程序的入口：扫描所有包的脚本 → 分类 → 和 turbo 实际生效的配置对照 → 给出结论和改法。
 */

import path from 'node:path'
import { existsSync, readFileSync } from 'node:fs'

import type { Override } from './settings.ts'
import type { Candidate } from './evaluate.ts'
import type { ScriptReport, DiscoverResult } from './types.ts'

import { readSettings } from './settings.ts'
import { classifyScript } from './classify.ts'
import { inspectTsconfig } from './tsconfig.ts'
import { judge, buildFixes } from './evaluate.ts'
import { findRoot, listPackages, resolveTasks } from './turbo.ts'

export interface DiscoverOptions {
  /** 从哪个目录开始找仓库根目录，默认 `process.cwd()` */
  cwd?: string
}

export async function discover(options: DiscoverOptions = {}): Promise<DiscoverResult> {
  const root = findRoot(options.cwd ?? process.cwd())
  const packages = await listPackages(root)
  const settings = new Map(
    packages.map((workspacePackage) => {
      const file = path.join(workspacePackage.directory, 'package.json')
      const packageJson = JSON.parse(readFileSync(path.join(root, file), 'utf8')) as Record<
        string,
        unknown
      >
      return [workspacePackage.name, readSettings(packageJson, file)] as const
    }),
  )
  const rootTools: Record<string, Override> = settings.get('//')?.tools ?? {}

  const candidates = await Promise.all(
    packages.flatMap((workspacePackage) => {
      const packageDirectory = path.join(root, workspacePackage.directory)
      const own = settings.get(workspacePackage.name)!
      const inspections = new Map<string, ReturnType<typeof inspectTsconfig>>()
      const context = {
        inspectTsconfig: (tool: string, project: string) => {
          const key = `${tool}\0${project}`
          if (!inspections.has(key))
            inspections.set(key, inspectTsconfig(packageDirectory, tool, project))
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

  const declared = await resolveTasks(
    root,
    candidates.map((candidate) => candidate.script),
  )
  const scripts: ScriptReport[] = candidates.map((candidate) => {
    const withDeclared: Candidate = { ...candidate }
    const task = declared.get(`${candidate.package}#${candidate.script}`)
    if (task) withDeclared.declared = task
    return { ...withDeclared, ...judge(withDeclared) }
  })

  return {
    fixes: buildFixes(scripts, (file) => existsSync(path.join(root, file))),
    packageCount: packages.length,
    root,
    scripts,
  }
}
