import type { Config } from '../types.ts'

import { pluginEslintComments } from '../modules.ts'

/**
 * 压掉检查的注释。被检查拦住时，最省事的做法是加一行注释把它关掉，这类改动又最容易淹没在 diff 里，
 * 所以每处都必须点名规则并写明原因（`-- 原因`），review 时一眼能看到为什么。
 * 对应的还有：`@typescript-eslint/ban-ts-comment`（@ts-ignore 要写原因，禁止 @ts-nocheck）、
 * `unicorn/no-abusive-eslint-disable`（不点名规则的 eslint-disable）、`vitest/no-disabled-tests`（.skip / xit）
 */
export function comments(): Config[] {
  return [
    {
      name: 'ruleo/comments',
      plugins: { '@eslint-community/eslint-comments': pluginEslintComments },
      rules: {
        '@eslint-community/eslint-comments/require-description': 'error',
        'no-warning-comments': [
          'error',
          {
            terms: ['oxlint-disable', 'v8 ignore', 'c8 ignore', 'istanbul ignore'],
            location: 'start',
          },
        ],
      },
    },
  ]
}
