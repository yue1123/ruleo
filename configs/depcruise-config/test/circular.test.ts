/**
 * 循环依赖只看运行时：任意一条是纯类型引用的环不报。
 */

import { it, expect, describe } from 'vitest'

import { cruise } from './helpers.ts'

describe('循环依赖', () => {
  it('两个文件互相引用', () => {
    const violations = cruise({
      'src/utils/a.ts': "import { b } from './b'\n\nexport const a = (): number => b()\n",
      'src/utils/b.ts': "import { a } from './a'\n\nexport const b = (): number => a()\n",
    })
    // 一个环只报一次（报在环上的第一条依赖）
    expect(violations).toEqual(['src/utils/a.ts -> src/utils/b.ts (no-circular)'])
  })

  it('三个文件成环，经过 @/ 别名', () => {
    const violations = cruise({
      'src/composables/a.ts': "import { b } from './b'\n\nexport const a = (): number => b()\n",
      'src/composables/b.ts':
        "import { c } from '@/composables/c'\n\nexport const b = (): number => c()\n",
      'src/composables/c.ts': "import { a } from './a'\n\nexport const c = (): number => a()\n",
    })
    expect(violations).toEqual(['src/composables/a.ts -> src/composables/b.ts (no-circular)'])
  })

  it('经过动态 import() 的环也报', () => {
    const violations = cruise({
      'src/stores/a.ts': "import { b } from './b'\n\nexport const a = (): number => b()\n",
      'src/stores/b.ts':
        "export const b = (): number => 1\nexport const load = () => import('./a')\n",
    })
    expect(violations).toEqual(['src/stores/a.ts -> src/stores/b.ts (no-circular)'])
  })

  it('纯类型的环不报', () => {
    const violations = cruise({
      'src/types/a.ts': "import type { B } from './b'\n\nexport interface A { b?: B }\n",
      'src/types/b.ts': "import type { A } from './a'\n\nexport interface B { a?: A }\n",
    })
    expect(violations).toEqual([])
  })

  it('环上有一条是类型引用时不报：编译后环就断了', () => {
    const violations = cruise({
      'src/utils/a.ts': "import type { B } from './b'\n\nexport const a = (x: B): B => x\n",
      'src/utils/b.ts': "import { a } from './a'\n\nexport type B = number\nexport const b = a\n",
    })
    expect(violations).toEqual([])
  })
})
