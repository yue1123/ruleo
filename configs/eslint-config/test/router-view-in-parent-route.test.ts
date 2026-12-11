/**
 * ruleo/router-view-in-parent-route：样例（fixtures/src/pages/）之外的情况。
 * 规则要看文件旁边有没有同名目录，所以都借用样例目录里真实存在的 orders/、users/、about/。
 */

import path from 'node:path'
import { it, expect, describe } from 'vitest'

import { createEslint, FIXTURES_DIR } from './helpers.ts'
import { hasChildPages } from '../src/rules/router-view-in-parent-route.ts'

const RULE = 'ruleo/router-view-in-parent-route'
const PAGES = path.join(FIXTURES_DIR, 'src/pages')

/** 把一段 SFC 当成 src/pages/orders.vue（旁边有 orders/[id].vue）检查，返回这条规则报错的行号 */
async function reportedLines(code: string): Promise<number[]> {
  const filePath = path.join(PAGES, 'orders.vue')
  const [result] = await createEslint(true).lintText(code, { filePath })
  return (result?.messages ?? []).filter((m) => m.ruleId === RULE).map((m) => m.line)
}

describe('hasChildPages：同名目录里有没有页面', () => {
  it.each([
    ['users.vue', true],
    ['orders.vue', true],
    // about/ 里只有 components/，插件不会为它生成路由
    ['about.vue', false],
    // 没有同名目录
    ['users/index.vue', false],
  ])('%s → %s', (file, expected) => {
    expect(hasChildPages(path.join(PAGES, file))).toBe(expected)
  })
})

describe('RouterView 写在哪里都算', () => {
  it.each([
    ['短横线写法', '<template>\n  <router-view />\n</template>\n'],
    ['在 v-if 里', '<template>\n  <div v-if="ready">\n    <RouterView />\n  </div>\n</template>\n'],
    [
      '用插槽包一层',
      '<template>\n  <RouterView v-slot="{ Component }">\n    <component :is="Component" />\n  </RouterView>\n</template>\n',
    ],
  ])('%s', async (_, code) => {
    expect(await reportedLines(code)).toEqual([])
  })
})

describe('报错位置', () => {
  it('有模板时报在 <template> 那一行', async () => {
    expect(
      await reportedLines(
        '<script setup lang="ts"></script>\n\n<template>\n  <p />\n</template>\n',
      ),
    ).toEqual([3])
  })

  it('没有模板时报在第一行', async () => {
    expect(await reportedLines('<script setup lang="ts">\nconst a = 1\n</script>\n')).toEqual([1])
  })
})
