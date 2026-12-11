import { it, expect, describe } from 'vitest'

describe('sum', () => {
  // expect: vitest/no-disabled-tests
  it.skip('adds two numbers', () => {
    expect(1 + 2).toBe(3)
  })
})
