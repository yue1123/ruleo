/**
 * 通用的依赖卫生规则，与框架无关：引用的包要声明、路径要能解析、业务代码不引用开发依赖和测试文件、
 * 找出从入口引用不到的文件。改编自 dependency-cruiser 自带的 configs/recommended。
 */

import type { RuleContext } from '../types.ts'

import { defineRules } from './define.ts'
import {
  testFiles,
  entryFile,
  mocksDirectory,
  VIRTUAL_MODULES,
  DECLARATION_FILES,
} from '../patterns.ts'

/**
 * `extraEntries`：除入口 main.ts 外，再从这些文件出发找引用（正则）。约定式路由的页面由构建插件经虚拟模块加载，
 * 从 main.ts 沿着 import 找不到，要把页面文件也当成入口
 */
export function hygieneRules(
  { root }: RuleContext,
  { extraEntries = [] }: { extraEntries?: readonly string[] } = {},
) {
  const mocks = mocksDirectory(root)
  const tests = testFiles(root)
  const entries = [entryFile(root), ...extraEntries]
  return defineRules([
    {
      name: 'no-non-package-json',
      severity: 'error',
      comment:
        '引用了 package.json 里没有声明的包。请用 pnpm add 把它加进 dependencies（只在开发和测试时用的加进 devDependencies）。',
      from: {},
      to: { dependencyTypes: ['npm-no-pkg', 'npm-unknown'] },
    },
    {
      name: 'not-to-unresolvable',
      severity: 'error',
      comment:
        "引用的路径解析不到文件：是 npm 包就用 pnpm add 装上（没声明的包在 pnpm 下解析不到）；是项目里的文件就检查拼写和文件是否存在，路径别名要写在 tsconfig 的 paths 里。构建插件提供的虚拟模块，在 .dependency-cruiser.ts 的 rules 里用 exclude.to 放过，如 { 'not-to-unresolvable': { exclude: { to: ['^#imports$'] } } }。",
      from: {},
      to: { couldNotResolve: true, pathNot: VIRTUAL_MODULES },
    },
    {
      name: 'not-to-dev-dep',
      severity: 'error',
      comment:
        '业务代码引用了 devDependencies 里的包，生产环境可能装不上它。运行时要用的包请移到 dependencies；只给测试用的代码请放进测试文件。',
      // 类型声明文件里引用类型的三斜线指令（不写原文：Knip 会把注释里的指令当成依赖）不算运行时引用；测试文件的依赖不在图里（见 options.ts）；
      // mocks/ 只在开发环境（入口里 `import.meta.env.DEV` 才动态加载）和测试里用，msw 本来就该是开发依赖
      from: { path: `^${root}/`, pathNot: [DECLARATION_FILES, mocks] },
      // 纯类型引用编译后就没有了，不影响运行时
      to: { dependencyTypes: ['npm-dev'], dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'not-to-test',
      severity: 'error',
      comment: '业务代码不能引用测试文件。测试和业务共用的代码请放在业务目录里，由测试去引用它。',
      from: { pathNot: tests },
      to: { path: tests },
    },
    {
      name: 'no-unused-files',
      severity: 'warn',
      comment:
        "从入口出发引用不到这个文件（入口是 main.ts 或 main.tsx，Vue 预设还包括 views/、pages/ 下的页面文件），多半是没用的代码：确认没用就删掉。经 import.meta.glob 等方式加载的文件查不到引用，在 .dependency-cruiser.ts 的 rules 里用 exclude.to 排除，如 { 'no-unused-files': { exclude: { to: ['^src/modules/'] } } }。",
      // 入口是 main.ts（Vue）或 main.tsx（React）；没有入口（如组件库）时这条规则不匹配任何文件，不会报
      from: { path: entries },
      // mocks/ 里测试用的 server 只被 test-setup 引用（测试文件的依赖不在图里），没用到的 handler 也不算没用的代码
      // 入口自己也要排除：有多个入口时，dependency-cruiser 会拿入口之间互相检查，入口会被报成引用不到
      to: {
        path: `^${root}/`,
        pathNot: [tests, DECLARATION_FILES, mocks, ...entries],
        reachable: false,
      },
    },
  ])
}
