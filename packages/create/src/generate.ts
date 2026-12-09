/**
 * 把组合好的模板写进目标目录：根目录 package.json 的 name 改成项目名，依赖按字母排序。
 */

import path from 'node:path'
import { statSync, mkdirSync, existsSync, readdirSync, writeFileSync } from 'node:fs'

import type { Template } from './manifest.ts'

import { CreateError } from './errors.ts'
import { runGit, assertGitAvailable } from './git.ts'
import { PACKAGE_JSON, compareStrings, composeTemplate } from './compose.ts'

export interface GenerateOptions {
  /** 模板仓库根目录 */
  templateRoot: string
  template: Template
  /** 只读模板仓库里的这些文件（见 FetchedSource.files），不写时读目录下的所有文件 */
  templateFiles?: ReadonlySet<string> | undefined
  targetDirectory: string
  /** 写进根目录 package.json 的 name，默认取目标目录名 */
  projectName?: string
}

export interface GenerateResult {
  projectName: string
  /** 写入的文件，相对目标目录 */
  files: string[]
  /** 是否执行了 git init（目标目录已在某个 git 仓库里时不执行） */
  gitInitialized: boolean
}

const DEPENDENCY_FIELDS = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
] as const

/** npm 包名：小写，可带 scope */
const PACKAGE_NAME_PATTERN = /^(?:@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/

export function generate(options: GenerateOptions): GenerateResult {
  const targetDirectory = path.resolve(options.targetDirectory)
  const projectName = options.projectName ?? path.basename(targetDirectory)
  validateProjectName(projectName)
  checkTargetDirectory(options.targetDirectory)
  // 写完文件还要用 git：现在就确认，免得没装 git 时留下写了一半的目录，照报错装好 git 再运行又撞上「不是空目录」
  assertGitAvailable()

  const { files, packageJsons } = composeTemplate(
    options.templateRoot,
    options.template,
    options.templateFiles,
  )
  const output = new Map(files)
  for (const [file, packageJson] of packageJsons) {
    const finalized = file === PACKAGE_JSON ? { ...packageJson, name: projectName } : packageJson
    const json = JSON.stringify(normalizePackageJson(finalized), undefined, 2)
    output.set(file, Buffer.from(`${json}\n`))
  }

  const written: string[] = []
  try {
    mkdirSync(targetDirectory, { recursive: true })
    for (const [file, content] of output) {
      written.push(file)
      const target = path.join(targetDirectory, file)
      mkdirSync(path.dirname(target), { recursive: true })
      writeFileSync(target, content)
    }
  } catch (error) {
    throw new CreateError(
      `写入 ${options.targetDirectory} 失败，检查这个目录的写权限后，清空它再运行。\n${String(error)}`,
    )
  }

  const isInsideRepository = isInsideGitRepository(targetDirectory)
  if (!isInsideRepository) initGit(targetDirectory)
  return {
    projectName,
    files: written.toSorted(compareStrings),
    gitInitialized: !isInsideRepository,
  }
}

export function validateProjectName(name: string): void {
  if (!PACKAGE_NAME_PATTERN.test(name) || name.length > 214) {
    throw new CreateError(
      `项目名 ${name} 不能作为 npm 包名：目录名就是项目名，只能用小写字母、数字和 - . _ ~。`,
    )
  }
}

/**
 * 目标目录必须不存在或为空；`directory` 按使用者写的原样出现在报错里。
 * CLI 在拉取模板仓库之前先调用一次，免得白等一次拉取。
 */
export function checkTargetDirectory(directory: string): void {
  const resolved = path.resolve(directory)
  if (!existsSync(resolved)) return
  let entries: string[]
  try {
    if (!statSync(resolved).isDirectory()) {
      throw new CreateError(`${directory} 已经存在，而且不是目录，换一个目录名。`)
    }
    entries = readdirSync(resolved)
  } catch (error) {
    if (error instanceof CreateError) throw error
    throw new CreateError(`读不了 ${directory}，检查它的权限，或者换一个目录名。\n${String(error)}`)
  }
  if (entries.length > 0) {
    throw new CreateError(`${directory} 不是空目录，换一个目录名或先清空它。`)
  }
}

/** name 放在最前面，依赖按字母排序（与 pnpm add 写出的顺序一致） */
function normalizePackageJson(packageJson: Record<string, unknown>): Record<string, unknown> {
  const { name, ...rest } = packageJson
  const result: Record<string, unknown> = name === undefined ? rest : { name, ...rest }
  for (const field of DEPENDENCY_FIELDS) {
    const dependencies = result[field]
    if (typeof dependencies === 'object' && dependencies !== null) {
      result[field] = Object.fromEntries(
        Object.entries(dependencies).toSorted(([a], [b]) => compareStrings(a, b)),
      )
    }
  }
  return result
}

function isInsideGitRepository(directory: string): boolean {
  return runGit(['rev-parse', '--is-inside-work-tree'], directory).status === 0
}

/** lefthook 的 prepare 脚本要在 git 仓库里才能装上 hooks */
function initGit(directory: string): void {
  const result = runGit(['init', '--quiet', '--initial-branch=main'], directory)
  if (result.status !== 0) {
    throw new CreateError(
      `项目已生成，但 git init 失败，在 ${directory} 里手动运行 git init。\n${result.stderr.trim()}`,
    )
  }
}
