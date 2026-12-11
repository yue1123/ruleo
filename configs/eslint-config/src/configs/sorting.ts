import type { Config } from '../types.ts'

import { pluginPerfectionist } from '../modules.ts'

/** import / export 排序（perfectionist），全部可自动修复：`pnpm lint:fix` */
export function sorting(): Config[] {
  const groupsByKind = (kind: 'export' | 'import') => ({
    type: 'line-length' as const,
    groups: [`type-${kind}`, `value-${kind}`],
  })
  return [
    {
      name: 'ruleo/sorting',
      plugins: { perfectionist: pluginPerfectionist },
      rules: {
        'perfectionist/sort-imports': [
          'error',
          {
            type: 'line-length',
            internalPattern: ['^~/.*', '^@/.*', '^@ruleo/.*'],
            newlinesBetween: 1,
            groups: [
              'type-import',
              ['value-builtin', 'value-external'],
              'type-internal',
              'value-internal',
              ['type-parent', 'type-sibling', 'type-index'],
              ['value-parent', 'value-sibling', 'value-index'],
              'ts-equals-import',
              'style',
              'unknown',
            ],
          },
        ],
        'perfectionist/sort-exports': ['error', groupsByKind('export')],
        'perfectionist/sort-named-exports': ['error', groupsByKind('export')],
        'perfectionist/sort-named-imports': ['error', groupsByKind('import')],
      },
    },
  ]
}
