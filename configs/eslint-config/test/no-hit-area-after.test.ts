/**
 * ruleo/no-hit-area-after 对单个类名的判断。整条规则在 JSX / Vue 里的行为见 fixtures/tailwind/ 的样例。
 */

import path from 'node:path'
import { readFileSync } from 'node:fs'
import { it, expect, describe } from 'vitest'

import { runEslint, FIXTURES_DIR } from './helpers.ts'
import { hasAfterVariant } from '../src/rules/no-hit-area-after.ts'

describe('hasAfterVariant：有没有写到 ::after 的 variant', () => {
  it.each([
    "after:content-['x']",
    'md:after:bg-red-500',
    'after:hover:block',
    '[&::after]:block',
    '[&:after]:block',
  ])('%s 有', (className) => {
    expect(hasAfterVariant(className)).toBe(true)
  })

  it.each([
    'after',
    "before:content-['*']",
    "content-['after:x']",
    "[&[data-x='after:']]:block",
    'hit-2',
    'peer-after',
  ])('%s 没有', (className) => {
    expect(hasAfterVariant(className)).toBe(false)
  })
})

describe('报错位置：只标记 after: 类名，不标记整个 class 属性', () => {
  it.each([
    ['tailwind/hit-area.tsx', ["after:content-['x']", 'md:after:bg-red-500', '[&::after]:block']],
    ['tailwind/HitArea.vue', [String.raw`after:content-[\'x\']`]],
  ])('%s', async (file, expected) => {
    const lines = readFileSync(path.join(FIXTURES_DIR, file), 'utf8').split('\n')
    const diagnostics = await runEslint(file)
    const marked = diagnostics
      .filter((d) => d.rule === 'ruleo/no-hit-area-after')
      .map((d) => lines[d.line - 1]!.slice(d.column - 1, d.endColumn - 1))
    expect(marked).toEqual(expected)
  })
})
