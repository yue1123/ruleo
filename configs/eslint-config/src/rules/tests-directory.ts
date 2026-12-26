/**
 * `ruleo/tests-directory`：`src/` 里的测试放进源文件旁边的 `__tests__/`，不和源文件平铺在一起。
 *
 * 看目录时源码和测试分得开。包自己的 `test/` 目录不在 `src/` 里，不受影响。
 */

import type { Rule } from 'eslint'

import path from 'node:path'

const DIRECTORY = '__tests__'

export const testsDirectory: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Require test files under `src/` to live in a `__tests__` directory',
    },
    schema: [],
    messages: {
      flat: '把 {{name}} 挪到旁边的 __tests__/{{name}}：src/ 里的测试不和源文件平铺在一起。挪完把里面的 ./ 导入改成 ../',
    },
  },
  create(context) {
    const file = context.physicalFilename
    if (path.dirname(file).split(path.sep).includes(DIRECTORY)) return {}
    return {
      Program(node) {
        context.report({
          // 报在第一条语句上：开头的注释不算
          loc: node.body[0]?.loc?.start ?? { line: 1, column: 0 },
          messageId: 'flat',
          data: { name: path.basename(file) },
        })
      },
    }
  },
}
