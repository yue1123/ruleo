/**
 * 把组合好的模板写进目标目录：根目录 package.json 的 name 改成项目名、依赖按字母排序，
 * 模板来源写进 ruleo.config.ts（见 provenance.ts）。
 */

import path from 'node:path'
import { statSync, mkdirSync, existsSync, readdirSync, writeFileSync } from 'node:fs'

import type { Template } from './manifest.ts'
import type { SourceOrigin } from './source.ts'

import { isRecord } from './json.ts'
import { TemplateError } from './errors.ts'
import { PACKAGE_JSON, compareStrings, composeTemplate } from './compose.ts'
import { runGitOrThrow, isInsideWorkTree, assertGitAvailable } from './git.ts'
import { provenanceOf, projectConfig, PROJECT_CONFIG_FILE } from './provenance.ts'

export interface GenerateOptions {
  /** 模板仓库根目录 */
  templateRoot: string
  template: Template
  /** 只读模板仓库里的这些文件（见 FetchedSource.files），不写时读目录下的所有文件 */
  templateFiles?: ReadonlySet<string>
  /** 相对路径按 cwd 解析 */
  targetDirectory: string
  /** 不用进程的 cwd：库里的路径都按调用方给的解析 */
  cwd: string
  /** 模板仓库拉到的是哪一份（FetchedSource.origin），和模板名一起写进 ruleo.config.ts 的 template */
  origin?: SourceOrigin
}

export interface WrittenDirectory {
  /** 写入的文件，相对目标目录 */
  files: string[]
  /** 是否执行了 git init（目标目录已在某个 git 仓库里时不执行） */
  gitInitialized: boolean
}

export interface GenerateResult extends WrittenDirectory {
  projectName: string
}

const DEPENDENCY_FIELDS = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
] as const

/** npm 包名：小写，可带 scope */
const PACKAGE_NAME_PATTERN = /^(?:@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/

export async function generate(options: GenerateOptions): Promise<GenerateResult> {
  const { cwd } = options
  // 根目录 package.json 的 name 取目标目录名
  const projectName = path.basename(path.resolve(cwd, options.targetDirectory))
  validateProjectName(projectName)
  checkTargetDirectory(options.targetDirectory, cwd)
  // 写完文件还要用 git：现在就确认，免得没装 git 时留下写了一半的目录，照报错装好 git 再运行又撞上「不是空目录」
  await assertGitAvailable()

  const output = renderTemplate({ ...options, projectName })
  return { projectName, ...(await writeNewDirectory(options.targetDirectory, output, cwd)) }
}

/**
 * 把一组文件（键是相对路径，用 / 分隔）写进新目录，不在 git 仓库里时 `git init`。
 * 目录能不能用、有没有 git 由调用方先查（checkTargetDirectory、assertGitAvailable）。
 */
export async function writeNewDirectory(
  directory: string,
  contents: ReadonlyMap<string, Buffer | string>,
  cwd: string,
): Promise<WrittenDirectory> {
  const targetDirectory = path.resolve(cwd, directory)
  try {
    mkdirSync(targetDirectory, { recursive: true })
    for (const [file, content] of contents) {
      const target = path.join(targetDirectory, file)
      mkdirSync(path.dirname(target), { recursive: true })
      writeFileSync(target, content)
    }
  } catch (error) {
    throw new TemplateError(
      `写入 ${directory} 失败，检查这个目录的写权限后，清空它再运行。\n${String(error)}`,
    )
  }

  const isInsideRepository = await isInsideWorkTree(targetDirectory)
  if (!isInsideRepository) await initGit(targetDirectory)
  return {
    files: [...contents.keys()].toSorted(compareStrings),
    gitInitialized: !isInsideRepository,
  }
}

export interface RenderOptions extends Pick<
  GenerateOptions,
  'origin' | 'template' | 'templateFiles' | 'templateRoot'
> {
  /** 写进根目录 package.json 的 name */
  projectName: string
}

/** 模板生成的项目有哪些文件、内容是什么，不写文件。键是相对项目根目录的路径（用 / 分隔） */
export function renderTemplate(options: RenderOptions): Map<string, Buffer> {
  const { templateRoot, template, templateFiles, projectName, origin } = options
  const { files, packageJsons } = composeTemplate(templateRoot, template, templateFiles)
  const output = new Map(files)
  for (const [file, packageJson] of packageJsons) {
    const finalized = file === PACKAGE_JSON ? { ...packageJson, name: projectName } : packageJson
    output.set(file, packageJsonContent(finalized))
  }
  const config = projectConfig(provenanceOf(template, origin), {
    existing: files.get(PROJECT_CONFIG_FILE)?.toString('utf8'),
    hasCli: isInstalled(packageJsons.get(PACKAGE_JSON), '@ruleo/cli'),
  })
  output.set(PROJECT_CONFIG_FILE, Buffer.from(config))
  return output
}

function isInstalled(packageJson: Record<string, unknown> | undefined, name: string): boolean {
  return ['dependencies', 'devDependencies'].some((field) => {
    const dependencies = packageJson?.[field]
    return isRecord(dependencies) && Object.hasOwn(dependencies, name)
  })
}

/** 写进文件的样子：name 在最前面，依赖排序，两格缩进 */
export function packageJsonContent(packageJson: Record<string, unknown>): Buffer {
  return Buffer.from(`${JSON.stringify(normalizePackageJson(packageJson), undefined, 2)}\n`)
}

export function validateProjectName(name: string): void {
  if (!PACKAGE_NAME_PATTERN.test(name) || name.length > 214) {
    throw new TemplateError(
      `项目名 ${name} 不能作为 npm 包名：目录名就是项目名，只能用小写字母、数字和 - . _ ~。`,
    )
  }
}

/**
 * 目标目录必须不存在或为空；`directory` 按使用者写的原样出现在报错里，相对路径按 cwd 解析。
 * CLI 在拉取模板仓库之前先调用一次，免得白等一次拉取。
 */
export function checkTargetDirectory(directory: string, cwd: string): void {
  const resolved = path.resolve(cwd, directory)
  if (!existsSync(resolved)) return
  let entries: string[]
  try {
    if (!statSync(resolved).isDirectory()) {
      throw new TemplateError(`${directory} 已经存在，而且不是目录，换一个目录名。`)
    }
    entries = readdirSync(resolved)
  } catch (error) {
    if (error instanceof TemplateError) throw error
    throw new TemplateError(
      `读不了 ${directory}，检查它的权限，或者换一个目录名。\n${String(error)}`,
    )
  }
  if (entries.length > 0) {
    throw new TemplateError(`${directory} 不是空目录，换一个目录名或先清空它。`)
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

/** lefthook 的 prepare 脚本要在 git 仓库里才能装上 hooks */
async function initGit(directory: string): Promise<void> {
  await runGitOrThrow(
    ['init', '--quiet', '--initial-branch=main'],
    { cwd: directory },
    `文件已写好，但 git init 失败，在 ${directory} 里手动运行 git init。`,
  )
}
