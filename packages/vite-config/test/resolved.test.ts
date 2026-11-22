/**
 * 生效的配置：每种开关组合 × serve / build，最终有哪些插件、关键字段是什么。
 * 改默认值或升级插件后看快照的 diff，确认变化合理再 `pnpm --filter @ruleo/vite-config test -u`。
 */

import { it, expect, describe } from 'vitest'

import { conventions } from '../src/index.ts'
import { resolveIn, pluginNames, createProject } from './helpers.ts'

const CASES = {
  默认: {},
  全部开启: { legacy: true, compression: true, analyze: true },
  全部关闭: { paths: false, env: false, metadata: false, i18nImages: false },
} as const

describe.each(Object.entries(CASES))('%s', (_, options) => {
  it.each(['serve', 'build'] as const)('%s 时的插件', async (command) => {
    const root = createProject()
    expect(await pluginNames(root, conventions(options), command)).toMatchSnapshot()
  })
})

it('默认开启 resolve.tsconfigPaths 并注入 __APP_METADATA__', async () => {
  const config = await resolveIn(createProject(), conventions())
  expect(config.resolve.tsconfigPaths).toBe(true)
  const metadata = JSON.parse(config.define?.__APP_METADATA__ as string) as Record<string, unknown>
  expect(metadata).toMatchObject({ version: '1.2.3', buildTime: expect.any(String) })
})
