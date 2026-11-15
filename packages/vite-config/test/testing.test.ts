/**
 * testing()：在临时项目里真实运行 vitest，确认 jsdom、globals、setup 文件都生效。
 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'
import { spawnSync } from 'node:child_process'

import { testing } from '../src/vitest.ts'
import { PKG_ROOT, resolveIn, createProject } from './helpers.ts'

const VITE_CONFIG = `import { defineConfig } from 'vite'
import { testing } from '${path.join(PKG_ROOT, 'src/vitest.ts')}'

export default defineConfig({ plugins: [testing()] })
`

const TEST_FILE = `it('jsdom、globals 和 setup 文件都生效', () => {
  expect(document.createElement('div').tagName).toBe('DIV')
  expect((globalThis as Record<string, unknown>).SETUP_DONE).toBe(true)
})
`

function runVitest(root: string): { status: number | null; output: string } {
  // 去掉外层 vitest 设置的环境变量，避免子进程以为自己在 worker 里
  const environment = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith('VITEST')),
  )
  const result = spawnSync(path.join(root, 'node_modules/.bin/vitest'), ['run'], {
    cwd: root,
    env: environment,
    encoding: 'utf8',
  })
  return { status: result.status, output: `${result.stdout}${result.stderr}` }
}

describe('testing()', () => {
  it('放行：默认配置下测试通过', () => {
    const root = createProject({
      'vite.config.ts': VITE_CONFIG,
      'src/test-setup.ts': '(globalThis as Record<string, unknown>).SETUP_DONE = true\n',
      'src/a.test.ts': TEST_FILE,
      // src/ 之外的测试文件不在 include 里
      'other/b.test.ts': "it('不应该运行', () => { throw new Error('ran') })\n",
    })
    const { status, output } = runVitest(root)
    expect(output).toContain('1 passed')
    expect(status).toBe(0)
  })

  it('拦下：跑测试时缺少 setup 文件', () => {
    const root = createProject({ 'vite.config.ts': VITE_CONFIG, 'src/a.test.ts': TEST_FILE })
    const { status, output } = runVitest(root)
    expect(status).not.toBe(0)
    expect(output).toContain('找不到测试的 setup 文件 ./src/test-setup.ts：新建这个文件')
  })

  it('放行：dev / build 时缺少 setup 文件不报错，--mode test 也一样', async () => {
    await expect(resolveIn(createProject(), [testing()], 'build')).resolves.toBeDefined()
    await expect(
      resolveIn(createProject(), [testing()], 'build', { mode: 'test' }),
    ).resolves.toBeDefined()
  })

  it('放行：test.setupFiles 写成 [] 时不要求 setup 文件', () => {
    const root = createProject({
      'vite.config.ts': VITE_CONFIG.replace(
        'plugins: [testing()]',
        'plugins: [testing()], test: { setupFiles: [] }',
      ),
      'src/a.test.ts': "it('通过', () => { expect(document).toBeDefined() })\n",
    })
    const { status, output } = runVitest(root)
    expect(output).toContain('1 passed')
    expect(status).toBe(0)
  })
})
