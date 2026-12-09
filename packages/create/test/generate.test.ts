import path from 'node:path'
import { existsSync } from 'node:fs'
import { it, vi, expect, afterEach } from 'vitest'

import { generate } from '../src/generate.ts'
import { BASIC_REPO, temporaryDirectory, templateRepository } from './helpers.ts'

afterEach(() => {
  vi.unstubAllEnvs()
})

it('没装 git 时在写入文件之前报错：照报错装好 git 再运行，不会撞上「不是空目录」', () => {
  const templateRoot = templateRepository(BASIC_REPO)
  const targetDirectory = path.join(temporaryDirectory(), 'app')
  vi.stubEnv('PATH', temporaryDirectory())
  expect(() =>
    generate({
      templateRoot,
      template: { name: 'app', description: '测试应用', layers: ['base', 'lint'] },
      targetDirectory,
    }),
  ).toThrow('没有找到 git，先安装 git 再运行。')
  expect(existsSync(targetDirectory)).toBe(false)
})
