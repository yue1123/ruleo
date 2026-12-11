/**
 * 测试用的「Vue 插件」：名字和 @vitejs/plugin-vue 一样，把 .vue 文件当作普通 JS 加载。
 * 检查只看插件名，用不着真的编译 SFC；.vue 里的导入照样经过 Vite 的解析，能复现别名解析不到的问题。
 */

import type { Plugin } from 'vite'

import { readFileSync } from 'node:fs'

export function fakeVue(): Plugin {
  return {
    name: 'vite:vue',
    load(id) {
      if (!id.endsWith('.vue')) return
      return { code: readFileSync(id, 'utf8'), moduleType: 'js' }
    },
  }
}
