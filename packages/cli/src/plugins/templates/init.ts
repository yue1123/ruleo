/**
 * `pnpm ruleo templates init <目录>`：把内置的骨架（starter/）写成一个新的模板仓库，git init。
 * 只新建：目录不是空的就报错，不往已有的仓库里加文件。不联网，不装依赖。
 */

import path from 'node:path'
import { styleText } from 'node:util'

import { writeNewDirectory, assertGitAvailable, checkTargetDirectory } from '@ruleo/templates'

import type { initArguments } from './index.ts'

import { GENERATORS } from './starter/generators.ts'
import { defineRun, ruleoCommand } from '../../index.ts'
import { TEMPLATES, starterFiles } from './starter/index.ts'
import { templatesError, asTemplatesError } from './errors.ts'

/** `--json` 的 data */
export interface InitData {
  /** 模板仓库的绝对路径 */
  directory: string
  /** templates.json 里的模板名 */
  templates: string[]
  /** generators.json 里的生成器名 */
  generators: string[]
  /** 写入的文件，相对模板仓库 */
  files: string[]
  /** 目标目录已经在一个 git 仓库里时没有 git init */
  gitInitialized: boolean
}

export const run = defineRun<typeof initArguments>(async ({ args, cwd, mode, progress }) => {
  // 其他命令不支持 --patch 时只是不给补丁；这里照常执行就会真的建出仓库，和「只看改法」的意思相反
  if (mode.patch) {
    throw templatesError(
      'PATCH_UNSUPPORTED',
      '去掉 --patch：新建模板仓库要新建整个目录和 git 仓库，不能只输出补丁。',
    )
  }
  const { directory } = args
  // 空的目录名会被当成当前目录，多半是脚本里的变量没有值
  if (directory.trim() === '') {
    throw templatesError('EMPTY_OPTION', '给模板仓库的目录写上值：现在是空的。')
  }
  await asTemplatesError('TARGET_UNAVAILABLE', () => {
    checkTargetDirectory(directory, cwd)
  })
  // 写文件之前先确认，免得没装 git 时留下一个写好的目录，装好以后再运行又撞上「不是空目录」
  await asTemplatesError('GIT_MISSING', assertGitAvailable)

  const absolute = path.resolve(cwd, directory)
  const files = starterFiles(path.basename(absolute))
  const written = await asTemplatesError('WRITE_FAILED', () =>
    progress('新建模板仓库', () => writeNewDirectory(directory, files, cwd)),
  )

  const data: InitData = {
    directory: absolute,
    templates: Object.keys(TEMPLATES),
    generators: Object.keys(GENERATORS),
    ...written,
  }
  const muted = (text: string): string =>
    mode.color ? styleText('dim', text, { validateStream: false }) : text
  const source = sourceArgument(cwd, absolute)
  // 就在当前目录里建的仓库：试用的项目放到旁边，不要建进模板仓库里
  const project = source === '.' ? '../my-app' : 'my-app'
  const text = [
    '',
    `  已新建模板仓库 ${path.basename(absolute)}，${written.files.length} 个文件`,
    `  ${muted('项目模板')}  ${data.templates.join('、')}`,
    `  ${muted('生成器')}    ${data.generators.join('、')}`,
    ...(written.gitInitialized
      ? []
      : [`  ${muted('目标目录已经在一个 git 仓库里，没有执行 git init')}`]),
    '',
    `  ${muted('怎么改、怎么加模板和生成器，写在它的 README.md 里。先试一下：')}`,
    `    ${ruleoCommand()} generate list --source ${source}`,
    `    ${ruleoCommand()} create ${project} --template ${data.templates[0] ?? ''} --source ${source}`,
  ].join('\n')
  return { ok: true, data, text }
})

/** 从当前目录照着复制就能用的 --source；路径里有要加引号的字符时，各种 shell 的写法不一样，写成占位符 */
function sourceArgument(cwd: string, directory: string): string {
  const relative = path.relative(cwd, directory).replaceAll(path.sep, '/')
  if (relative === '') return '.'
  const source = relative.startsWith('../') ? relative : `./${relative}`
  return /^[\w./-]+$/u.test(source) ? source : '<模板仓库的目录>'
}
