/** `ruleo self-update` 的各种情况，上下文是假的；真实的安装在 end-to-end.test.ts 里测 */

import { it, expect, describe } from 'vitest'

import type { InstalledRuleo } from '../../src/index.ts'

import { failureOf } from '../helpers.ts'
import { runCommand } from '../../src/testing.ts'
import { selfUpdate } from '../../src/plugins/self-update/index.ts'

const GLOBAL: InstalledRuleo = { name: '@ruleo/cli', version: '1.2.0', install: 'global' }

function run(
  installed: InstalledRuleo,
  latest: string,
  { check = false, json = false, isPnpmGlobal = true } = {},
) {
  return runCommand(selfUpdate(), 'self-update', {
    args: { check },
    mode: { json },
    updates: {
      current: () => Promise.resolve(installed),
      latest: () => Promise.resolve(latest),
      isPnpmGlobal: () => Promise.resolve(isPnpmGlobal),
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
      data: { current: '1.2.0', latest: '1.3.0', install: 'global' },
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

  it('不是 pnpm 全局安装的：不另装一份，给出该怎么更新', async () => {
    const error = await failureOf(run(GLOBAL, '1.3.0', { isPnpmGlobal: false }))
    expect(error).toMatchObject({ code: 'SELF_UPDATE_NOT_PNPM', kind: 'usage' })
    expect(String(error)).toContain('npm install -g @ruleo/cli@1.3.0')
  })
})
