/**
 * create 的用例共用：临时的模板仓库（templates.json + 层 + 模板），拉取走真实的 @ruleo/templates，不 mock。
 */

import path from 'node:path'
import { expect } from 'vitest'
import { pathToFileURL } from 'node:url'

import type { FileContent } from '../helpers.ts'

import { runCli } from '../../src/testing.ts'
import { project, commitAll } from '../helpers.ts'

/** 一个最小的模板仓库：两个层 + 一个模板 */
export const BASIC_REPO: Record<string, FileContent> = {
  'templates.json': {
    schemaVersion: 1,
    templates: { app: { description: '测试应用', layers: ['base', 'lint'] } },
  },
  'README.md': '模板仓库自己的说明，不应进入生成的项目\n',
  'layers/base/package.json': {
    name: 'placeholder',
    private: true,
    scripts: { format: 'prettier --write .' },
    devDependencies: { typescript: '~6.0.3', prettier: '^3.0.0' },
  },
  'layers/base/.gitignore': 'node_modules\n',
  'layers/lint/package.json': {
    scripts: { lint: 'eslint .' },
    devDependencies: { eslint: '^10.0.0' },
  },
  'layers/lint/.oxlintrc.json': '{}\n',
  'templates/app/package.json': {
    scripts: { dev: 'vite' },
    dependencies: { vue: '^3.5.0' },
  },
  'templates/app/src/main.ts': "console.log('app')\n",
}

/** 建模板仓库；`shouldCommit` 为真时 git init 并提交到 main */
export function templateRepository(
  files: Record<string, FileContent> = BASIC_REPO,
  shouldCommit = false,
): string {
  const root = project(files)
  if (shouldCommit) commitAll(root)
  return root
}

/** 项目的 ruleo.config.ts 里记下的模板来源。每次重新加载：升级前后内容不一样 */
export async function templateOf(directory: string): Promise<Record<string, string> | undefined> {
  const { href } = pathToFileURL(path.join(directory, 'ruleo.config.ts'))
  const { default: config } = (await import(`${href}?${String(Math.random())}`)) as {
    default: { template?: Record<string, string> }
  }
  return config.template
}

/** 不在任何 git 仓库、pnpm 工作区里的空目录 */
export function emptyDirectory(): string {
  return project({})
}

/** 报错的用例：退出码 2、stdout 是空的、stderr 第一行是 `message`，--json 的 code 是 `CREATE_${code}` */
export async function expectError(
  cwd: string,
  argv: string[],
  code: string,
  message: string | RegExp,
): Promise<string> {
  const { exitCode, stdout, stderr } = await runCli(['create', ...argv], { cwd })
  expect({ exitCode, stdout }).toEqual({ exitCode: 2, stdout: '' })
  const firstLine = stderr.split('\n', 1)[0]
  if (typeof message === 'string') expect(firstLine).toBe(message)
  else expect(firstLine).toMatch(message)
  const json = await runCli(['create', '--json', ...argv], { cwd })
  const output = JSON.parse(json.stdout) as { error?: { code: string } }
  expect(output.error?.code).toBe(`CREATE_${code}`)
  return stderr
}
