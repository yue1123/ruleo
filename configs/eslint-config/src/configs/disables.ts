import type { Config } from '../types.ts'

import { namingConvention } from './typescript.ts'
import { GLOB_DTS, GLOB_MOCKS, GLOB_TESTS, GLOB_SCRIPTS_DIR } from '../globs.ts'

/** 按文件类型放宽规则，放在最后以覆盖前面的配置 */
export function disables(): Config[] {
  return [
    {
      name: 'ruleo/disables/dts',
      files: [GLOB_DTS],
      rules: {
        'no-restricted-syntax': 'off',
        'import/no-duplicates': 'off',
        'unused-imports/no-unused-vars': 'off',
        // .d.ts 描述的是别处已经定好的东西（第三方模块、全局对象、.env 里的环境变量），属性名不由写的人决定，
        // 不查格式（如 base_url、VITE_apiUrl）；接口名、类型名是自己起的，照常检查
        '@typescript-eslint/naming-convention': namingConvention({
          selector: 'typeProperty',
          // eslint-disable-next-line unicorn/no-null -- naming-convention 规定用 null 表示「不检查格式」
          format: null,
        }),
      },
    },
    {
      name: 'ruleo/disables/scripts',
      files: [GLOB_SCRIPTS_DIR],
      rules: { 'no-console': 'off' },
    },
    {
      // Stylelint 关闭规则的原生写法就是 null（`'color-named': null`），不用每处都写禁用注释
      name: 'ruleo/disables/stylelint-config',
      files: ['**/stylelint.config.{js,mjs,cjs,ts,mts,cts}'],
      rules: { 'unicorn/no-null': 'off' },
    },
    {
      // mock 和测试要照后端的样子造数据，没有值的字段就是 null；业务代码自己的「没有值」仍然用 undefined
      name: 'ruleo/disables/api-data',
      files: [GLOB_MOCKS, ...GLOB_TESTS],
      rules: { 'unicorn/no-null': 'off' },
    },
    {
      // describe → it → 回调 天然有 3 层嵌套
      name: 'ruleo/disables/tests',
      files: GLOB_TESTS,
      rules: { 'max-nested-callbacks': ['error', 5] },
    },
  ]
}
