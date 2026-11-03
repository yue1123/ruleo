import type { Config } from './types.ts'
import perfectionistPlugin from 'eslint-plugin-perfectionist'

/** import / export 排序（perfectionist），全部可自动修复：`pnpm lint:fix` */
export function sorting(): Config[] {
  const groupsByKind = (kind: 'export' | 'import') => ({
    type: 'natural',
    groups: [`type-${kind}`, `value-${kind}`],
  })
  return [
    {
      name: 'ruleo/sorting',
      plugins: { perfectionist: perfectionistPlugin },
      rules: {
        'perfectionist/sort-exports': ['error', groupsByKind('export')],
        'perfectionist/sort-imports': [
          'error',
          {
            type: 'natural',
            internalPattern: ['^~/.*', '^@/.*', '^@ruleo/.*'],
            newlinesBetween: 0,
            groups: [
              'type',
              'builtin',
              'external',
              'internal',
              'parent',
              'sibling',
              'index',
              'side-effect',
              'style',
              'unknown',
            ],
          },
        ],
        'perfectionist/sort-named-exports': ['error', groupsByKind('export')],
        'perfectionist/sort-named-imports': ['error', groupsByKind('import')],
      },
    },
  ]
}
