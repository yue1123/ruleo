import { it, expect, describe } from 'vitest'

describe('sum', () => {
  // expect: vitest/no-focused-tests
  it.only('adds two numbers', () => {
    expect(1 + 2).toBe(3)
  })

  it('handles negatives', () => {
    expect(-1 + -2).toBe(-3)
  })
})
