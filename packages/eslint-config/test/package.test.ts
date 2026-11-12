/**
 * 发布产物的端到端测试：像使用方一样安装打包出来的 tarball，再真实运行 lint。
 *
 * 仓库内 exports 指向 src/*.ts，pnpm workspace 的软链接让源码不在 node_modules 下，
 * 所以发布后才会出现的问题（Node 不对 node_modules 里的 .ts 做类型擦除、产物缺文件、
 * 依赖没声明）在其他测试里都发现不了，只能在这里拦住。
 *
 * 安装用 --prefer-offline：包从本机 pnpm store 取，但仍需要联网拿依赖的元数据。
 */

import path from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { spawnSync, execFileSync } from 'node:child_process'
import { it, expect, afterAll, describe, beforeAll } from 'vitest'
import { rmSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs'

import packageJson from '../package.json' with { type: 'json' }

const PKG_ROOT = fileURLToPath(new URL('..', import.meta.url))

/** 临时的使用方项目，在 beforeAll 里创建 */
const project = { directory: '' }

/** 在临时项目里运行 node_modules/.bin 下的命令 */
function run(bin: string, cliArguments: string[]): { status: number | null; output: string } {
  const { directory } = project
  const result = spawnSync(path.join(directory, 'node_modules/.bin', bin), cliArguments, {
    cwd: directory,
    encoding: 'utf8',
  })
  return { status: result.status, output: result.stdout + result.stderr }
}

function writeEslintConfig(file: string): void {
  const { directory } = project
  for (const name of readdirSync(directory)) {
    if (name.startsWith('eslint.config.')) rmSync(path.join(directory, name))
  }
  writeFileSync(
    path.join(directory, file),
    [
      "import { defineConfig } from '@ruleo/eslint-config'",
      '',
      'export default defineConfig(',
      '  { tsconfigRootDir: import.meta.dirname },',
      "  { rules: { 'unicorn/filename-case': ['error', { case: 'kebabCase' }] } },",
      ')',
      '',
    ].join('\n'),
  )
}

describe('发布产物', () => {
  beforeAll(() => {
    const directory = mkdtempSync(path.join(tmpdir(), 'eslint-config-package-'))
    project.directory = directory
    // pnpm pack 会先执行 prepack（构建），并按 publishConfig 改写 exports
    execFileSync('pnpm', ['pack', '--pack-destination', directory], {
      cwd: PKG_ROOT,
      stdio: 'pipe',
    })
    const tarball = readdirSync(directory).find((name) => name.endsWith('.tgz'))!

    const { eslint, oxlint, typescript } = packageJson.devDependencies
    writeFileSync(
      path.join(directory, 'package.json'),
      JSON.stringify({
        name: 'consumer',
        private: true,
        type: 'module',
        devDependencies: {
          '@ruleo/eslint-config': `file:./${tarball}`,
          eslint,
          oxlint,
          typescript,
          jiti: '^2.7.0',
        },
      }),
    )
    writeFileSync(
      path.join(directory, '.oxlintrc.json'),
      JSON.stringify({ extends: ['./node_modules/@ruleo/eslint-config/oxlintrc.json'] }),
    )
    mkdirSync(path.join(directory, 'src'))
    // 一处 ESLint 执行的问题（eqeqeq）+ 一处 oxlint 执行的问题（no-debugger）
    writeFileSync(
      path.join(directory, 'src/index.ts'),
      'export const same = (a: number) => a == 1\ndebugger\n',
    )
    execFileSync('pnpm', ['install', '--prefer-offline', '--ignore-workspace'], {
      cwd: directory,
      stdio: 'pipe',
    })
  }, 120_000)

  afterAll(() => {
    rmSync(project.directory, { recursive: true, force: true })
  })

  it.each(['eslint.config.mjs', 'eslint.config.ts'])('%s 能加载配置并执行规则', (file) => {
    writeEslintConfig(file)
    const { status, output } = run('eslint', ['src'])
    expect(output).toContain('eqeqeq')
    // no-debugger 由 oxlint 执行，ESLint 中已经关闭
    expect(output).not.toContain('no-debugger')
    expect(status).toBe(1)
  })

  it('oxlint 通过 extends 使用包自带的配置', () => {
    const { status, output } = run('oxlint', ['src'])
    expect(output).toContain('no-debugger')
    expect(status).toBe(1)
  })

  it('rules 有类型检查', () => {
    const { directory } = project
    writeEslintConfig('eslint.config.ts')
    const config = path.join(directory, 'eslint.config.ts')
    const tsconfig = path.join(directory, 'tsconfig.json')
    const compilerOptions = {
      strict: true,
      module: 'nodenext',
      noEmit: true,
      skipLibCheck: false,
      types: [],
    }
    writeFileSync(tsconfig, JSON.stringify({ compilerOptions, files: [config] }))
    // import.meta.dirname 需要 Node 类型，这里不装 @types/node，换成字符串
    const valid =
      "import { defineConfig } from '@ruleo/eslint-config'\n\nexport default defineConfig({ tsconfigRootDir: '.' }, { rules: { 'unicorn/filename-case': ['error', { case: 'kebabCase' }] } })\n"
    writeFileSync(config, valid)
    expect(run('tsc', ['-p', tsconfig]).output).toBe('')

    writeFileSync(config, valid.replace('kebabCase', 'kebab'))
    const { status, output } = run('tsc', ['-p', tsconfig])
    expect(output).toContain('"kebab"')
    expect(status).not.toBe(0)
  })
})
