/** `ruleo self-update` 的各种情况，上下文是假的；真实的安装在 end-to-end.test.ts 里测 */

import { it, vi, expect, describe } from 'vitest'

import type { InstalledRuleo } from '../../src/index.ts'

import { failureOf } from '../helpers.ts'
import { runCommand } from '../../src/testing.ts'
import { selfUpdate } from '../../src/plugins/self-update/index.ts'
import { isPnpmGlobal } from '../../src/plugins/self-update/pnpm-global.ts'

// 不在单元测试里问真的 pnpm：真的在 end-to-end.test.ts 里测
vi.mock(import('../../src/plugins/self-update/pnpm-global.ts'), () => ({
  isPnpmGlobal: vi.fn(),
}))

const GLOBAL: InstalledRuleo = {
  name: '@ruleo/cli',
  version: '1.2.0',
  install: 'global',
  manager: 'pnpm',
}

function run(
  installed: InstalledRuleo,
  latest: string,
  { check = false, json = false, isGlobal = true, command = undefined as string | undefined } = {},
) {
  vi.mocked(isPnpmGlobal).mockResolvedValue(isGlobal)
  return runCommand(selfUpdate(), 'self-update', {
    args: { check },
    mode: { json },
    updates: {
      current: () => Promise.resolve(installed),
      latest: () => Promise.resolve(latest),
      updateCommand: () => Promise.resolve(command),
    },
  })
}

describe('self-update', () => {
  it('已经最新：不更新', async () => {
    const { result } = await run(GLOBAL, '1.2.0')
    expect(result).toMatchObject({ ok: true, text: '1.2.0 已经是最新版本。' })
  })

  it('registry 上的比现在的旧（装的是预发布版本）：不降级', async () => {
    const { result } = await run({ ...GLOBAL, version: '1.4.0-beta.1' }, '1.3.0')
    expect(result).toMatchObject({ ok: true, text: '1.4.0-beta.1 已经是最新版本。' })
  })

  it('--check 只报告', async () => {
    const { result } = await run(GLOBAL, '1.3.0', { check: true, json: true })
    expect(result).toEqual({
      ok: true,
      data: { current: '1.2.0', latest: '1.3.0', install: 'global', manager: 'pnpm' },
      text: '有新版本：1.2.0 → 1.3.0',
    })
  })

  it.each<[string, InstalledRuleo, string, boolean]>([
    [
      '装在项目里：给出命令，不代替使用者改 lockfile',
      { ...GLOBAL, install: 'project', project: '/repo' },
      'SELF_UPDATE_IN_PROJECT',
      false,
    ],
    ['直接运行源码', { ...GLOBAL, install: 'source' }, 'SELF_UPDATE_SOURCE', false],
    ['--json 不能更新：pnpm 的输出会混进结果', GLOBAL, 'SELF_UPDATE_JSON', true],
  ])('%s', async (_, installed, code, json) => {
    const error = await failureOf(run(installed, '1.3.0', { json }))
    expect(error).toMatchObject({ code, kind: 'usage' })
  })

  it('临时运行的（npx 这类）：没有可以更新的，说明下次怎么用新版本', async () => {
    const error = await failureOf(run({ ...GLOBAL, install: 'temporary' }, '1.3.0'))
    expect(error).toMatchObject({ code: 'SELF_UPDATE_TEMPORARY', kind: 'usage' })
    expect(String(error)).toContain('npx @ruleo/cli@1.3.0')
  })

  it('别的包管理器装的：给出它的命令，不代替运行', async () => {
    const error = await failureOf(
      run({ ...GLOBAL, manager: 'npm' }, '1.3.0', {
        command: 'npm install --global @ruleo/cli@1.3.0',
      }),
    )
    expect(error).toMatchObject({ code: 'SELF_UPDATE_OTHER_MANAGER', kind: 'usage' })
    expect(String(error)).toContain(
      '运行 npm install --global @ruleo/cli@1.3.0：ruleo 是用这个包管理器全局安装的',
    )
  })

  it.each<[string, InstalledRuleo]>([
    ['路径像 pnpm 装的，pnpm 却不认', GLOBAL],
    ['认不出是怎么装的，pnpm 也不认', { ...GLOBAL, manager: undefined }],
  ])('%s：不用 pnpm 另装一份', async (_, installed) => {
    const error = await failureOf(run(installed, '1.3.0', { isGlobal: false }))
    expect(error).toMatchObject({ code: 'SELF_UPDATE_UNKNOWN_INSTALL', kind: 'usage' })
    expect(String(error)).toContain('用当初安装 ruleo 的包管理器更新到 1.3.0')
  })
})
