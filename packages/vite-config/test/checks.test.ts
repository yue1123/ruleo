import legacy from '@vitejs/plugin-legacy'
import { it, expect, describe } from 'vitest'

import { conventions } from '../src/index.ts'
import { resolveIn, createProject } from './helpers.ts'

describe('重复插件', () => {
  it('拦下：legacy 已开启，又手写了 legacy()', async () => {
    await expect(
      resolveIn(createProject(), [...conventions({ legacy: true }), legacy()]),
    ).rejects.toThrow(
      /^插件 vite:legacy-\S+ 已由 conventions\(\{ legacy \}\) 提供：删掉 plugins 里手写的这个插件/,
    )
  })

  it('放行：legacy 没开启时手写 legacy()', async () => {
    await expect(resolveIn(createProject(), [...conventions(), legacy()])).resolves.toBeDefined()
  })

  it('拦下：conventions() 写了两次', async () => {
    await expect(resolveIn(createProject(), [...conventions(), ...conventions()])).rejects.toThrow(
      'conventions() 被添加了不止一次',
    )
  })
})
