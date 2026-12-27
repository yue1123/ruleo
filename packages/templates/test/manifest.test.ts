import path from 'node:path'
import { symlinkSync } from 'node:fs'
import { it, expect, describe } from 'vitest'

import { readManifest } from '../src/manifest.ts'
import { BASIC_REPO, templateRepository } from './helpers.ts'

function withManifest(manifest: unknown): string {
  return templateRepository({ ...BASIC_REPO, 'templates.json': JSON.stringify(manifest) })
}

describe('readManifest', () => {
  it('读出模板和层', () => {
    expect(readManifest(templateRepository(BASIC_REPO))).toEqual({
      templates: [{ name: 'app', description: '测试应用', layers: ['base', 'lint'], starters: [] }],
    })
  })

  it('没有 templates.json 时提示检查 --source', () => {
    expect(() => readManifest(templateRepository({ 'README.md': '' }))).toThrow(
      '模板仓库根目录没有 templates.json，检查 --source 是否指向模板仓库。',
    )
  })

  it('templates.json 是符号链接时报错，不读它指向的文件', () => {
    const { 'templates.json': manifest = '', ...rest } = BASIC_REPO
    const root = templateRepository({ ...rest, 'other.json': manifest })
    symlinkSync('other.json', path.join(root, 'templates.json'))
    expect(() => readManifest(root)).toThrow(
      'templates.json 是符号链接，可能指到模板仓库外面，在模板仓库里换成普通文件。',
    )
  })

  it('schemaVersion 比 ruleo 认识的新时提示升级 ruleo', () => {
    expect(() => readManifest(withManifest({ schemaVersion: 2, templates: {} }))).toThrow(
      '升级 ruleo 后再运行（ruleo self-update）',
    )
  })

  it('没写 schemaVersion 时报错', () => {
    expect(() => readManifest(withManifest({ templates: {} }))).toThrow('schemaVersion 要写成 1')
  })

  it('多余的字段报错', () => {
    expect(() =>
      readManifest(withManifest({ schemaVersion: 1, templates: {}, extra: true })),
    ).toThrow('去掉 extra')
  })

  it('没有模板时报错', () => {
    expect(() => readManifest(withManifest({ schemaVersion: 1, templates: {} }))).toThrow(
      '至少有一个模板',
    )
  })

  it('层目录不存在时报错', () => {
    const manifest = {
      schemaVersion: 1,
      templates: { app: { description: 'x', layers: ['base', 'missing'] } },
    }
    expect(() => readManifest(withManifest(manifest))).toThrow('没有对应的 layers/missing/ 目录')
  })

  it('模板目录不存在时报错', () => {
    const manifest = { schemaVersion: 1, templates: { lib: { description: 'x', layers: [] } } }
    expect(() => readManifest(withManifest(manifest))).toThrow('没有对应的 templates/lib/ 目录')
  })

  it('层名带路径时报错，不会读到模板仓库以外的目录', () => {
    const manifest = {
      schemaVersion: 1,
      templates: { app: { description: 'x', layers: ['../x'] } },
    }
    expect(() => readManifest(withManifest(manifest))).toThrow('只能用小写字母、数字和 -')
  })

  it('层写了两次时报错', () => {
    const manifest = {
      schemaVersion: 1,
      templates: { app: { description: 'x', layers: ['base', 'base'] } },
    }
    expect(() => readManifest(withManifest(manifest))).toThrow('base 写了不止一次')
  })

  it('starters 是相对项目根目录的文件和目录', () => {
    const app = { description: 'x', layers: [], starters: ['src/main.ts', 'src/pages'] }
    const root = templateRepository({
      ...BASIC_REPO,
      'templates.json': { schemaVersion: 1, templates: { app } },
    })
    expect(readManifest(root).templates[0]?.starters).toEqual(['src/main.ts', 'src/pages'])
  })

  it.each(['./src', 'src/', '/src', '../src', '..', '.', '', 'src/*.vue', String.raw`src\main.ts`])(
    'starters 里写了 %j：报错说明怎么写',
    (starter) => {
      const app = { description: 'x', layers: [], starters: [starter] }
      const root = templateRepository({
        ...BASIC_REPO,
        'templates.json': { schemaVersion: 1, templates: { app } },
      })
      expect(() => readManifest(root)).toThrow(/改成相对项目根目录的文件或目录/u)
    },
  )

  it('没写 description 时报错', () => {
    const manifest = { schemaVersion: 1, templates: { app: { layers: [] } } }
    expect(() => readManifest(withManifest(manifest))).toThrow('description 要写一句说明')
  })
})
