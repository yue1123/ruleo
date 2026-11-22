/**
 * 只补缺省值：用户写了的字段，conventions() / testing() 都不覆盖。
 */

import { it, expect } from 'vitest'

import { testing } from '../src/vitest.ts'
import { conventions } from '../src/index.ts'
import { resolveIn, createProject } from './helpers.ts'
import { METADATA_GLOBAL } from '../src/features/metadata/index.ts'

it('用户关掉 resolve.tsconfigPaths 时保持关闭，也不再检查 alias', async () => {
  const config = await resolveIn(createProject(), conventions(), 'build', {
    resolve: { tsconfigPaths: false, alias: { '@': '/somewhere' } },
  })
  expect(config.resolve.tsconfigPaths).toBe(false)
})

it('用户自己 define 了 __APP_METADATA__ 时不覆盖', async () => {
  const config = await resolveIn(createProject(), conventions(), 'build', {
    define: { [METADATA_GLOBAL]: '"mine"' },
  })
  expect(config.define?.[METADATA_GLOBAL]).toBe('"mine"')
})

it('test 字段：标量和数组都以用户为准，只补没写的', async () => {
  const config = await resolveIn(createProject(), [testing()], 'serve', {
    mode: 'test',
    test: { environment: 'node', setupFiles: ['./custom-setup.ts'] },
  })
  expect(config.test).toMatchObject({
    environment: 'node',
    setupFiles: ['./custom-setup.ts'],
    globals: true,
    include: ['src/**/*.test.{ts,tsx}'],
  })
})
