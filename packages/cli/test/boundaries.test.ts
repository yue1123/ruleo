/**
 * 模块之间的依赖方向由本包 eslint.config.ts 的 import/no-restricted-paths 守着。
 * 这里故意写出越界的引用，确认规则真的会报：规则配错了（路径、except 写错）时 lint 不会有任何提示。
 * 文件不落盘，用 ESLint 的接口检查一段文字，文件名决定它算哪个模块。
 */

import path from 'node:path'
import { ESLint } from 'eslint'
import { it, expect, describe, beforeAll } from 'vitest'

import { PACKAGE_ROOT } from './helpers.ts'

const RULE = 'import/no-restricted-paths'

const linter: { eslint?: ESLint } = {}

beforeAll(() => {
  linter.eslint = new ESLint({ cwd: PACKAGE_ROOT })
})

/** 在 `file` 里引用 `specifier` 时，依赖方向的规则报了什么 */
async function violations(file: string, specifier: string): Promise<string[]> {
  const code = `import * as target from '${specifier}'\n\nexport const used = target\n`
  const results = await linter.eslint?.lintText(code, { filePath: path.join(PACKAGE_ROOT, file) })
  const messages = results?.[0]?.messages ?? []
  // 解析失败时规则根本没跑，不能当成「没有越界」
  expect(messages.filter((message) => message.fatal === true)).toEqual([])
  return messages.filter((message) => message.ruleId === RULE).map((message) => message.message)
}

describe('依赖方向', () => {
  it.each([
    ['插件引用内核', 'src/plugins/check/probe.ts', '../../core/errors.ts', '插件只能引用公开入口'],
    [
      '插件引用插件 API 的内部文件',
      'src/plugins/check/probe.ts',
      '../../api/define.ts',
      '插件只能引用公开入口',
    ],
    ['插件引用内核入口', 'src/plugins/check/probe.ts', '../../main.ts', '插件只能引用公开入口'],
    [
      '插件引用另一个插件',
      'src/plugins/check/probe.ts',
      '../turbo-discover/discover.ts',
      '内置插件之间不互相引用',
    ],
    [
      '反过来也一样',
      'src/plugins/turbo-discover/probe.ts',
      '../check/script.ts',
      '内置插件之间不互相引用',
    ],
    [
      '内核引用插件',
      'src/core/run/probe.ts',
      '../../plugins/check/index.ts',
      '内核从 src/api/ 引用类型',
    ],
    ['内核引用公开入口', 'src/core/run/probe.ts', '../../index.ts', '内核从 src/api/ 引用类型'],
    [
      '执行阶段引用解析阶段',
      'src/core/run/probe.ts',
      '../command-line/parse.ts',
      'src/core/run 只能引用',
    ],
    [
      '解析阶段引用执行阶段',
      'src/core/command-line/probe.ts',
      '../run/execute.ts',
      'src/core/command-line 只能引用',
    ],
    [
      '服务引用执行阶段',
      'src/core/services/probe.ts',
      '../run/context.ts',
      'src/core/services 只能引用',
    ],
    [
      '插件 API 引用内核',
      'src/api/probe.ts',
      '../core/errors.ts',
      'src/api/ 是插件和内核之间的契约',
    ],
  ])('%s：报错', async (_, file, specifier, message) => {
    const reported = await violations(file, specifier)
    expect(reported).toHaveLength(1)
    expect(reported[0]).toContain(message)
  })

  it.each([
    ['插件引用公开入口', 'src/plugins/check/probe.ts', '../../index.ts'],
    ['插件引用自己目录里的文件', 'src/plugins/turbo-discover/probe.ts', './discover.ts'],
    ['内核引用插件 API', 'src/core/run/probe.ts', '../../api/context.ts'],
    ['执行阶段引用注册表', 'src/core/run/probe.ts', '../registry/create.ts'],
    ['服务之间互相引用', 'src/core/services/probe.ts', './workspace.ts'],
    ['内核入口引用插件列表', 'src/probe.ts', './plugins/index.ts'],
  ])('%s：放行', async (_, file, specifier) => {
    expect(await violations(file, specifier)).toEqual([])
  })
})

/** `file` 里写了这段代码时，本包自己的规则（eslint.config.ts 里 `cli/` 开头的）报了哪几条 */
async function restricted(file: string, code: string): Promise<string[]> {
  const results = await linter.eslint?.lintText(`${code}\n`, {
    filePath: path.join(PACKAGE_ROOT, file),
  })
  const messages = results?.[0]?.messages ?? []
  expect(messages.filter((message) => message.fatal === true)).toEqual([])
  return messages.flatMap(({ ruleId }) => (ruleId?.startsWith('cli/') === true ? [ruleId] : []))
}

describe('内置插件里只能在某处做的事', () => {
  const SPAWN = "import { spawn } from 'node:child_process'\n\n"
  const WRITE = "import { writeFile } from 'node:fs/promises'\n\nawait writeFile('a', 'b')"

  it.each([
    [
      "插件里自己起子进程又 stdio: 'inherit'",
      'src/plugins/check/probe.ts',
      `${SPAWN}spawn('pnpm', [], { stdio: 'inherit' })`,
      ['cli/no-stdio-inherit'],
    ],
    [
      'stdio 写成数组也一样',
      'src/plugins/run/probe.ts',
      `${SPAWN}spawn('pnpm', [], { stdio: ['inherit', 'pipe', 'pipe'] })`,
      ['cli/no-stdio-inherit'],
    ],
    [
      'ai 插件在 git.ts 以外起子进程',
      'src/plugins/ai/probe.ts',
      `${SPAWN}spawn('git', ['status'])`,
      ['cli/ai-no-child-process'],
    ],
    [
      '动态 import 也一样',
      'src/plugins/ai/probe.ts',
      "const { execFile } = await import('node:child_process')\n\nexecFile('git')",
      ['cli/ai-no-child-process'],
    ],
    ['ai 插件直接 writeFile', 'src/plugins/ai/probe.ts', WRITE, ['cli/ai-no-write-file']],
    [
      '经命名空间调用也一样',
      'src/plugins/ai/probe.ts',
      "import * as fs from 'node:fs'\n\nfs.writeFileSync('a', 'b')",
      ['cli/ai-no-write-file'],
    ],
  ])('%s：报错', async (_, file, code, rules) => {
    expect(await restricted(file, code)).toEqual(rules)
  })

  it.each([
    [
      '收下子进程的输出（管道）',
      'src/plugins/check/probe.ts',
      `${SPAWN}spawn('pnpm', [], { stdio: ['ignore', 'pipe', 'pipe'] })`,
    ],
    ['git.ts 自己起 git', 'src/plugins/ai/git.ts', `${SPAWN}spawn('git', ['status'])`],
    ['files.ts 自己写文件', 'src/plugins/ai/files.ts', WRITE],
    ['别的插件写文件', 'src/plugins/generate/probe.ts', WRITE],
    ['别的插件起子进程', 'src/plugins/turbo-discover/probe.ts', `${SPAWN}spawn('turbo', [])`],
    ['进程外壳把终端交给子进程', 'src/bin.ts', `${SPAWN}spawn('pnpm', [], { stdio: 'inherit' })`],
  ])('%s：放行', async (_, file, code) => {
    expect(await restricted(file, code)).toEqual([])
  })

  it.each([
    [
      'cli/no-stdio-inherit',
      'src/plugins/check/probe.ts',
      `${SPAWN}spawn('pnpm', [], { stdio: 'inherit' })`,
      'foreground(',
    ],
    [
      'cli/ai-no-child-process',
      'src/plugins/ai/probe.ts',
      `${SPAWN}spawn('git')`,
      'git.ts 的 git / gitBytes',
    ],
    ['cli/ai-no-write-file', 'src/plugins/ai/probe.ts', WRITE, 'writeFileSafely'],
  ])('%s 的报错写了改法', async (rule, file, code, remedy) => {
    const results = await linter.eslint?.lintText(`${code}\n`, {
      filePath: path.join(PACKAGE_ROOT, file),
    })
    const message = results?.[0]?.messages.find(({ ruleId }) => ruleId === rule)
    expect(message?.message).toContain(remedy)
  })
})
