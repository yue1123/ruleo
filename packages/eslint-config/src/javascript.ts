import type { Config } from './types.ts'
import js from '@eslint/js'
import globals from 'globals'
import { GLOB_NODE } from './globs.ts'

/**
 * JavaScript 核心规则。
 * 规则取值参考 witheslint `packages/core/src/presets/javascript.ts`，
 * 只列出与 eslint:recommended 不同或额外开启的规则。
 * 去掉了纯格式类规则（交给 Prettier）。
 */
export function javascript(): Config[] {
  return [
    {
      name: 'ruleo/javascript/recommended',
      ...js.configs.recommended,
    },
    {
      name: 'ruleo/javascript/rules',
      languageOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        globals: { ...globals.es2026, ...globals.browser },
        parserOptions: { ecmaFeatures: { jsx: true } },
      },
      linterOptions: { reportUnusedDisableDirectives: 'error' },
      rules: {
        'accessor-pairs': [
          'error',
          { getWithoutSet: false, setWithoutGet: true, enforceForClassMembers: true },
        ],
        'array-callback-return': 'error',
        'block-scoped-var': 'error',
        complexity: ['error', { max: 20 }],
        'default-case-last': 'error',
        eqeqeq: ['error', 'always'],
        'func-name-matching': ['error', 'always', { includeCommonJSModuleExports: false }],
        'grouped-accessor-pairs': 'error',
        'max-depth': ['error', { max: 5 }],
        'max-nested-callbacks': ['error', 3],
        'max-params': ['error', 3],
        'new-cap': ['error', { capIsNew: false, newIsCap: true, properties: true }],
        'no-alert': 'warn',
        'no-array-constructor': 'error',
        'no-caller': 'error',
        'no-console': 'warn',
        'no-constant-condition': ['error', { checkLoops: false }],
        'no-constructor-return': 'error',
        'no-control-regex': 'off',
        'no-empty': ['error', { allowEmptyCatch: true }],
        'no-eq-null': 'error',
        'no-eval': 'error',
        'no-extend-native': 'error',
        'no-extra-bind': 'error',
        'no-implicit-coercion': ['error', { allow: ['!!'] }],
        'no-implied-eval': 'error',
        'no-inner-declarations': ['error', 'both'],
        'no-invalid-this': 'error',
        'no-irregular-whitespace': [
          'error',
          { skipComments: false, skipRegExps: true, skipStrings: true, skipTemplates: true },
        ],
        'no-iterator': 'error',
        'no-labels': 'error',
        'no-lone-blocks': 'error',
        'no-multi-str': 'error',
        'no-new': 'error',
        'no-new-func': 'error',
        'no-new-wrappers': 'error',
        'no-param-reassign': 'error',
        'no-promise-executor-return': 'error',
        'no-proto': 'error',
        'no-redeclare': ['error', { builtinGlobals: false }],
        'no-return-assign': ['error', 'always'],
        'no-self-compare': 'error',
        'no-sequences': 'error',
        'no-template-curly-in-string': 'error',
        'no-throw-literal': 'error',
        'no-undef-init': 'error',
        'no-unmodified-loop-condition': 'error',
        'no-unreachable-loop': 'error',
        'no-unused-expressions': [
          'error',
          { allowShortCircuit: true, allowTaggedTemplates: true, allowTernary: true },
        ],
        'no-unused-vars': [
          'warn',
          {
            args: 'after-used',
            argsIgnorePattern: '^_',
            ignoreRestSiblings: true,
            vars: 'all',
            varsIgnorePattern: '^_',
          },
        ],
        'no-use-before-define': ['error', { classes: false, functions: false, variables: true }],
        'no-useless-call': 'error',
        'no-useless-computed-key': 'error',
        'no-useless-concat': 'error',
        'no-useless-constructor': 'error',
        'no-useless-rename': 'error',
        'no-var': 'error',
        'object-shorthand': ['error', 'always', { avoidQuotes: true, ignoreConstructors: false }],
        'one-var': ['error', 'never'],
        'prefer-arrow-callback': ['error', { allowNamedFunctions: false, allowUnboundThis: true }],
        'prefer-const': ['warn', { destructuring: 'all', ignoreReadBeforeAssign: true }],
        'prefer-object-spread': 'error',
        'prefer-promise-reject-errors': 'error',
        'prefer-regex-literals': ['error', { disallowRedundantWrapping: true }],
        'prefer-rest-params': 'error',
        'prefer-spread': 'error',
        'prefer-template': 'error',
        radix: 'error',
        'require-await': 'error',
        strict: ['error', 'never'],
        'symbol-description': 'error',
        'use-isnan': ['error', { enforceForIndexOf: true, enforceForSwitchCase: true }],
        'valid-typeof': ['error', { requireStringLiterals: true }],
        'vars-on-top': 'error',
        yoda: ['error', 'never', { onlyEquality: true }],
      },
    },
    {
      name: 'ruleo/javascript/node-globals',
      files: GLOB_NODE,
      languageOptions: { globals: globals.node },
    },
  ]
}
