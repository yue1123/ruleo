import type { Rule } from 'eslint'

import path from 'node:path'
import { readdirSync } from 'node:fs'

import { defineConfig } from '@ruleo/eslint-config'

/**
 * 每个插件一个目录，彼此不互相引用，共用的东西放 src/shared/；
 * 目录外面（src/index.ts、src/types.ts 等）只引用插件的 index.ts，把选项传进去。
 */
const featureZones = readdirSync(path.join(import.meta.dirname, 'src/features'), {
  withFileTypes: true,
})
  .filter((entry) => entry.isDirectory())
  .flatMap(({ name }) => [
    {
      target: `src/features/${name}`,
      from: 'src/features',
      except: [`./${name}`],
      message: `插件之间不互相引用：src/features/${name} 只能引用自己目录里的文件和 src/shared/，要共用的东西挪到 src/shared/。`,
    },
    {
      target: 'src/*.ts',
      from: `src/features/${name}`,
      except: ['./index.ts'],
      message: `插件目录外面只引用 src/features/${name}/index.ts：要用的类型、常量由它转出来，其余文件是插件自己的实现。`,
    },
  ])

/** 选择器命中就报，报错写明改法 */
const RESTRICTED_SYNTAX: readonly { selector: string; message: string }[] = [
  {
    selector: "MemberExpression[object.name='process'][property.name='env']",
    message:
      '开关只来自 conventions() 的选项，不读环境变量：读配置文件的人要能从 vite.config.ts 看出哪些功能开着。临时开关由使用方写成 analyze: process.env.ANALYZE === "1"。',
  },
  {
    selector: "NewExpression[callee.name='Error']",
    message:
      '报错用 src/shared/errors.ts 的 ConventionsError(summary, details)：summary 写成「哪里不对：怎么改」，编辑器弹窗和 CI 摘要往往只显示第一行。',
  },
  {
    selector:
      "BinaryExpression[operator=/^[!=]==?$/]:matches([left.name='mode'][right.value='test'], [left.value='test'][right.name='mode'], [left.property.name='mode'][right.value='test'], [left.value='test'][right.property.name='mode'])",
    message:
      '只在跑测试时才做的事放进 Vitest 的 configureVitest 钩子，不要判断 mode：vite build --mode test 也是这个 mode。',
  },
  {
    selector: "CallExpression[callee.property.name='localeCompare']",
    message:
      '排序用 src/shared/files.ts 的 compareStrings（按码点）：localeCompare 的结果随系统语言变化，生成的文件会在不同机器上不一样。',
  },
]

/**
 * 不用核心规则 no-restricted-syntax：共享配置给它写了自己的选项（禁 export default 等），
 * 在这里再配同名规则会整条覆盖掉。
 */
const restrictedSyntax: Rule.RuleModule = {
  meta: { type: 'problem', schema: [] },
  create: (context) =>
    Object.fromEntries(
      RESTRICTED_SYNTAX.map(({ selector, message }) => [
        selector,
        (node: Rule.Node) => {
          context.report({ node, message })
        },
      ]),
    ),
}

export default defineConfig(
  {
    tsconfigRootDir: import.meta.dirname,
    // src/ 在仓库里由 Node 类型擦除直接运行，相对导入要写明后缀
    requireImportExtensions: ['src/**'],
  },
  {
    files: ['src/**/*.ts'],
    plugins: { 'vite-config': { rules: { 'no-restricted-syntax': restrictedSyntax } } },
    rules: {
      'import/no-restricted-paths': [
        'error',
        {
          // 从仓库根目录跑（Git hooks）时也按本包解析路径
          basePath: import.meta.dirname,
          zones: [
            {
              target: 'src/shared',
              from: 'src/features',
              message: 'src/shared/ 是各插件共用的工具，不依赖具体的插件。',
            },
            ...featureZones,
          ],
        },
      ],
      'vite-config/no-restricted-syntax': 'error',
      // 用 typescript-eslint 的同名规则：共享配置的 no-restricted-imports 有自己的选项，写在这里会整条覆盖掉
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: ['node:fs', 'node:fs/promises'].map((name) => ({
            name,
            importNames: ['writeFile', 'writeFileSync', 'appendFile', 'appendFileSync'],
            message:
              '生成文件用 src/shared/files.ts 的 writeGeneratedFile：内容没变时不写（不触发多余的热更新），目录不存在时创建，写失败报 ConventionsError。',
          })),
        },
      ],
    },
  },
  {
    files: ['src/shared/files.ts'],
    rules: { '@typescript-eslint/no-restricted-imports': 'off' },
  },
  // ESLint 的缓存只看配置、不看规则的实现：选择器写进 settings，改了它缓存才会失效
  { settings: { 'vite-config/restricted-syntax': RESTRICTED_SYNTAX } },
)
