/**
 * `ruleo/router-view-in-parent-route`：约定式路由的父路由文件里必须有 `<RouterView>`。
 *
 * vue-router 的约定式路由里，`users.vue` 和 `users/` 目录同时存在时，`users.vue` 是父路由（布局），
 * `users/` 下的页面是它的子路由，渲染在它的 `<RouterView>` 里。父路由里忘了写 `<RouterView>`，
 * 子页面（如 `/users/1`）打开是空白：不报错，类型检查也能过。常见的原因是把 `users.vue` 当成了 `/users` 页面本身，
 * 那个页面应该写成 `users/index.vue`。
 *
 * 只作用于页面目录下的 `.vue`（files 见 frameworks/vue.ts）。`users/` 里只有 `components/` 时不算有子路由：
 * 约定是用插件的 `exclude` 把 `components/` 排除出路由。
 */

import type { AST, Rule } from 'eslint'

import path from 'node:path'
import { statSync, readdirSync } from 'node:fs'

interface TemplateNode {
  type: string
  rawName?: string
  children?: TemplateNode[]
  startTag?: { loc: AST.SourceLocation }
}

/** 和页面文件同名的目录里有没有页面（不在 components/ 里的 .vue） */
export function hasChildPages(pageFile: string): boolean {
  const directory = pageFile.replace(/\.vue$/, '')
  try {
    if (!statSync(directory).isDirectory()) return false
  } catch {
    return false
  }
  return readdirSync(directory, { recursive: true, encoding: 'utf8' }).some(
    (file) => file.endsWith('.vue') && !file.split(path.sep).includes('components'),
  )
}

/** 模板里有没有 `<RouterView>` / `<router-view>`，包括写在 v-if、插槽等任何位置的 */
function hasRouterView(node: TemplateNode): boolean {
  if (
    node.type === 'VElement' &&
    node.rawName?.replaceAll('-', '').toLowerCase() === 'routerview'
  ) {
    return true
  }
  return (node.children ?? []).some((child) => hasRouterView(child))
}

export const routerViewInParentRoute: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Require `<RouterView>` in a file-based route that has a directory of child routes with the same name',
    },
    schema: [],
    messages: {
      missing:
        '{{name}}.vue 旁边有同名目录 {{name}}/，约定式路由把 {{name}}.vue 当成 {{name}}/ 下页面的父路由，子页面渲染在它的 <RouterView> 里，现在打开是空白。它是这些页面共用的布局，就在模板里加上 <RouterView />；它只是 /{{name}} 这一个页面，就挪成 {{name}}/index.vue',
    },
  },
  create(context) {
    const file = context.physicalFilename
    if (!file.endsWith('.vue') || !hasChildPages(file)) return {}
    const name = path.basename(file, '.vue')
    return {
      Program(node) {
        // vue-eslint-parser 把模板挂在 Program 上
        const template = (node as unknown as { templateBody?: TemplateNode | null }).templateBody
        if (template && hasRouterView(template)) return
        context.report({
          loc: template?.startTag?.loc ?? { line: 1, column: 0 },
          messageId: 'missing',
          data: { name },
        })
      },
    }
  },
}
