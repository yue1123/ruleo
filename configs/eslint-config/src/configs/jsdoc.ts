import type { Config } from '../types.ts'

import { pluginJsdoc } from '../modules.ts'

/** JSDoc 规则：只检查已写注释的正确性，不强制写注释 */
export function jsdoc(): Config[] {
  return [
    {
      name: 'ruleo/jsdoc',
      plugins: { jsdoc: pluginJsdoc },
      settings: { jsdoc: { mode: 'typescript' } },
      rules: {
        'jsdoc/check-access': 'warn',
        'jsdoc/check-alignment': 'warn',
        'jsdoc/check-param-names': 'warn',
        'jsdoc/check-property-names': 'warn',
        'jsdoc/check-types': 'warn',
        'jsdoc/empty-tags': 'warn',
        'jsdoc/implements-on-classes': 'warn',
        'jsdoc/multiline-blocks': 'warn',
        'jsdoc/no-defaults': 'warn',
        'jsdoc/no-multi-asterisks': 'warn',
        'jsdoc/require-param-name': 'warn',
        'jsdoc/require-property': 'warn',
        'jsdoc/require-property-description': 'warn',
        'jsdoc/require-property-name': 'warn',
        'jsdoc/require-returns-check': 'warn',
        'jsdoc/require-returns-description': 'warn',
        'jsdoc/require-yields-check': 'warn',
      },
    },
  ]
}
