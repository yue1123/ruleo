import { defineConfig } from './src/index.ts'

// test/fixtures 是故意违规的 lint 样例
// src/generated/ 是生成的文件（如规则类型 rule-options.d.ts）：不忽略的话 lint:fix 会改写它（unicorn/prefer-type-literal-last），typegen.test.ts 随即失败
export default defineConfig(
  {
    tsconfigRootDir: import.meta.dirname,
    ignores: ['test/fixtures/**', 'src/generated/**'],
    vue: true,
    // 仓库里不构建，src/ 由 Node 类型擦除直接运行；test/ 里的 full-config.ts 也被 scripts/ 引用
    requireImportExtensions: ['src/**', 'test/**'],
  },
  {
    // 外部模块（插件、预设）统一在 src/modules.ts 中引入并注明来源，其他文件从那里引用
    files: ['src/**/*.ts'],
    ignores: ['src/modules.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: String.raw`^(?!\.|node:|eslint$)`,
              message:
                'eslint插件模块统一在 src/modules.ts 中引入（注明源码地址），这里从 ./modules.ts 引用',
            },
          ],
        },
      ],
    },
  },
)
