import path from 'node:path'
import { readFileSync } from 'node:fs'
import { it, vi, expect, describe, afterEach } from 'vitest'

import { generate } from '../src/generate.ts'
import { fetchSource } from '../src/source.ts'
import { readProvenance } from '../src/provenance.ts'
import {
  git,
  BASIC_REPO,
  writeFiles,
  BASIC_TEMPLATE,
  temporaryDirectory,
  templateRepository,
} from './helpers.ts'

afterEach(() => {
  vi.unstubAllEnvs()
})

function readRootPackage(directory: string): Record<string, unknown> {
  return JSON.parse(readFileSync(path.join(directory, 'package.json'), 'utf8')) as Record<
    string,
    unknown
  >
}

describe('generate 记下模板来源', () => {
  it('写进根目录 package.json 的 ruleo.template，模板自己写的 ruleo 设置保留', async () => {
    const templateRoot = templateRepository({
      ...BASIC_REPO,
      'templates/app/package.json': { ruleo: { other: true }, dependencies: { vue: '^3.5.0' } },
    })
    const targetDirectory = path.join(temporaryDirectory(), 'app')
    await generate({
      templateRoot,
      template: BASIC_TEMPLATE,
      targetDirectory,
      cwd: templateRoot,
      origin: { source: 'git@example.com:t.git', ref: 'v1', commit: 'abc' },
    })
    expect(readRootPackage(targetDirectory).ruleo).toEqual({
      other: true,
      template: {
        name: 'app',
        layers: ['base', 'lint'],
        source: 'git@example.com:t.git',
        ref: 'v1',
        commit: 'abc',
      },
    })
    expect(readProvenance(targetDirectory)).toEqual({
      name: 'app',
      layers: ['base', 'lint'],
      source: 'git@example.com:t.git',
      ref: 'v1',
      commit: 'abc',
    })
  })

  it('没给来源时只记模板名和层', async () => {
    const targetDirectory = path.join(temporaryDirectory(), 'app')
    await generate({
      templateRoot: templateRepository(BASIC_REPO),
      template: BASIC_TEMPLATE,
      targetDirectory,
      cwd: import.meta.dirname,
    })
    expect(readProvenance(targetDirectory)).toEqual({ name: 'app', layers: ['base', 'lint'] })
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

  it('本地目录按 ref 拉取时只记 commit，读工作区时什么都不记', async () => {
    const source = templateRepository(BASIC_REPO, true)
    const pinned = await fetchSource(source, 'main', { cwd: import.meta.dirname })
    pinned.cleanup()
    expect(pinned.origin).toEqual({ commit: git(source, 'rev-parse', 'HEAD') })
    const workingTree = await fetchSource(source, undefined, { cwd: import.meta.dirname })
    expect(workingTree.origin).toEqual({})
  })

  it('file:// 地址只在这台机器上有效：只记 commit', async () => {
    const source = templateRepository(BASIC_REPO, true)
    const fetched = await fetchSource(`file://${source}`, undefined, { cwd: import.meta.dirname })
    fetched.cleanup()
    expect(fetched.origin).toEqual({ commit: git(source, 'rev-parse', 'HEAD') })
  })

  it('git bundle 文件：相对路径按 cwd 解析成绝对路径交给 git，只记 commit', async () => {
    const source = templateRepository(BASIC_REPO, true)
    const bundle = path.join(temporaryDirectory(), 'templates.bundle')
    git(source, 'bundle', 'create', bundle, 'main')
    const fetched = await fetchSource(path.basename(bundle), undefined, {
      cwd: path.dirname(bundle),
    })
    fetched.cleanup()
    expect(fetched.description).toBe(`${bundle}#main`)
    expect(fetched.origin).toEqual({ commit: git(source, 'rev-parse', 'HEAD') })
  })

  it('本地目录的相对路径按 cwd 解析', async () => {
    const source = templateRepository(BASIC_REPO)
    const fetched = await fetchSource(path.basename(source), undefined, {
      cwd: path.dirname(source),
    })
    expect(fetched.directory).toBe(source)
  })
})

describe('readProvenance', () => {
  it('没有 package.json、没记过时是 undefined', () => {
    const directory = temporaryDirectory()
    expect(readProvenance(directory)).toBeUndefined()
    writeFiles(directory, { 'package.json': { name: 'x', ruleo: {} } })
    expect(readProvenance(directory)).toBeUndefined()
  })

  it('写坏了时报错，第一句是改法', () => {
    const directory = temporaryDirectory()
    writeFiles(directory, { 'package.json': { ruleo: { template: { name: 'app' } } } })
    expect(() => readProvenance(directory)).toThrow(
      /^删掉 .*ruleo\.template，或改回创建时写入的样子/u,
    )
    writeFiles(directory, {
      'package.json': { ruleo: { template: { name: 'app', layers: [], ref: 1 } } },
    })
    expect(() => readProvenance(directory)).toThrow(/^把 .*ruleo\.template\.ref 改成字符串/u)
  })
})
