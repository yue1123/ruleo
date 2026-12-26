import type { Config } from '../types.ts'

import { pluginVitest } from '../modules.ts'
import { pluginCustomRules } from '../rules/index.ts'
import { GLOB_TESTS, GLOB_SOURCE_TESTS } from '../globs.ts'

/** 测试文件的规则（Vitest，API 与 Jest 兼容） */
export function tests(): Config[] {
  return [
    {
      name: 'ruleo/tests',
      files: GLOB_TESTS,
      plugins: { vitest: pluginVitest },
      rules: {
        // 调试时留下的 describe/it/test.only 会让同文件的其他测试被静默跳过，CI 显示通过却漏测
        'vitest/no-focused-tests': 'error',
        // .skip / xit / xdescribe：被拦住时把失败的测试跳过，比修好它省事，CI 却照样显示通过
        'vitest/no-disabled-tests': 'error',
      },
    },
    {
      name: 'ruleo/tests/location',
      files: [GLOB_SOURCE_TESTS],
      plugins: { ruleo: pluginCustomRules },
      rules: {
        'ruleo/tests-directory': 'error',
      },
    },
  ]
}
