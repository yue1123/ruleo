// 应当零报错：测试在 __tests__/ 里

import { it, expect } from 'vitest'

it('相加', () => {
  expect(1 + 1).toBe(2)
})
