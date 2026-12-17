import path from 'node:path'
import { existsSync } from 'node:fs'
import { it, vi, expect, afterEach } from 'vitest'

import { generate } from '../src/generate.ts'
import { BASIC_REPO, BASIC_TEMPLATE, temporaryDirectory, templateRepository } from './helpers.ts'

afterEach(() => {
  vi.unstubAllEnvs()
})

it('没装 git 时在写入文件之前报错：照报错装好 git 再运行，不会撞上「不是空目录」', async () => {
  const templateRoot = templateRepository(BASIC_REPO)
  const targetDirectory = path.join(temporaryDirectory(), 'app')
  vi.stubEnv('PATH', temporaryDirectory())
  await expect(
    generate({
      templateRoot,
      template: BASIC_TEMPLATE,
      targetDirectory,
      cwd: templateRoot,
    }),
  ).rejects.toThrow('没有找到 git，先安装 git 再运行。')
  expect(existsSync(targetDirectory)).toBe(false)
})
