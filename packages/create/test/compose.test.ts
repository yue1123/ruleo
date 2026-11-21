import path from 'node:path'
import { symlinkSync } from 'node:fs'
import { it, expect, describe } from 'vitest'

import type { Template } from '../src/manifest.ts'

import { composeTemplate } from '../src/compose.ts'
import { BASIC_REPO, templateRepository } from './helpers.ts'

const APP: Template = { name: 'app', description: '测试应用', layers: ['base', 'lint'] }

describe('composeTemplate', () => {
  it('依次叠加各层和模板目录，只取 layers/ 和 templates/ 下的文件', () => {
    const { files } = composeTemplate(templateRepository(BASIC_REPO), APP)
    expect([...files].map(([file]) => file)).toEqual([
      '.gitignore',
      '.oxlintrc.json',
      'src/main.ts',
    ])
  })

  it('深合并 package.json：对象逐个键合并', () => {
    const { packageJsons } = composeTemplate(templateRepository(BASIC_REPO), APP)
    expect(packageJsons.get('package.json')).toEqual({
      name: 'placeholder',
      private: true,
      scripts: { format: 'prettier --write .', lint: 'eslint .', dev: 'vite' },
      devDependencies: { typescript: '~6.0.3', prettier: '^3.0.0', eslint: '^10.0.0' },
      dependencies: { vue: '^3.5.0' },
    })
  })

  it('数组合并去重', () => {
    const root = templateRepository({
      ...BASIC_REPO,
      'layers/base/package.json': { files: ['dist', 'README.md'] },
      'layers/lint/package.json': { files: ['dist', 'src'] },
    })
    const { packageJsons } = composeTemplate(root, APP)
    expect(packageJsons.get('package.json')?.files).toEqual(['dist', 'README.md', 'src'])
  })

  it('两个层写了相同的值时不报错', () => {
    const root = templateRepository({
      ...BASIC_REPO,
      'layers/lint/package.json': { private: true, devDependencies: { typescript: '~6.0.3' } },
    })
    expect(() => composeTemplate(root, APP)).not.toThrow()
  })

  it('同一个键在两个层里写了不同的值时报错，并指出两处', () => {
    const root = templateRepository({
      ...BASIC_REPO,
      'layers/lint/package.json': { devDependencies: { typescript: '^5.0.0' } },
    })
    expect(() => composeTemplate(root, APP)).toThrow(
      'package.json 的 devDependencies.typescript 在层 base 和层 lint 里写了不同的值',
    )
  })

  it('子目录里的 package.json（monorepo 的子包）也按路径分别合并', () => {
    const root = templateRepository({
      ...BASIC_REPO,
      'layers/lint/packages/ui/package.json': { scripts: { lint: 'eslint .' } },
      'templates/app/packages/ui/package.json': { name: '@app/ui' },
    })
    const { packageJsons } = composeTemplate(root, APP)
    expect(packageJsons.get('packages/ui/package.json')).toEqual({
      scripts: { lint: 'eslint .' },
      name: '@app/ui',
    })
  })

  it('package.json 以外的文件出现在两处时报错，不互相覆盖', () => {
    const root = templateRepository({ ...BASIC_REPO, 'templates/app/.gitignore': 'dist\n' })
    expect(() => composeTemplate(root, APP)).toThrow(
      '.gitignore 同时出现在层 base 和模板 app 里，只能放在其中一处',
    )
  })

  it('package.json 不是合法 JSON 时报错', () => {
    const root = templateRepository({ ...BASIC_REPO, 'layers/lint/package.json': '{ scripts: }' })
    expect(() => composeTemplate(root, APP)).toThrow('层 lint 的 package.json 不是合法的 JSON')
  })

  it('跳过 .DS_Store、node_modules 等杂物', () => {
    const root = templateRepository({
      ...BASIC_REPO,
      'templates/app/.DS_Store': 'x',
      'templates/app/node_modules/vue/index.js': 'x',
      'layers/base/src/Thumbs.db': 'x',
    })
    const { files } = composeTemplate(root, APP)
    expect([...files].map(([file]) => file)).toEqual([
      '.gitignore',
      '.oxlintrc.json',
      'src/main.ts',
    ])
  })

  it('遇到符号链接时报错，不悄悄跳过', () => {
    const root = templateRepository(BASIC_REPO)
    symlinkSync('main.ts', path.join(root, 'templates/app/src/link.ts'))
    expect(() => composeTemplate(root, APP)).toThrow(
      '模板 app 里的 src/link.ts 是符号链接，生成项目时不会复制符号链接，换成普通文件。',
    )
  })
})
