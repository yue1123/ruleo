/**
 * create-ruleo 只是把参数转给 ruleo create：起真实的进程，确认参数、输出和退出码都原样过去。
 * 创建本身的用例在 @ruleo/cli 的 test/create/ 下。
 */

import path from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { it, expect, afterAll } from 'vitest'
import { spawnSync } from 'node:child_process'
import { rmSync, mkdirSync, existsSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs'

const BIN = fileURLToPath(new URL('../src/bin.ts', import.meta.url))

const directories: string[] = []

afterAll(() => {
  for (const directory of directories) rmSync(directory, { recursive: true, force: true })
})

function temporaryDirectory(files: Record<string, string> = {}): string {
  const created = mkdtempSync(path.join(tmpdir(), 'create-bin-'))
  // macOS 的临时目录是软链接：用真实路径，和输出里的路径才对得上
  const directory = realpathSync(created)
  directories.push(directory)
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(directory, file)), { recursive: true })
    writeFileSync(path.join(directory, file), content)
  }
  return directory
}

function runCreate(cwd: string, ...argv: string[]) {
  const result = spawnSync(process.execPath, [BIN, ...argv], { cwd, encoding: 'utf8' })
  return { status: result.status, stdout: result.stdout, stderr: result.stderr }
}

const SOURCE_FILES = {
  'templates.json': JSON.stringify({
    schemaVersion: 1,
    templates: { app: { description: '测试应用', layers: ['base'] } },
  }),
  'layers/base/package.json': JSON.stringify({ name: 'placeholder', private: true }),
  'templates/app/src/main.ts': "console.log('app')\n",
}

it('等同于 ruleo create：生成项目，输出和退出码来自 ruleo', () => {
  const source = temporaryDirectory(SOURCE_FILES)
  const cwd = temporaryDirectory()
  const result = runCreate(cwd, 'my-app', '--template', 'app', '--source', source)
  expect(result.stderr).toBe('')
  expect(result.status).toBe(0)
  expect(result.stdout).toContain('已创建 my-app：模板 app，')
  expect(existsSync(path.join(cwd, 'my-app/src/main.ts'))).toBe(true)
})

it('报错和 --json 也原样过去', () => {
  const cwd = temporaryDirectory()
  const failed = runCreate(cwd, 'my-app', '--template', 'app')
  expect(failed.status).toBe(2)
  expect(failed.stderr.split('\n', 1)[0]).toBe(
    '加上 --source <模板仓库的 git 地址或本地目录>：ruleo.config.ts 里没有读到 generate.source，也还没有配置默认的模板仓库。',
  )
  const json = runCreate(cwd, '--json', 'my-app', '--template', 'app')
  expect(JSON.parse(json.stdout)).toMatchObject({ error: { code: 'CREATE_NO_SOURCE' } })
})

it('当前目录所在项目的 ruleo.config.ts 读不了时照样能建（还没 pnpm install 的仓库）', () => {
  const source = temporaryDirectory(SOURCE_FILES)
  const cwd = temporaryDirectory({
    'package.json': JSON.stringify({ name: 'team', private: true }),
    'ruleo.config.ts':
      "import { defineConfig } from '@ruleo/not-installed'\n\nexport default defineConfig({})\n",
  })
  const result = runCreate(cwd, 'my-app', '--template', 'app', '--source', source)
  expect(result.status, result.stderr).toBe(0)
  expect(result.stderr).toContain('create 不依赖项目配置，这次跳过它照常执行')
  expect(existsSync(path.join(cwd, 'my-app/src/main.ts'))).toBe(true)
})
