import path from 'node:path'
import { rmSync, symlinkSync } from 'node:fs'
import { it, expect, describe } from 'vitest'

import { composeTemplate } from '../src/compose.ts'
import { BASIC_REPO, BASIC_TEMPLATE, temporaryDirectory, templateRepository } from './helpers.ts'

const APP = BASIC_TEMPLATE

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

  it('两处的路径只差大小写时报错：不区分大小写的文件系统上会互相覆盖', () => {
    const root = templateRepository({ ...BASIC_REPO, 'templates/app/.GitIgnore': 'dist\n' })
    expect(() => composeTemplate(root, APP)).toThrow(
      '.GitIgnore（模板 app）和 .gitignore（层 base）只差大小写，在不区分大小写的文件系统上会互相覆盖，把其中一个改名。',
    )
  })

  it('目录名只差大小写时也报错', () => {
    const root = templateRepository({ ...BASIC_REPO, 'layers/lint/SRC/extra.ts': '' })
    expect(() => composeTemplate(root, APP)).toThrow('src（模板 app）和 SRC（层 lint）只差大小写')
  })

  it('package.json 和只差大小写的文件也算冲突', () => {
    const root = templateRepository({
      ...BASIC_REPO,
      'layers/lint/packages/ui/Package.json': '{}',
      'templates/app/packages/ui/package.json': { name: '@app/ui' },
    })
    expect(() => composeTemplate(root, APP)).toThrow(
      'packages/ui/package.json（模板 app）和 packages/ui/Package.json（层 lint）只差大小写',
    )
  })

  it('一处是文件、另一处是同名目录时报错，不等到写入时才失败', () => {
    const root = templateRepository({ ...BASIC_REPO, 'templates/app/.oxlintrc.json/x.json': '' })
    expect(() => composeTemplate(root, APP)).toThrow(
      '.oxlintrc.json 在层 lint 里是文件，在模板 app 里是目录，生成时两者放不进同一个位置，把其中一个改名。',
    )
  })

  it('先出现目录、后出现同名文件时也报错', () => {
    const root = templateRepository({
      ...BASIC_REPO,
      'layers/base/lib/a.ts': '',
      'templates/app/lib': 'x',
    })
    expect(() => composeTemplate(root, APP)).toThrow('lib 在层 base 里是目录，在模板 app 里是文件')
  })

  it('不同层往同一个目录里放不同的文件不算冲突', () => {
    const root = templateRepository({ ...BASIC_REPO, 'layers/lint/src/lint.ts': '' })
    const { files } = composeTemplate(root, APP)
    expect(files.has('src/lint.ts')).toBe(true)
    expect(files.has('src/main.ts')).toBe(true)
  })

  it('package.json 里 constructor、toString 这类键照常合并，不会读到原型链上的值', () => {
    const root = templateRepository({
      ...BASIC_REPO,
      'layers/lint/package.json': { dependencies: { constructor: '^1.0.0', toString: '^2.0.0' } },
    })
    const { packageJsons } = composeTemplate(root, APP)
    expect(packageJsons.get('package.json')?.dependencies).toEqual({
      constructor: '^1.0.0',
      toString: '^2.0.0',
      vue: '^3.5.0',
    })
  })

  it('package.json 里的 __proto__ 键当成普通的键，不会改掉对象的原型', () => {
    const root = templateRepository({
      ...BASIC_REPO,
      'layers/lint/package.json': '{ "dependencies": { "__proto__": { "polluted": true } } }',
      'templates/app/package.json': '{ "dependencies": { "__proto__": { "other": true } } }',
    })
    const { packageJsons } = composeTemplate(root, APP)
    const dependencies = packageJsons.get('package.json')?.dependencies as Record<string, unknown>
    expect(Object.hasOwn(dependencies, '__proto__')).toBe(true)
    expect(dependencies.polluted).toBeUndefined()
    expect(JSON.stringify(dependencies)).toBe('{"__proto__":{"polluted":true,"other":true}}')
  })

  it('只读给定的文件：模板仓库按 .gitignore 列出的文件以外的都跳过', () => {
    const root = templateRepository({
      ...BASIC_REPO,
      'templates/app/.env.local': 'SECRET=1\n',
      'templates/app/dist/main.js': '',
    })
    const included = new Set(
      Object.keys(BASIC_REPO).filter(
        (file) => file.startsWith('layers/') || file.startsWith('templates/'),
      ),
    )
    const { files } = composeTemplate(root, APP, included)
    expect([...files].map(([file]) => file)).toEqual([
      '.gitignore',
      '.oxlintrc.json',
      'src/main.ts',
    ])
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

  it.each([
    { name: '模板目录自己', link: 'templates/app', label: '模板 app' },
    { name: '层的上级目录', link: 'layers', label: '层 base' },
  ])('$name 是符号链接时报错，不读它指向的文件', ({ link, label }) => {
    const root = templateRepository(BASIC_REPO)
    const outside = path.join(templateRepository(BASIC_REPO), link)
    rmSync(path.join(root, link), { recursive: true })
    symlinkSync(outside, path.join(root, link))
    expect(() => composeTemplate(root, APP)).toThrow(
      `${label} 的目录 ${link} 是符号链接，可能指到模板仓库外面，换成真正的目录。`,
    )
  })

  it('模板仓库自己的位置经过符号链接没关系', () => {
    const link = path.join(temporaryDirectory(), 'link')
    symlinkSync(templateRepository(BASIC_REPO), link)
    expect(composeTemplate(link, APP).files.size).toBe(3)
  })
})
