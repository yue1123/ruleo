/**
 * 发布产物的端到端测试：像使用方一样用 pnpm 安装打包出来的 tarball，再真实运行 stylelint。
 *
 * 仓库内 exports 指向 src/*.ts，依赖也都能从工作区找到，所以发布后才会出现的问题
 * （Node 不对 node_modules 里的 .ts 做类型擦除、产物缺文件、依赖没声明、pnpm 不提升间接依赖导致预设找不到）
 * 在其他测试里都发现不了，只能在这里拦住。
 *
 * 安装用 --prefer-offline：包从本机 pnpm store 取，但仍需要联网拿依赖的元数据。
 */

import path from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { spawnSync, execFileSync } from 'node:child_process'
import { it, expect, afterAll, describe, beforeAll } from 'vitest'
import { rmSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, writeFileSync } from 'node:fs'

import packageJson from '../package.json' with { type: 'json' }

const PKG_ROOT = fileURLToPath(new URL('..', import.meta.url))

/** 临时的使用方项目，在 beforeAll 里创建 */
const project = { directory: '' }

const FILES: Record<string, string> = {
  'src/a.css': '.a {\n  colr: red;\n}\n',
  'src/b.scss': '$x: 1px;\n\n.b {\n  @extend .a;\n\n  margin: $x;\n}\n',
  'src/C.vue':
    '<template>\n  <div />\n</template>\n\n<style scoped lang="scss">\n.c :deep(.d) {\n  transition: color 1s;\n}\n</style>\n',
  'src/index.html': '<style>\n  .e {\n    colr: red;\n  }\n</style>\n',
}

/** 期望的报错：`文件 规则名` */
const EXPECTED = [
  'src/C.vue ruleo/media-prefers-reduced-motion',
  'src/a.css property-no-unknown',
  'src/b.scss scss/at-extend-no-missing-placeholder',
  'src/index.html property-no-unknown',
]

function writeConfig(file: string): void {
  const { directory } = project
  for (const name of readdirSync(directory)) {
    if (name.startsWith('stylelint.config.')) rmSync(path.join(directory, name))
  }
  writeFileSync(
    path.join(directory, file),
    "import { defineConfig } from '@ruleo/stylelint-config'\n\nexport default defineConfig()\n",
  )
}

/** 运行 stylelint，返回排好序的 `文件 规则名` */
function runStylelint(): string[] {
  const result = spawnSync(
    path.join(project.directory, 'node_modules/.bin/stylelint'),
    ['src/**/*', '--formatter', 'json'],
    { cwd: project.directory, encoding: 'utf8' },
  )
  let parsed: { source: string; warnings: { rule: string }[] }[]
  try {
    parsed = JSON.parse(result.stderr || result.stdout) as typeof parsed
  } catch {
    throw new Error(`stylelint 没有输出 JSON：\n${result.stdout}${result.stderr}`)
  }
  const reported = parsed.flatMap(({ source, warnings }) => {
    const file = path.relative(project.directory, source)
    return warnings.map(({ rule }) => `${file} ${rule}`)
  })
  return reported.toSorted((a, b) => a.localeCompare(b))
}

describe('发布产物', () => {
  beforeAll(() => {
    // macOS 的临时目录在 /var 软链接下，stylelint 输出的是真实路径
    const temporary = mkdtempSync(path.join(tmpdir(), 'stylelint-config-package-'))
    const directory = realpathSync(temporary)
    project.directory = directory
    // pnpm pack 会先执行 prepack（构建），并按 publishConfig 改写 exports
    execFileSync('pnpm', ['pack', '--pack-destination', directory], {
      cwd: PKG_ROOT,
      stdio: 'pipe',
    })
    const tarball = readdirSync(directory).find((name) => name.endsWith('.tgz'))!
    writeFileSync(
      path.join(directory, 'package.json'),
      JSON.stringify({
        name: 'consumer',
        private: true,
        type: 'module',
        devDependencies: {
          '@ruleo/stylelint-config': `file:./${tarball}`,
          stylelint: packageJson.devDependencies.stylelint,
        },
      }),
    )
    execFileSync('pnpm', ['install', '--prefer-offline', '--ignore-workspace'], {
      cwd: directory,
      stdio: 'pipe',
    })
    for (const [file, content] of Object.entries(FILES)) {
      mkdirSync(path.dirname(path.join(directory, file)), { recursive: true })
      writeFileSync(path.join(directory, file), content)
    }
  }, 180_000)

  afterAll(() => {
    rmSync(project.directory, { recursive: true, force: true })
  })

  it.each(['stylelint.config.mjs', 'stylelint.config.ts'])('%s：各类文件按预期报错', (file) => {
    writeConfig(file)
    expect(runStylelint()).toEqual(EXPECTED.toSorted((a, b) => a.localeCompare(b)))
  })
})
