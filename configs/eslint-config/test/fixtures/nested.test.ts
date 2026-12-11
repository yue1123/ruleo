// 应当零报错：测试文件把 max-nested-callbacks 放宽到 5（这里有 4 层）
import { it, expect, describe } from 'vitest'

describe('a', () => {
  describe('b', () => {
    it('c', () => {
      expect([1].map((x) => x)).toEqual([1])
    })
  })
})
