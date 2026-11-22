/**
 * 哪些类名算热区（src/rules/class-names.ts）：no-hit-area-after、no-unknown-classes 的 ignore、热区报错共用这一个判断。
 */

import { it, expect, describe } from 'vitest'

import {
  NOT_CHECKED,
  parseHitArea,
  isCheckedClass,
  isHitAreaClass,
  isI18nImageClass,
} from '../src/rules/class-names.ts'

describe('isHitAreaClass：是不是热区工具类', () => {
  it.each([
    'hit-2',
    'hit-x-2',
    'hit-y-1.5',
    'hit-x-[10px]',
    'md:hit-y-2',
    'hover:md:hit-3',
    '!hit-2',
    'hit-2!',
  ])('%s 是', (className) => {
    expect(isHitAreaClass(className)).toBe(true)
  })

  it.each([
    'debug-hit',
    'hit',
    'hit-',
    'white',
    'x-hit-2',
    'shit-2',
    'hit-count',
    'hit-rate',
    'hit-xs',
  ])('%s 不是', (className) => {
    expect(isHitAreaClass(className)).toBe(false)
  })
})

describe('parseHitArea：拆出方向和数值', () => {
  it.each([
    ['hit-2', { value: '2' }],
    ['md:hit-x-1.5', { axis: 'x', value: '1.5' }],
    ['hit-y-[4px]!', { axis: 'y', value: '[4px]' }],
    ['hit-x', { axis: 'x', value: '' }],
    ['hit-z-2', { axis: 'z', value: '2' }],
    ['hit-(--gap)', { value: '(--gap)' }],
    ['hit-count', undefined],
  ])('%s', (className, expected) => {
    expect(parseHitArea(className)).toEqual(expected)
  })
})

describe('isI18nImageClass：是不是多语言图片类名', () => {
  it.each([
    ['bg-i18n-banner', true],
    ['md:bg-i18n-home-banner', true],
    ['bg-i18n-banner!', true],
    ['bg-i18n-', true],
    ['bg-i18n', false],
    ['bg-red-500', false],
    ['x-bg-i18n-banner', false],
  ])('%s → %s', (className, expected) => {
    expect(isI18nImageClass(className)).toBe(expected)
  })
})

describe('no-unknown-classes 的 ignore 正则和 isCheckedClass 判断一致', () => {
  const ignore = new RegExp(NOT_CHECKED)
  it.each([
    'hit-2',
    'hit-x-1.3',
    'md:hit-y-foo',
    '!hit-x-2',
    'hit-x-2!',
    'hit-x',
    'hit-x!',
    'hit-[red]',
    'hover:hit-(--gap)',
    'hit-z-2',
    'hit-count',
    'md:hit-rate',
    'hit-xs',
    'debug-hit',
    'flex',
    'bg-i18n-banner',
    'hover:bg-i18n-baner',
    '!bg-i18n-banner',
    'bg-i18n',
    'bg-red-500',
  ])('%s', (className) => {
    expect(ignore.test(className)).toBe(!isCheckedClass(className))
  })
})
