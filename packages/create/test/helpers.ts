/**
 * 测试用的临时模板仓库：写入文件，按需 git init 并提交，真实运行 CLI。
 */

import path from 'node:path'
import { tmpdir } from 'node:os'
import { afterAll } from 'vitest'
import { fileURLToPath } from 'node:url'
import { spawnSync, execFileSync } from 'node:child_process'
import { rmSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'

import type { Template } from '../src/manifest.ts'

const PKG_ROOT = fileURLToPath(new URL('..', import.meta.url))
const CLI = path.join(PKG_ROOT, 'src/cli.ts')

const temporaryDirectories: string[] = []

afterAll(() => {
  for (const directory of temporaryDirectories) rmSync(directory, { recursive: true, force: true })
})

export function temporaryDirectory(): string {
  const directory = mkdtempSync(path.join(tmpdir(), 'create-test-'))
  temporaryDirectories.push(directory)
  return directory
}

type FileContent = Record<string, unknown> | string

/** 把文件写进目录；对象写成 JSON */
export function writeFiles(root: string, files: Record<string, FileContent>): void {
  for (const [file, content] of Object.entries(files)) {
    const target = path.join(root, file)
    mkdirSync(path.dirname(target), { recursive: true })
    writeFileSync(
      target,
      typeof content === 'string' ? content : `${JSON.stringify(content, undefined, 2)}\n`,
    )
  }
}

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

/** BASIC_REPO 里的模板 */
export const BASIC_TEMPLATE: Template = {
  name: 'app',
  description: '测试应用',
  layers: ['base', 'lint'],
}

/** 建模板仓库；`shouldCommit` 为真时 git init 并提交到 main */
export function templateRepository(
  files: Record<string, FileContent>,
  shouldCommit = false,
): string {
  const root = temporaryDirectory()
  writeFiles(root, files)
  if (shouldCommit) {
    git(root, 'init', '--quiet', '--initial-branch=main')
    git(root, 'add', '.')
    git(root, 'commit', '--quiet', '--no-verify', '-m', 'init')
  }
  return root
}

export function git(cwd: string, ...gitArguments: string[]): string {
  return execFileSync('git', gitArguments, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    },
  }).trim()
}

export interface CliResult {
  status: number | null
  stdout: string
  stderr: string
}

/** 非交互地运行 CLI（stdin 不是终端） */
export function runCli(cwd: string, ...cliArguments: string[]): CliResult {
  return runCliWithEnvironment(cwd, {}, ...cliArguments)
}

/** 同 runCli，额外设置环境变量 */
export function runCliWithEnvironment(
  cwd: string,
  environment: Record<string, string>,
  ...cliArguments: string[]
): CliResult {
  const result = spawnSync(process.execPath, [CLI, ...cliArguments], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, ...environment },
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  return { status: result.status, stdout: result.stdout, stderr: result.stderr }
}

export function readJson(file: string): Record<string, unknown> {
  return JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
}
