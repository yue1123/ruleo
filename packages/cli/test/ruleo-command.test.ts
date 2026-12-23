/** 提示里的命令都经 ruleoCommand() 拼：直接写死 `pnpm ruleo`，只有全局安装的人照着敲会找不到命令 */

import path from 'node:path'
import { it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'

import { runCli } from '../src/testing.ts'
import { PACKAGE_ROOT } from './helpers.ts'

/** 可以写死的：默认值自己，和写进工具文件里的固定文字（跟着运行方式变的话，每次同步都会改文件） */
const ALLOWED = new Set(['api/ruleo-command.ts', 'launch.ts', 'plugins/ai/rules.ts'])

it('src/ 的代码里没有写死的 pnpm ruleo（注释不算）', () => {
  const source = path.join(PACKAGE_ROOT, 'src')
  const found = readdirSync(source, { recursive: true, encoding: 'utf8' })
    .map((file) => file.split(path.sep).join('/'))
    .filter((file) => file.endsWith('.ts') && !ALLOWED.has(file))
    .flatMap((file) =>
      readFileSync(path.join(source, file), 'utf8')
        .split('\n')
        .filter((line) => line.includes('pnpm ruleo') && !/^\s*(?:\*|\/\/|\/\*)/u.test(line))
        .map((line) => `${file}: ${line.trim()}`),
    )
  expect(found).toEqual([])
})

it('按这次的运行方式写：不会留着上一次的', async () => {
  const globalRun = await runCli(['--help'], { cwd: PACKAGE_ROOT, command: 'ruleo' })
  expect(globalRun.stdout).toContain('用法：ruleo <命令>')
  expect(globalRun.stdout).not.toContain('pnpm ruleo')
  const projectRun = await runCli(['--help'], { cwd: PACKAGE_ROOT })
  expect(projectRun.stdout).toContain('用法：pnpm ruleo <命令>')
})
