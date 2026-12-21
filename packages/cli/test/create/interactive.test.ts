/**
 * 接着终端时：没写目录、模板就问。用假终端驱动 @clack/prompts，不起进程。
 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'

import { runCli } from '../../src/testing.ts'
import { KEYS, inFakeTerminal } from '../terminal.ts'
import { shellQuote } from '../../src/plugins/create/shell.ts'
import { BASIC_REPO, emptyDirectory, templateRepository } from './helpers.ts'

const { down: DOWN, enter: ENTER, escape: ESCAPE } = KEYS

/** 两个模板：选第二个才看得出选择生效了 */
const TWO_TEMPLATES = {
  ...BASIC_REPO,
  'templates.json': {
    schemaVersion: 1,
    templates: {
      app: { description: '测试应用', layers: ['base', 'lint'] },
      lib: { description: '测试库', layers: ['base'] },
    },
  },
  'templates/lib/src/index.ts': 'export {}\n',
}

/** 在假终端里运行 ruleo create；每一步等画面里出现 `until` 再按下 `keys` */
function createInTerminal(cwd: string, argv: string[], steps: { until: string; keys: string[] }[]) {
  return inFakeTerminal((terminal) => runCli(['create', ...argv], { cwd, terminal }), steps)
}

it('没写目录和模板时依次询问，按选中的模板生成', async () => {
  const cwd = emptyDirectory()
  const { exitCode, stderr } = await createInTerminal(
    cwd,
    ['--source', templateRepository(TWO_TEMPLATES)],
    [
      { until: '项目目录', keys: [...'my-lib', ENTER] },
      { until: '选择模板', keys: [DOWN, ENTER] },
    ],
  )
  expect(exitCode, stderr).toBe(0)
  expect(existsSync(path.join(cwd, 'my-lib/src/index.ts'))).toBe(true)
  const packageJson = JSON.parse(readFileSync(path.join(cwd, 'my-lib/package.json'), 'utf8')) as {
    name: string
    ruleo: { template: { name: string } }
  }
  expect(packageJson.name).toBe('my-lib')
  expect(packageJson.ruleo.template.name).toBe('lib')
})

describe('问过以后给出等价的参数，下次照着写就不用回答', () => {
  const HINT = '下次不用回答问题，加上参数'

  it('目录和模板都问过：给出目录、--template 和这次写了的 --source', async () => {
    const cwd = emptyDirectory()
    const source = templateRepository(TWO_TEMPLATES)
    const { exitCode, stdout, stderr } = await createInTerminal(
      cwd,
      ['--source', source],
      [
        { until: '项目目录', keys: [...'my-lib', ENTER] },
        { until: '选择模板', keys: [DOWN, ENTER] },
      ],
    )
    expect(exitCode, stderr).toBe(0)
    expect(stdout).toContain(`  ${HINT}  my-lib --template lib --source ${shellQuote(source)}\n`)
  })

  it('只问了模板：目录照写的带上', async () => {
    const cwd = emptyDirectory()
    const source = templateRepository(TWO_TEMPLATES)
    const { exitCode, stdout, stderr } = await createInTerminal(
      cwd,
      ['app', '--source', source],
      [{ until: '选择模板', keys: [ENTER] }],
    )
    expect(exitCode, stderr).toBe(0)
    expect(stdout).toContain(`  ${HINT}  app --template app --source ${shellQuote(source)}\n`)
  })

  it('回答的目录以 - 开头：参数和 cd 都写成 ./ 开头的路径，免得被当成参数', async () => {
    const cwd = emptyDirectory()
    const source = templateRepository(TWO_TEMPLATES)
    const { exitCode, stdout, stderr } = await createInTerminal(
      cwd,
      ['--source', source],
      [
        { until: '项目目录', keys: [...'-app', ENTER] },
        { until: '选择模板', keys: [ENTER] },
      ],
    )
    expect(exitCode, stderr).toBe(0)
    expect(stdout).toContain(`  ${HINT}  ./-app --template app --source ${shellQuote(source)}\n`)
    expect(stdout).toContain('    cd ./-app\n')
  })

  it('目录和模板都写了：没有这一行', async () => {
    const cwd = emptyDirectory()
    const { exitCode, stdout, stderr } = await createInTerminal(
      cwd,
      ['app', '--template', 'lib', '--source', templateRepository(TWO_TEMPLATES)],
      [],
    )
    expect(exitCode, stderr).toBe(0)
    expect(stdout).toContain('已创建 app')
    expect(stdout + stderr).not.toContain(HINT)
  })

  it('--json：问过也没有这一行，data 里也没有', async () => {
    const cwd = emptyDirectory()
    const { exitCode, stdout, stderr } = await createInTerminal(
      cwd,
      ['--json', '--source', templateRepository(TWO_TEMPLATES)],
      [
        { until: '项目目录', keys: [...'my-app', ENTER] },
        { until: '选择模板', keys: [ENTER] },
      ],
    )
    expect(exitCode, stderr).toBe(0)
    expect(stdout + stderr).not.toContain(HINT)
    expect(stdout).not.toContain('--template')
  })
})

it('目录不合法时在提问里提示，不往下走；取消时以 130 退出，什么都不写', async () => {
  const cwd = emptyDirectory()
  const { exitCode, stdout, screen } = await createInTerminal(
    cwd,
    ['--source', templateRepository()],
    [
      { until: '项目目录', keys: [...'Bad', ENTER] },
      { until: '不能作为 npm 包名', keys: [ESCAPE] },
    ],
  )
  expect(screen).toContain('项目名 Bad 不能作为 npm 包名')
  expect({ exitCode, stdout }).toEqual({ exitCode: 130, stdout: '' })
  expect(existsSync(path.join(cwd, 'Bad'))).toBe(false)
})

it('选模板时取消：以 130 退出，不建目录', async () => {
  const cwd = emptyDirectory()
  const { exitCode, stdout } = await createInTerminal(
    cwd,
    ['app', '--source', templateRepository(TWO_TEMPLATES)],
    [{ until: '选择模板', keys: [ESCAPE] }],
  )
  expect({ exitCode, stdout }).toEqual({ exitCode: 130, stdout: '' })
  expect(existsSync(path.join(cwd, 'app'))).toBe(false)
})
