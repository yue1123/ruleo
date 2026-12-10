/**
 * 生效的配置：每种开关组合 × serve / build，最终有哪些插件、关键字段是什么。
 * 改默认值或升级插件后看快照的 diff，确认变化合理再 `pnpm --filter @ruleo/vite-config test -u`。
 */

import { it, expect, describe } from 'vitest'

import type { ConventionsOptions } from '../src/index.ts'

import { conventions } from '../src/index.ts'
import { resolveIn, pluginNames, createProject } from './helpers.ts'

/** 按临时项目的根目录生成选项：约定式路由插件不读 Vite 的 root，要通过选项传，否则会把类型文件写进本包 */
const CASES: Record<string, (root: string) => ConventionsOptions> = {
  默认: () => ({}),
  全部开启: (root) => ({ legacy: true, compression: true, analyze: true, fileRoutes: { root } }),
  全部关闭: () => ({
    paths: false,
    env: false,
    metadata: false,
    i18nImages: false,
    chunkReload: false,
    testing: false,
  }),
}

describe.each(Object.entries(CASES))('%s', (_, options) => {
  it.each(['serve', 'build'] as const)('%s 时的插件', async (command) => {
    const root = createProject()
    const plugins = conventions(options(root))
    expect(await pluginNames(root, plugins, command)).toMatchSnapshot()
  })
})

it('默认开启 resolve.tsconfigPaths 并注入 __APP_METADATA__', async () => {
  const config = await resolveIn(createProject(), conventions())
  expect(config.resolve.tsconfigPaths).toBe(true)
  const metadata = JSON.parse(config.define?.__APP_METADATA__ as string) as Record<string, unknown>
  expect(metadata).toMatchObject({ version: '1.2.3', buildTime: expect.any(String) })
})
