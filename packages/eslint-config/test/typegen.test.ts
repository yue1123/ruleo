/**
 * src/generated/rule-options.d.ts（规则的类型声明）要与当前加载的插件一致：升级或新增插件后需要重新生成。
 */

import path from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { it, expect, describe } from 'vitest'
import { spawnSync } from 'node:child_process'
import { rmSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'

import { TYPEGEN_PATH } from '../scripts/typegen.ts'

// 不写成 new URL('../node_modules/.bin/tsc', …)：Knip 会把它当成引用了名为 tsc 的包
const TSC_BIN = path.join(fileURLToPath(new URL('..', import.meta.url)), 'node_modules/.bin/tsc')
const TYPEGEN_SCRIPT = fileURLToPath(new URL('../scripts/typegen.ts', import.meta.url))

describe('规则类型声明', () => {
  it('与插件一致，过期时运行 pnpm --filter @ruleo/eslint-config typegen', () => {
    const actual = readFileSync(TYPEGEN_PATH, 'utf8')
    // 在子进程里生成并去掉 NODE_PATH：vitest 的启动脚本设置了它，会让生成结果不同（见 scripts/typegen.ts）
    const { NODE_PATH: _ignored, ...environment } = process.env
    const { stdout: expected, stderr } = spawnSync(process.execPath, [TYPEGEN_SCRIPT, '--stdout'], {
      encoding: 'utf8',
      env: environment,
      maxBuffer: 64 * 1024 * 1024,
    })
    expect(stderr).toBe('')
    // 不用 toBe：文件有两万多行，失败时 diff 输出没有意义
    expect(
      actual === expected,
      'src/generated/rule-options.d.ts 已过期，运行 pnpm --filter @ruleo/eslint-config typegen',
    ).toBe(true)
  }, 60_000)

  it('关闭 skipLibCheck 时也没有类型错误（类型随包发布，使用方可能不跳过 .d.ts 检查）', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'eslint-config-typegen-'))
    try {
      const tsconfig = path.join(directory, 'tsconfig.json')
      const compilerOptions = {
        strict: true,
        module: 'nodenext',
        noEmit: true,
        skipLibCheck: false,
        types: [],
      }
      writeFileSync(tsconfig, JSON.stringify({ compilerOptions, files: [TYPEGEN_PATH] }))
      const { status, stdout } = spawnSync(TSC_BIN, ['-p', tsconfig], { encoding: 'utf8' })
      expect(stdout).toBe('')
      expect(status).toBe(0)
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })
})
