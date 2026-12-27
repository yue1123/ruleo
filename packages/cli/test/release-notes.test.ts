/**
 * GitHub Release 的说明（.github/scripts/release-notes.mts）：在临时目录里摆好各包的 CHANGELOG.md，真实运行脚本。
 * 放在这个包里的原因和 repository.test.ts 一样；脚本列在本包 turbo.json 的 test inputs 里。
 */

import path from 'node:path'
import { it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'

import { project, PACKAGE_ROOT } from './helpers.ts'

const SCRIPT = path.join(PACKAGE_ROOT, '../../.github/scripts/release-notes.mts')

function run(files: Parameters<typeof project>[0]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [SCRIPT], {
    cwd: project(files),
    encoding: 'utf8',
  })
  return { status, stdout, stderr }
}

const manifest = (name: string, version = '0.2.0') => ({ name: `@ruleo/${name}`, version })

it('只取这个版本的变更：几个包共有的只列一次，没有变更的包和内部依赖的升级不列', () => {
  const { stdout, stderr } = run({
    'configs/eslint-config/package.json': manifest('eslint-config'),
    'configs/eslint-config/CHANGELOG.md': `# @ruleo/eslint-config

## 0.2.0

### Minor Changes

- aaaaaaa: 两个包一起改的

### Patch Changes

- bbbbbbb: 修复误报

  - 第二段里的列表
  - 也要留着

## 0.1.0

### Minor Changes

- 0000000: 上个版本的
`,
    'packages/cli/package.json': manifest('cli'),
    'packages/cli/CHANGELOG.md': `# @ruleo/cli

## 0.2.0

### Minor Changes

- aaaaaaa: 两个包一起改的

### Patch Changes

- Updated dependencies [aaaaaaa]
  - @ruleo/templates@0.2.0
`,
    'packages/frame/package.json': manifest('frame'),
    'packages/frame/CHANGELOG.md': '# @ruleo/frame\n\n## 0.2.0\n',
    'packages/create/package.json': manifest('create'),
    'packages/create/CHANGELOG.md':
      '# @ruleo/create\n\n## 0.2.0\n\n### Patch Changes\n\n- @ruleo/cli@0.2.0\n',
    'packages/internal/package.json': { ...manifest('internal', '9.9.9'), private: true },
  })
  expect(stderr).toBe('')
  expect(stdout).toBe(`## @ruleo/eslint-config、@ruleo/cli

- aaaaaaa: 两个包一起改的

## @ruleo/eslint-config

- bbbbbbb: 修复误报

  - 第二段里的列表
  - 也要留着
`)
})

it('每个包都有的变更写成「全部包」', () => {
  const changelog = '# x\n\n## 0.2.0\n\n### Minor Changes\n\n- aaaaaaa: 都改了\n'
  const { stdout } = run({
    'configs/ts-config/package.json': manifest('ts-config'),
    'configs/ts-config/CHANGELOG.md': changelog,
    'packages/cli/package.json': manifest('cli'),
    'packages/cli/CHANGELOG.md': changelog,
  })
  expect(stdout).toBe('## 全部包\n\n- aaaaaaa: 都改了\n')
})

it('预发布版本也能找到对应的一节', () => {
  const { stdout } = run({
    'configs/ts-config/package.json': manifest('ts-config', '0.1.0-beta.1'),
    'packages/cli/package.json': manifest('cli', '0.1.0-beta.1'),
    'packages/cli/CHANGELOG.md':
      '# x\n\n## 0.1.0-beta.1\n\n### Patch Changes\n\n- 修好了\n\n## 0.1.0-beta.0\n\n- 上一个\n',
  })
  expect(stdout).toBe('## @ruleo/cli\n\n- 修好了\n')
})

it('各包的版本号不一样时报错，不生成说明', () => {
  const { status, stdout, stderr } = run({
    'configs/ts-config/package.json': manifest('ts-config', '0.1.0'),
    'packages/cli/package.json': manifest('cli'),
  })
  expect({ failed: status !== 0, stdout }).toEqual({ failed: true, stdout: '' })
  expect(stderr).toContain('各包的版本号要一样，现在有 0.1.0、0.2.0')
})
