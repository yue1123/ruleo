/** ruleo/component-directory：样例（fixtures/src/components/）之外的情况。规则要看目录里有没有 index.vue，所以借用样例目录 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'

import { createEslint, FIXTURES_DIR } from './helpers.ts'
import { componentFile } from '../src/rules/component-directory.ts'

const RULE = 'ruleo/component-directory'

async function messagesFor(file: string, code = '<template>\n  <p />\n</template>\n') {
  const filePath = path.join(FIXTURES_DIR, file)
  const [result] = await createEslint(true).lintText(code, { filePath })
  return (result?.messages ?? [])
    .filter((message) => message.ruleId === RULE)
    .map(({ line, message }) => ({ line, message }))
}

describe('componentFile：文件属于哪个组件目录', () => {
  const at = (file: string): string => path.join('/repo', file)

  it.each([
    ['src/pages/users/index.vue', undefined],
    ['src/components/UserCard.vue', {}],
    [
      'src/components/UserCard/index.vue',
      { directory: 'UserCard', root: at('src/components/UserCard') },
    ],
    [
      'src/components/UserCard/parts/Header.vue',
      { directory: 'UserCard', root: at('src/components/UserCard') },
    ],
    [
      'src/pages/users/components/UserTable/index.vue',
      { directory: 'UserTable', root: at('src/pages/users/components/UserTable') },
    ],
    // 上层目录碰巧叫 components
    ['components/src/pages/index.vue', undefined],
    ['components/src/components/UserCard.vue', {}],
  ])('%s', (file, expected) => {
    expect(componentFile(at(file))).toEqual(expected)
  })
})

describe('报错写明挪到哪', () => {
  it.each([
    ['src/components/user-card.vue', '把 user-card.vue 挪成 UserCard/index.vue'],
    ['src/pages/about/components/Extra.vue', '把 Extra.vue 挪成 Extra/index.vue'],
    ['src/components/index.vue', '把 index.vue 挪进组件自己的目录，如 UserCard/index.vue'],
    ['src/components/Toolbar/Button.vue', '在 Toolbar/ 里加上根组件 index.vue'],
    ['src/components/badge/index.vue', '把目录 badge/ 改名成 Badge/'],
  ])('%s', async (file, lead) => {
    expect(await messagesFor(file)).toEqual([
      { line: 1, message: expect.stringContaining(lead) as string },
    ])
  })

  it.each([
    ['组件目录里的其他文件', 'src/components/UserCard/parts/Header.vue'],
    ['目录名的问题只在根组件上报', 'src/components/badge/Icon.vue'],
    ['不在 components/ 里', 'src/pages/about.vue'],
    ['不在 src/ 里', 'theme/components/Nav.vue'],
  ])('%s不报', async (_, file) => {
    expect(await messagesFor(file)).toEqual([])
  })
})

it('报在 <template> 那一行，没有模板时报在第一行', async () => {
  const script = '<script setup lang="ts">\nconst a = 1\n</script>\n'
  const file = 'src/components/Extra.vue'
  const lines = async (code: string): Promise<number[]> => {
    const messages = await messagesFor(file, code)
    return messages.map(({ line }) => line)
  }
  expect(await lines(`${script}\n<template>\n  <p />\n</template>\n`)).toEqual([5])
  expect(await lines(script)).toEqual([1])
})
