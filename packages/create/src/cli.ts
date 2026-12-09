#!/usr/bin/env node
/**
 * create-ruleo：从模板仓库创建项目。
 *
 *   create-ruleo [目录] [--template <模板>] [--source <地址>] [--ref <ref>]
 *
 * 没写目录或模板时在终端里询问；非交互环境（CI、agent）必须写全。
 */

import path from 'node:path'
import { parseArgs } from 'node:util'
import { readFileSync } from 'node:fs'
import { log, text, intro, outro, cancel, select, isCancel } from '@clack/prompts'

import type { Template } from './manifest.ts'

import { CreateError } from './errors.ts'
import { readManifest } from './manifest.ts'
import { DEFAULT_REF, fetchSource, DEFAULT_SOURCE } from './source.ts'
import { generate, validateProjectName, checkTargetDirectory } from './generate.ts'

const HELP = `用法：create-ruleo [目录] [--template <模板>] [--source <地址>] [--ref <ref>]

从模板仓库创建项目，沿用 @ruleo/* 的统一规范（TS、lint、样式检查、依赖检查、Git hooks、测试）。
用哪些工具由模板决定，创建时不能关掉；要调整某条规则，在生成的配置文件里用共享包的 rules 选项。

  目录             项目目录，目录名就是 package.json 的 name；不写时询问
  -t, --template   模板名；不写时列出模板仓库里的模板供选择
  --source         模板仓库：git 地址，或本地目录（调试模板用，不写 --ref 时直接读工作区）${
    DEFAULT_SOURCE === undefined ? '' : `\n                   默认 ${DEFAULT_SOURCE}`
  }
  --ref            分支、tag 或 commit，默认 ${DEFAULT_REF}
  -h, --help       显示帮助`

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { short: 'h', type: 'boolean' },
      ref: { type: 'string' },
      source: { type: 'string' },
      template: { short: 't', type: 'string' },
    },
  })
  if (values.help) {
    process.stdout.write(`${HELP}\n`)
    return 0
  }
  if (positionals.length > 1) {
    throw new CreateError(`只能写一个目录，收到了 ${positionals.join('、')}。`)
  }
  const source = values.source ?? DEFAULT_SOURCE
  if (source === undefined) {
    throw new CreateError(
      '还没有配置默认的模板仓库，用 --source 指定模板仓库的 git 地址或本地目录。',
    )
  }
  const isInteractive = process.stdin.isTTY && process.stdout.isTTY

  if (isInteractive) intro('create-ruleo')
  const directory = positionals[0] ?? (isInteractive ? await askDirectory() : undefined)
  if (directory === undefined) {
    throw new CreateError('非交互环境下要写出项目目录：create-ruleo <目录> --template <模板>。')
  }

  // 拉取模板仓库可能要等网络，先检查不依赖模板的部分
  validateProjectName(path.basename(path.resolve(directory)))
  checkTargetDirectory(directory)

  const fetched = fetchSource(source, values.ref)
  try {
    const { templates } = readManifest(fetched.directory)
    const template = await chooseTemplate(templates, values.template, isInteractive)
    const result = generate({
      templateRoot: fetched.directory,
      templateFiles: fetched.files,
      template,
      targetDirectory: directory,
    })
    const relative = path.relative(process.cwd(), path.resolve(directory)) || '.'
    const lines = [
      `已创建 ${result.projectName}：模板 ${template.name}，${result.files.length} 个文件`,
      `模板来源：${fetched.description}`,
      ...(result.gitInitialized ? [] : ['目标目录已经在一个 git 仓库里，没有执行 git init']),
      '',
      '接下来：',
      ...(relative === '.' ? [] : [`  cd ${relative}`]),
      '  pnpm install',
      ...scriptHints(path.resolve(directory)),
    ]
    if (isInteractive) outro(lines.join('\n'))
    else process.stdout.write(`${lines.join('\n')}\n`)
  } finally {
    fetched.cleanup()
  }
  return 0
}

async function askDirectory(): Promise<string> {
  const answer = await text({
    message: '项目目录（目录名就是 package.json 的 name）',
    placeholder: 'my-app',
    validate: (value) => {
      if (value === undefined || value.trim() === '') return '写一个目录名'
      try {
        validateProjectName(path.basename(path.resolve(value)))
      } catch (error) {
        return error instanceof CreateError ? error.message : String(error)
      }
      return
    },
  })
  if (isCancel(answer)) throw new Cancelled()
  return answer.trim()
}

async function chooseTemplate(
  templates: Template[],
  name: string | undefined,
  isInteractive: boolean,
): Promise<Template> {
  const list = templates.map((template) => `  ${template.name}  ${template.description}`).join('\n')
  if (name !== undefined) {
    const found = templates.find((template) => template.name === name)
    if (found) return found
    throw new CreateError(`模板仓库里没有模板 ${name}，--template 写下面其中一个：\n${list}`)
  }
  if (!isInteractive) {
    throw new CreateError(`非交互环境下要用 --template 指定模板，可选：\n${list}`)
  }
  const answer = await select({
    message: '选择模板',
    options: templates.map((template) => ({
      value: template.name,
      label: template.name,
      hint: template.description,
    })),
  })
  if (isCancel(answer)) throw new Cancelled()
  return templates.find((template) => template.name === answer)!
}

/** 列出生成的项目里常用的脚本，没有的不提 */
function scriptHints(directory: string): string[] {
  try {
    const { scripts } = JSON.parse(readFileSync(path.join(directory, 'package.json'), 'utf8')) as {
      scripts?: Record<string, string>
    }
    return ['dev', 'build', 'verify']
      .filter((name) => scripts?.[name] !== undefined)
      .map((name) => `  pnpm ${name}`)
  } catch {
    return []
  }
}

class Cancelled extends Error {}

try {
  process.exitCode = await main()
} catch (error) {
  if (error instanceof Cancelled) {
    cancel('已取消')
    process.exitCode = 130
  } else if (error instanceof CreateError || (error instanceof TypeError && 'code' in error)) {
    if (process.stdin.isTTY && process.stdout.isTTY) log.error(error.message)
    else process.stderr.write(`${error.message}\n`)
    process.exitCode = 1
  } else {
    throw error
  }
}
