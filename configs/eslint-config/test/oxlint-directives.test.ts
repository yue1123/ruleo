/**
 * 压掉 oxlint 规则的 eslint-disable 注释：ESLint 里这些规则是关掉的，注释不能被报成「未使用」；
 * 压掉 ESLint 规则的注释照常检查。
 */

import path from 'node:path'
import { ESLint } from 'eslint'
import { tmpdir } from 'node:os'
import { rmSync, mkdtempSync, writeFileSync } from 'node:fs'
import { it, expect, describe, afterAll, beforeAll } from 'vitest'

import type { Options } from '../src/index.ts'

import { defineConfig, OXLINT_CONFIG_PATH } from '../src/index.ts'

const directory = mkdtempSync(path.join(tmpdir(), 'eslint-config-directives-'))

beforeAll(() => {
  // legacy/ 下让 oxlint 多执行一条 eqeqeq：同一条规则在不同文件上由不同的工具执行
  writeFileSync(
    path.join(directory, '.oxlintrc.json'),
    JSON.stringify({
      extends: [OXLINT_CONFIG_PATH],
      overrides: [{ files: ['legacy/**'], rules: { eqeqeq: 'error' } }],
    }),
  )
})

afterAll(() => {
  rmSync(directory, { recursive: true, force: true })
})

/** 返回 ESLint 的报错：`行号 消息`，以及带自动修复的行号 */
async function lint(
  file: string,
  code: string,
  options: Partial<Options> = {},
): Promise<{ messages: string[]; fixable: number[] }> {
  const eslint = new ESLint({
    cwd: directory,
    overrideConfigFile: true,
    overrideConfig: defineConfig({ tsconfigRootDir: directory, vue: true, ...options }),
  })
  const [result] = await eslint.lintText(code, { filePath: path.join(directory, file) })
  const messages = result?.messages ?? []
  return {
    messages: messages.map((m) => `L${m.line} ${m.message}`),
    fixable: messages.filter((m) => m.fix).map((m) => m.line),
  }
}

const SCRIPT = [
  'export function demo(value: number): number {',
  '  let x = value',
  '  // eslint-disable-next-line no-self-assign -- oxlint 规则，用上了',
  '  x = x',
  '  // eslint-disable-next-line no-self-assign -- oxlint 规则，没用上',
  '  const y = x',
  '  // eslint-disable-next-line eqeqeq -- ESLint 规则，用上了',
  '  const isA = y == 1',
  '  // eslint-disable-next-line eqeqeq -- ESLint 规则，没用上',
  '  const isB = y === 2',
  '  return isA && isB ? 1 : 0',
  '}',
  '',
].join('\n')

const UNUSED_EQEQEQ =
  "L9 Unused eslint-disable directive (no problems were reported from 'eqeqeq')."

describe('压掉 oxlint 规则的注释', () => {
  it('不报未使用；压掉 ESLint 规则的注释照常检查，并能自动删除', async () => {
    const { messages, fixable } = await lint('src/demo.ts', SCRIPT)
    expect(messages).toEqual([UNUSED_EQEQEQ])
    expect(fixable).toEqual([9])
  })

  it('同一条规则按文件判断由谁执行', async () => {
    // legacy/ 下 eqeqeq 由 oxlint 执行，压掉它的注释也不报
    const { messages } = await lint('legacy/demo.ts', SCRIPT)
    expect(messages).toEqual([])
  })

  it('同时点名两类规则时只报 ESLint 规则，不提供会删掉 oxlint 规则的自动修复', async () => {
    const code = [
      'export function isOne(value: number): boolean {',
      '  // eslint-disable-next-line no-self-assign, eqeqeq -- 都没用上',
      '  return value === 1',
      '}',
      '',
    ].join('\n')
    const { messages, fixable } = await lint('src/demo.ts', code)
    expect(messages).toEqual([
      "L2 Unused eslint-disable directive (no problems were reported from 'eqeqeq').",
    ])
    expect(fixable).toEqual([])
  })

  it('.vue 中同样处理，模板里的注释仍然由 eslint-plugin-vue 的 processor 处理', async () => {
    const code = [
      '<script setup lang="ts">',
      'let x = 1',
      '// eslint-disable-next-line no-self-assign -- oxlint 规则，用上了',
      'x = x',
      '// eslint-disable-next-line eqeqeq -- ESLint 规则，没用上',
      'const isOne = x === 1',
      'const items = [1, 2]',
      '</script>',
      '',
      '<template>',
      '  <!-- eslint-disable-next-line vue/require-v-for-key -- 模板规则，用上了 -->',
      '  <span v-for="item in items">{{ item }}{{ isOne }}</span>',
      '</template>',
      '',
    ].join('\n')
    const { messages } = await lint('src/Demo.vue', code)
    expect(messages).toEqual([
      "L5 Unused eslint-disable directive (no problems were reported from 'eqeqeq').",
    ])
  })

  it('不使用 oxlint 时所有规则都由 ESLint 检查', async () => {
    const { messages } = await lint('src/demo.ts', SCRIPT, { oxlint: false })
    expect(messages).toEqual([
      "L5 Unused eslint-disable directive (no problems were reported from 'no-self-assign').",
      UNUSED_EQEQEQ,
    ])
  })
})
