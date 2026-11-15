/**
 * 各种引用写法都要被分层规则检查到；测试文件不参与检查。
 */

import { it, expect, describe } from 'vitest'

import { MODULE, cruise, importValue, vueComponent } from './helpers.ts'

const API = { 'src/api/index.ts': MODULE }

describe('引用写法', () => {
  it.each([
    ['值引用', "import { value } from '../api/index'\n\nexport const copy = value\n"],
    ['import type', "import type { Value } from '../api/index'\n\nexport type Copy = Value\n"],
    ['行内 type', "import { type Value } from '../api/index'\n\nexport type Copy = Value\n"],
    ['export from', "export { value } from '../api/index'\n"],
    ['只为副作用的 import', "import '../api/index'\n"],
    ['动态 import()', "export const load = () => import('../api/index')\n"],
    ['@/ 别名', "import { value } from '@/api/index'\n\nexport const copy = value\n"],
  ])('%s', (_, source) => {
    const violations = cruise({ ...API, 'src/components/Button.ts': source })
    expect(violations).toEqual([
      'src/components/Button.ts -> src/api/index.ts (components-not-to-api)',
    ])
  })

  it.each([
    ['值引用', "import { value } from '@/api/index'\nconst copy = value\n"],
    ['import type', "import type { Value } from '@/api/index'\ndefineProps<{ value: Value }>()\n"],
  ])('.vue 组件里的%s', (_, script) => {
    const violations = cruise({ ...API, 'src/components/Button.vue': vueComponent(script) })
    expect(violations).toEqual([
      'src/components/Button.vue -> src/api/index.ts (components-not-to-api)',
    ])
  })
})

describe('测试文件不参与检查', () => {
  it.each([
    'src/utils/format.test.ts',
    'src/utils/format.spec.tsx',
    'src/utils/format.test.mts',
    'src/utils/__tests__/format.ts',
  ])('%s', (file) => {
    const violations = cruise({
      'src/router/index.ts': MODULE,
      [file]: importValue('@/router/index'),
    })
    expect(violations).toEqual([])
  })
})
