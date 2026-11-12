import type { Config } from '../types.ts'

import { GLOB_VUE, GLOB_NODE } from '../globs.ts'

export function project(): Config[] {
  return [
    {
      name: 'ruleo/project/rules',
      rules: {
        'no-restricted-syntax': [
          'error',
          'WithStatement',
          'DebuggerStatement',
          'LabeledStatement',
          'TSEnumDeclaration[const=true]',
          'TSExportAssignment',
          {
            selector: 'ExportDefaultDeclaration',
            message: '使用命名导出，不要用 export default（命名导出让搜索和重命名更可靠）',
          },
        ],
      },
    },
    {
      // 工具配置文件、Vue SFC（Options API 的 `export default {}`）按约定需要默认导出
      name: 'ruleo/project/default-export-allowed',
      files: [...GLOB_NODE, GLOB_VUE],
      rules: {
        'no-restricted-syntax': ['error', 'TSEnumDeclaration[const=true]', 'TSExportAssignment'],
      },
    },
  ]
}
