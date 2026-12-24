/**
 * 对整个 src/ 都适用的几条约定，由本包 eslint.config.ts 里 `cli/` 开头的规则和 parseArgs 的限制守着
 *（依赖方向、内置插件自己的在 boundaries.test.ts）。
 * 这里故意违反，确认规则真的会报、报错写了改法：选择器写错时 lint 不会有任何提示。
 * 另外确认 src/core/ 下的每个模块都在 CORE_DEPENDENCIES 里登记过：没登记的模块引用谁都不受限。
 */

import path from 'node:path'
import { ESLint } from 'eslint'
import { readdirSync } from 'node:fs'
import { it, expect, describe, beforeAll } from 'vitest'

import { PACKAGE_ROOT } from './helpers.ts'

const linter: { eslint?: ESLint } = {}

beforeAll(() => {
  linter.eslint = new ESLint({ cwd: PACKAGE_ROOT })
})

/** `file` 里写了这段代码时，`rule` 报了什么 */
async function reported(rule: string, file: string, code: string): Promise<string[]> {
  const results = await linter.eslint?.lintText(`${code}\n`, {
    filePath: path.join(PACKAGE_ROOT, file),
  })
  const messages = results?.[0]?.messages ?? []
  // 解析失败时规则根本没跑，不能当成「没有违反」
  expect(messages.filter((message) => message.fatal === true)).toEqual([])
  return messages.filter(({ ruleId }) => ruleId === rule).map(({ message }) => message)
}

const STYLE = "import { styleText } from 'node:util'\n\n"

type Probe = [title: string, file: string, code: string]

interface Restriction {
  rule: string
  /** 报错里要有的改法 */
  remedy: string
  caught: Probe[]
  allowed: Probe[]
}

const RESTRICTIONS: Restriction[] = [
  {
    rule: '@typescript-eslint/no-restricted-imports',
    remedy: '参数只在 src/core/command-line/ 里解析',
    caught: [
      [
        '执行阶段自己解析参数',
        'src/core/run/probe.ts',
        "import { parseArgs } from 'node:util'\n\nvoid parseArgs",
      ],
      [
        '插件自己解析参数',
        'src/plugins/info/probe.ts',
        "import { parseArgs } from 'node:util'\n\nvoid parseArgs",
      ],
    ],
    allowed: [
      [
        '解析阶段',
        'src/core/command-line/probe.ts',
        "import { parseArgs } from 'node:util'\n\nvoid parseArgs",
      ],
      [
        'node:util 里别的',
        'src/core/run/probe.ts',
        "import { format } from 'node:util'\n\nvoid format",
      ],
    ],
  },
  {
    rule: 'cli/no-process',
    remedy: '从 Io 拿',
    caught: [
      ['内核读环境变量', 'src/core/run/probe.ts', 'export const debug = process.env.RULEO_DEBUG'],
      ['内核直接写 stderr', 'src/core/probe.ts', "process.stderr.write('x')"],
      ['内核入口读 cwd', 'src/main.ts', 'export const cwd = process.cwd()'],
      ['插件读环境变量', 'src/plugins/info/probe.ts', 'export const { env } = process'],
      ['插件自己退出', 'src/plugins/self-update/probe.ts', 'process.exit(1)'],
      ['绕到 globalThis 上', 'src/api/probe.ts', 'export const { argv } = globalThis.process'],
      ['决定交不交的 launch.ts', 'src/launch.ts', 'export const cwd = process.cwd()'],
    ],
    allowed: [
      [
        '平台不随这次运行变',
        'src/core/updates/probe.ts',
        "export const isWindows = process.platform === 'win32'",
      ],
      ['Node 的版本也不变', 'src/core/updates/probe.ts', 'export const node = process.version'],
      ['入口', 'src/bin.ts', 'export const argv = process.argv.slice(2)'],
      ['进程外壳', 'src/shell.ts', "process.on('SIGINT', () => {})"],
      ['测试入口把 Io 接到当前进程上', 'src/testing.ts', 'export const cwd = process.cwd()'],
    ],
  },
  {
    rule: 'cli/no-sync-child-process',
    remedy: '异步的 spawn / execFile',
    caught: [
      [
        '内核里同步起子进程',
        'src/core/services/probe.ts',
        "import { execFileSync } from 'node:child_process'\n\nexecFileSync('git')",
      ],
      [
        '插件里同步起子进程',
        'src/plugins/info/probe.ts',
        "import { spawnSync } from 'node:child_process'\n\nspawnSync('pnpm')",
      ],
      [
        '经命名空间调用也一样',
        'src/plugins/info/probe.ts',
        "import * as child from 'node:child_process'\n\nchild.execSync('pnpm ls')",
      ],
    ],
    allowed: [
      [
        '异步的',
        'src/core/services/probe.ts',
        "import { execFile } from 'node:child_process'\n\nexecFile('git')",
      ],
    ],
  },
  {
    rule: 'cli/style-text-stream',
    remedy: '{ validateStream: false }',
    caught: [
      ['内核上色没写', 'src/core/probe.ts', `${STYLE}export const red = styleText('red', 'x')`],
      [
        '插件上色没写',
        'src/plugins/info/probe.ts',
        `${STYLE}export const red = styleText('red', 'x')`,
      ],
    ],
    allowed: [
      [
        '写了',
        'src/plugins/info/probe.ts',
        `${STYLE}export const red = styleText('red', 'x', { validateStream: false })`,
      ],
    ],
  },
  {
    rule: 'cli/bin-no-static-import',
    remedy: 'await import()',
    caught: [
      ['静态 import 内核', 'src/bin.ts', "import { run } from './main.ts'\n\nvoid run"],
      ['静态 import 进程外壳', 'src/bin.ts', "import { start } from './shell.ts'\n\nvoid start"],
      [
        '静态 import 别的模块',
        'src/bin.ts',
        "import { isAgent } from './core/io.ts'\n\nvoid isAgent",
      ],
      ['转发也是静态的', 'src/bin.ts', "export { run } from './main.ts'"],
    ],
    allowed: [
      ['动态 import', 'src/bin.ts', "export const { run } = await import('./main.ts')"],
      [
        '决定交不交的 launch.ts',
        'src/bin.ts',
        "import { decideLaunch } from './launch.ts'\n\nvoid decideLaunch",
      ],
      [
        '只要类型',
        'src/bin.ts',
        "import type { Io } from './core/io.ts'\n\nexport type Shell = Io",
      ],
      ['Node 自带的模块', 'src/bin.ts', "import { homedir } from 'node:os'\n\nvoid homedir"],
      ['别的文件不受限', 'src/testing.ts', "import { run } from './main.ts'\n\nvoid run"],
    ],
  },
]

describe.each(RESTRICTIONS)('$rule', ({ rule, remedy, caught, allowed }) => {
  it.each(caught)('%s：报错，写了改法', async (_, file, code) => {
    const messages = await reported(rule, file, code)
    expect(messages).toHaveLength(1)
    expect(messages[0]).toContain(remedy)
  })

  it.each(allowed)('%s：放行', async (_, file, code) => {
    expect(await reported(rule, file, code)).toEqual([])
  })
})

it('src/core/ 下的每个模块都登记在 eslint.config.ts 的 CORE_DEPENDENCIES 里', async () => {
  const config = (await linter.eslint?.calculateConfigForFile(
    path.join(PACKAGE_ROOT, 'src/core/io.ts'),
  )) as { rules: Record<string, [unknown, { zones: { target: string }[] }]> }
  const registered = new Set(
    config.rules['import/no-restricted-paths']?.[1].zones.map(({ target }) => target),
  )
  const modules = readdirSync(path.join(PACKAGE_ROOT, 'src/core')).map((name) => `src/core/${name}`)
  expect(modules.length).toBeGreaterThan(10)
  expect(
    modules.filter((module) => !registered.has(module)),
    '在 packages/cli/eslint.config.ts 的 CORE_DEPENDENCIES 里给这几个模块各加一行，写明它能引用内核里的谁：没登记的模块引用谁都不受限',
  ).toEqual([])
})
