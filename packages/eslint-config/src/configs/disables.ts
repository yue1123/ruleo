import type { Config } from '../types.ts'

import { GLOB_DTS, GLOB_TESTS, GLOB_SCRIPTS_DIR } from '../globs.ts'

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
      // describe → it → 回调 天然有 3 层嵌套
      name: 'ruleo/disables/tests',
      files: GLOB_TESTS,
      rules: { 'max-nested-callbacks': ['error', 5] },
    },
  ]
}
