/**
 * `ruleo/component-directory`：组件是一个目录，目录名就是组件名（大驼峰），根组件是里面的 `index.vue`。
 *
 * 所有组件一个样子，测试和拆出来的部分都有地方放，也不会出现 `UserCard.vue` 旁边又有 `UserCard/` 的两种写法。
 * 目录里除了 `index.vue` 放什么不管。
 *
 * 只作用于 `src/` 下 `components/` 里的 `.vue`（files 见 frameworks/vue.ts），包括页面旁边的 `components/`。
 * 规则要看目录里有没有 `index.vue`，目录结构的摘要写进了配置的 settings（见 cache-digest.ts）。
 */

import type { Rule } from 'eslint'

import path from 'node:path'
import { existsSync } from 'node:fs'

import { templateLocation } from './vue-template.ts'

const COMPONENT_NAME = /^[A-Z][A-Za-z0-9]*$/

export interface ComponentFile {
  /** `components/` 下的第一级目录名；直接放在 `components/` 下时没有 */
  directory?: string
  /** 组件目录的绝对路径 */
  root?: string
}

/** 文件属于哪个组件目录。从最后一个 `src` 往后找第一个 `components`：上层目录碰巧叫 components 时不会认错 */
export function componentFile(file: string): ComponentFile | undefined {
  const parts = file.split(path.sep)
  const components = parts.indexOf('components', parts.lastIndexOf('src') + 1)
  if (components === -1) return undefined
  // 组件目录后面至少还有一段文件名
  if (components + 2 >= parts.length) return {}
  return {
    directory: parts[components + 1]!,
    root: parts.slice(0, components + 2).join(path.sep),
  }
}

/** `user-card`、`userCard` → `UserCard`，用在提示里 */
function pascalCase(name: string): string {
  return name
    .split(/[^A-Za-z0-9]+/u)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('')
}

export const componentDirectory: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Require each component to be a PascalCase directory whose root component is `index.vue`',
    },
    schema: [],
    messages: {
      flat: '把 {{name}}.vue 挪成 {{component}}/index.vue：组件是一个目录，目录名就是组件名，根组件是里面的 index.vue',
      root: '把 index.vue 挪进组件自己的目录，如 UserCard/index.vue：components/ 下直接放的是组件目录，目录名就是组件名',
      missing:
        '在 {{directory}}/ 里加上根组件 index.vue：components/ 下的每个目录是一个组件，从 {{directory}}/index.vue 引入；它不是组件而是分组时，去掉这一层',
      name: '把目录 {{directory}}/ 改名成 {{component}}/：目录名就是组件名，用大驼峰',
    },
  },
  create(context) {
    const file = context.physicalFilename
    const found = file.endsWith('.vue') ? componentFile(file) : undefined
    if (found === undefined) return {}
    const report = (messageId: string, data: Record<string, string>): Rule.RuleListener => ({
      Program(node) {
        context.report({ loc: templateLocation(node), messageId, data })
      },
    })
    const name = path.basename(file, '.vue')
    const { directory, root } = found
    if (directory === undefined || root === undefined) {
      return report(name === 'index' ? 'root' : 'flat', { name, component: pascalCase(name) })
    }
    if (!existsSync(path.join(root, 'index.vue'))) return report('missing', { directory })
    // 目录名只在根组件上报一次
    if (file === path.join(root, 'index.vue') && !COMPONENT_NAME.test(directory)) {
      return report('name', { directory, component: pascalCase(directory) })
    }
    return {}
  },
}
