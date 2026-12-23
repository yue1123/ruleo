/** 生成到哪个包、用哪个框架的模板 */

import path from 'node:path'

import type { Generator } from './types.ts'
import type { newArguments } from './index.ts'
import type { Context, Framework, WorkspacePackage } from '../../index.ts'

import { generateError } from './errors.ts'
import { ruleoCommand } from '../../index.ts'

type NewContext = Context<typeof newArguments>

export interface Target {
  /** 基准目录，相对仓库根目录，根目录是 `.` */
  base: string
  /** 模板目录，相对模板仓库根目录 */
  directory: string
  /** 分框架的生成器选中的框架 */
  framework?: Framework
}

export async function chooseTarget(context: NewContext, generator: Generator): Promise<Target> {
  if (generator.base === 'root') {
    const { package: unused } = context.args
    if (unused === undefined) return { base: '.', directory: generator.files }
    throw generateError(
      'PACKAGE_UNUSED',
      `去掉 --package ${unused}：生成器 ${generator.generator} 写到仓库根目录，不选包。`,
    )
  }
  const owner = await targetPackage(context)
  if ('files' in generator) return { base: owner.dir, directory: generator.files }
  const versions = Object.keys(generator.frameworks).join('、')
  const { framework } = owner
  if (framework === undefined) {
    throw generateError(
      'NO_FRAMEWORK',
      `用 --package 换一个 ${versions} 的包：生成器 ${generator.generator} 按包的框架选版本（有 ${versions}），但 ${owner.name} 的 dependencies / peerDependencies 里认不出框架（没有 vue 和 react，或两个都有）。`,
    )
  }
  const directory = generator.frameworks[framework]
  if (directory === undefined) {
    throw generateError(
      'FRAMEWORK_UNSUPPORTED',
      `用 --package 换一个 ${versions} 的包，或在模板仓库里给生成器 ${generator.generator} 加上 ${framework} 版本：${owner.name} 用的是 ${framework}，这个生成器只有 ${versions} 版本。`,
    )
  }
  return { base: owner.dir, directory, framework }
}

/**
 * --package 写包名或相对仓库根目录的目录；没写时是当前目录所在的包。
 * monorepo 的根目录只有本身是应用（认得出框架）时才默认选它：agent 常在根目录运行，不能悄悄写到根目录的 src/
 */
async function targetPackage({ args, cwd, workspace }: NewContext): Promise<WorkspacePackage> {
  if (args.package === undefined) {
    const owner = await workspace.packageOf(cwd)
    if (owner === undefined) {
      throw generateError(
        'NO_PACKAGE',
        '加上 --package <包名或目录>，或到包的目录里运行：当前目录不属于任何包（仓库根目录也没有 package.json）。',
      )
    }
    const { length: count } = await workspace.packages()
    if (count === 1 || owner.dir !== '.' || owner.framework !== undefined) return owner
    throw generateError(
      'NO_PACKAGE',
      '加上 --package <包名或目录>，或到包的目录里运行：当前目录不属于任何子包，根目录的 dependencies / peerDependencies 里也认不出框架，不像是应用。确实要写到根目录时用 --package .。',
    )
  }
  const input = args.package
  const directory = path.posix.normalize(input.replaceAll('\\', '/')).replace(/(?<=.)\/$/u, '')
  const packages = await workspace.packages()
  const found =
    packages.find((candidate) => candidate.name === input) ??
    packages.find((candidate) => candidate.dir === directory)
  if (found !== undefined) return found
  throw generateError(
    'UNKNOWN_PACKAGE',
    `把 --package ${input} 换成仓库里的包名或相对根目录的目录：没有这个包，${ruleoCommand()} info 列出所有包。`,
  )
}
