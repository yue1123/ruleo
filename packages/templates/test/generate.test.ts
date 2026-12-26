import path from 'node:path'
import { existsSync, readFileSync } from 'node:fs'
import { it, vi, expect, describe, afterEach } from 'vitest'

import { generate, writeNewDirectory } from '../src/generate.ts'
import {
  git,
  writeFiles,
  BASIC_REPO,
  BASIC_TEMPLATE,
  temporaryDirectory,
  templateRepository,
} from './helpers.ts'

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

describe('writeNewDirectory', () => {
  const contents = new Map<string, Buffer | string>([
    ['src/main.ts', 'main'],
    ['README.md', Buffer.from('readme')],
  ])

  it('相对 cwd 写入，建上子目录，git init，文件按名字排序给出', async () => {
    const cwd = temporaryDirectory()
    const written = await writeNewDirectory('nested/app', contents, cwd)
    expect(written).toEqual({ files: ['README.md', 'src/main.ts'], gitInitialized: true })
    const directory = path.join(cwd, 'nested/app')
    expect(readFileSync(path.join(directory, 'src/main.ts'), 'utf8')).toBe('main')
    expect(readFileSync(path.join(directory, 'README.md'), 'utf8')).toBe('readme')
    expect(existsSync(path.join(directory, '.git'))).toBe(true)
  })

  it('已经在 git 仓库里时不再 git init', async () => {
    const cwd = temporaryDirectory()
    git(cwd, 'init', '--quiet')
    const { gitInitialized } = await writeNewDirectory('app', contents, cwd)
    expect(gitInitialized).toBe(false)
    expect(existsSync(path.join(cwd, 'app/.git'))).toBe(false)
  })

  it('写不进去时报错，说明是哪个目录', async () => {
    const cwd = temporaryDirectory()
    writeFiles(cwd, { file: '' })
    await expect(writeNewDirectory('file/app', contents, cwd)).rejects.toThrow(
      '写入 file/app 失败，检查这个目录的写权限后，清空它再运行。',
    )
  })
})
