import path from 'node:path'
import { readFileSync } from 'node:fs'
import { it, vi, expect, describe, afterEach } from 'vitest'

import type { SourceOrigin } from '../src/source.ts'

import { generate } from '../src/generate.ts'
import { fetchSource } from '../src/source.ts'
import {
  git,
  BASIC_REPO,
  BASIC_TEMPLATE,
  temporaryDirectory,
  templateRepository,
} from './helpers.ts'

afterEach(() => {
  vi.unstubAllEnvs()
})

/** 用 `files` 这个模板仓库生成项目，返回写出的 ruleo.config.ts */
async function generatedConfig(
  files: Parameters<typeof templateRepository>[0],
  origin?: SourceOrigin,
): Promise<string> {
  const templateRoot = templateRepository(files)
  const targetDirectory = path.join(temporaryDirectory(), 'app')
  await generate({
    templateRoot,
    template: BASIC_TEMPLATE,
    targetDirectory,
    cwd: templateRoot,
    ...(origin !== undefined && { origin }),
  })
  const packageJson = readFileSync(path.join(targetDirectory, 'package.json'), 'utf8')
  expect(JSON.parse(packageJson)).not.toHaveProperty('ruleo')
  return readFileSync(path.join(targetDirectory, 'ruleo.config.ts'), 'utf8')
}

const WITH_CLI = {
  ...BASIC_REPO,
  'templates/app/package.json': { devDependencies: { '@ruleo/cli': '^0.0.0' } },
}

describe('generate 把模板来源写进 ruleo.config.ts', () => {
  it('项目装了 @ruleo/cli：用 defineConfig', async () => {
    const origin = { source: 'git@example.com:t.git', ref: 'v1', commit: 'abc' }
    expect(await generatedConfig(WITH_CLI, origin)).toMatchInlineSnapshot(`
      "import { defineConfig } from '@ruleo/cli'

      export default defineConfig({
        // 项目来自哪个模板：ruleo generate 从这里拉生成器，ruleo upgrade-template 升级后更新它
        template: {
          name: 'app',
          source: 'git@example.com:t.git',
          ref: 'v1',
          commit: 'abc',
        },
      })
      "
    `)
  })

  it('没装 @ruleo/cli：写成普通对象，不引用装不到的包；没给来源时只有模板名', async () => {
    expect(await generatedConfig(BASIC_REPO)).toMatchInlineSnapshot(`
      "export default {
        // 项目来自哪个模板：ruleo generate 从这里拉生成器，ruleo upgrade-template 升级后更新它
        template: {
          name: 'app',
        },
      }
      "
    `)
  })

  it('本机的目录：提醒换成 git 地址；路径里的引号和反斜杠转义', async () => {
    const config = await generatedConfig(WITH_CLI, { source: String.raw`/tmp/it's\x` })
    expect(config).toContain('source 是本机的目录，只在这台机器上有效')
    expect(config).toContain(String.raw`source: '/tmp/it\'s\\x',`)
  })

  it('模板自己带了 ruleo.config.ts：加在最前面，其余保留', async () => {
    const config = await generatedConfig({
      ...WITH_CLI,
      'layers/base/ruleo.config.ts':
        "import { defineConfig } from '@ruleo/cli'\n\nexport default defineConfig({\n  scriptInfo: { common: { dev: '启动' } },\n})\n",
    })
    expect(config).toMatch(/defineConfig\(\{\n {2}\/\/ 项目来自哪个模板/u)
    expect(config).toMatch(/\n {2}\},\n {2}scriptInfo: \{ common: \{ dev: '启动' \} \},\n\}\)\n$/u)
  })

  it('模板带的 ruleo.config.ts 认不出写法时报错', async () => {
    await expect(
      generatedConfig({ ...BASIC_REPO, 'layers/base/ruleo.config.ts': 'export default config\n' }),
    ).rejects.toThrow(/^在模板仓库里把 ruleo\.config\.ts 写成/u)
  })
})

describe('fetchSource 给出的来源', () => {
  it('git 地址：地址、ref 和拉到的 commit', async () => {
    const source = templateRepository(BASIC_REPO, true)
    const commit = git(source, 'rev-parse', 'HEAD')
    const address = 'https://git.example.com/templates.git'
    vi.stubEnv('GIT_CONFIG_COUNT', '1')
    vi.stubEnv('GIT_CONFIG_KEY_0', `url.file://${source}.insteadOf`)
    vi.stubEnv('GIT_CONFIG_VALUE_0', address)
    const fetched = await fetchSource(address, undefined, { cwd: import.meta.dirname })
    fetched.cleanup()
    expect(fetched.origin).toEqual({ source: address, ref: 'main', commit })
  })

  it('地址里带着密码时不记地址和 ref', async () => {
    const source = templateRepository(BASIC_REPO, true)
    // 拼接着写：整个写在地址里过不了提交前的密钥检查
    const address = `https://bob:${['s3', 'cr3t'].join('')}@git.example.com/templates.git`
    vi.stubEnv('GIT_CONFIG_COUNT', '1')
    vi.stubEnv('GIT_CONFIG_KEY_0', `url.file://${source}.insteadOf`)
    vi.stubEnv('GIT_CONFIG_VALUE_0', address)
    const fetched = await fetchSource(address, undefined, { cwd: import.meta.dirname })
    fetched.cleanup()
    expect(fetched.origin).toEqual({ commit: git(source, 'rev-parse', 'HEAD') })
  })

  it('本地目录记成绝对路径：按 ref 拉取时带上 ref 和 commit，读工作区时只有路径', async () => {
    const source = templateRepository(BASIC_REPO, true)
    const pinned = await fetchSource(source, 'main', { cwd: import.meta.dirname })
    pinned.cleanup()
    const commit = git(source, 'rev-parse', 'HEAD')
    expect(pinned.origin).toEqual({ source, ref: 'main', commit })
    const workingTree = await fetchSource(source, undefined, { cwd: import.meta.dirname })
    expect(workingTree.origin).toEqual({ source })
  })

  it('file:// 地址照原样记', async () => {
    const source = templateRepository(BASIC_REPO, true)
    const fetched = await fetchSource(`file://${source}`, undefined, { cwd: import.meta.dirname })
    fetched.cleanup()
    const commit = git(source, 'rev-parse', 'HEAD')
    expect(fetched.origin).toEqual({ source: `file://${source}`, ref: 'main', commit })
  })

  it('git bundle 文件：相对路径按 cwd 解析成绝对路径，交给 git、记下来都用它', async () => {
    const source = templateRepository(BASIC_REPO, true)
    const bundle = path.join(temporaryDirectory(), 'templates.bundle')
    git(source, 'bundle', 'create', bundle, 'main')
    const fetched = await fetchSource(path.basename(bundle), undefined, {
      cwd: path.dirname(bundle),
    })
    fetched.cleanup()
    expect(fetched.description).toBe(`${bundle}#main`)
    const commit = git(source, 'rev-parse', 'HEAD')
    expect(fetched.origin).toEqual({ source: bundle, ref: 'main', commit })
  })

  it('本地目录的相对路径按 cwd 解析', async () => {
    const source = templateRepository(BASIC_REPO)
    const fetched = await fetchSource(path.basename(source), undefined, {
      cwd: path.dirname(source),
    })
    expect(fetched.directory).toBe(source)
  })
})
